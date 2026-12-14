import { type Message, type Op, Replica, type Send, type Task } from './replica.ts';

export type Random = () => number;

export function mulberry32(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(random: Random, items: readonly T[]): T | undefined =>
  items[Math.floor(random() * items.length)];

type Event = { at: number; order: number; run: () => void };

export class Scheduler {
  now = 0;
  readonly #queue: Event[] = [];
  #order = 0;

  at(time: number, run: () => void) {
    const event = { at: time, order: this.#order++, run };
    let low = 0;
    let high = this.#queue.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      const other = this.#queue[mid] as Event;
      if (other.at < event.at || (other.at === event.at && other.order < event.order))
        low = mid + 1;
      else high = mid;
    }
    this.#queue.splice(low, 0, event);
  }

  every(interval: number, run: () => void, offset = 0) {
    const loop = (time: number) =>
      this.at(time, () => {
        run();
        loop(time + interval);
      });
    loop(this.now + offset);
  }

  runUntil(time: number) {
    for (let next = this.#queue[0]; next && next.at <= time; next = this.#queue[0]) {
      this.#queue.shift();
      this.now = next.at;
      next.run();
    }
    this.now = Math.max(this.now, time);
  }
}

export type Conditions = {
  minLatency: number;
  maxLatency: number;
  loss: number;
  duplication: number;
};

export type ReplicaFactory = (id: string, peers: readonly string[], send: Send) => Replica;

const defaultFactory: ReplicaFactory = (id, peers, send) => new Replica(id, peers, send);

export class Network {
  readonly offline = new Set<string>();
  readonly replicas = new Map<string, Replica>();
  conditions: Conditions;
  readonly #scheduler: Scheduler;
  readonly #random: Random;

  constructor(
    ids: readonly string[],
    scheduler: Scheduler,
    random: Random,
    conditions: Conditions,
    make: ReplicaFactory = defaultFactory,
  ) {
    this.#scheduler = scheduler;
    this.#random = random;
    this.conditions = conditions;
    for (const id of ids) {
      const peers = ids.filter((other) => other !== id);
      this.replicas.set(
        id,
        make(id, peers, (to, message) => this.#send(id, to, message)),
      );
    }
  }

  replica(id: string): Replica {
    const replica = this.replicas.get(id);
    if (!replica) throw new Error(`unknown replica ${id}`);
    return replica;
  }

  #send(from: string, to: string, message: Message) {
    if (this.offline.has(from)) return;
    const { minLatency, maxLatency, loss, duplication } = this.conditions;
    const copies = this.#random() < duplication ? 2 : 1;
    for (let i = 0; i < copies; i++) {
      if (this.#random() < loss) continue;
      const delay = minLatency + this.#random() * (maxLatency - minLatency);
      const payload = structuredClone(message);
      this.#scheduler.at(this.#scheduler.now + delay, () => {
        if (!this.offline.has(to)) this.replica(to).receive(from, payload);
      });
    }
  }
}

export type Outcome = {
  seed: number;
  converged: boolean;
  reason?: string;
  ops: number;
  time: number;
  trace: string[];
  views: Record<string, string>;
};

export type SimulationOptions = { replicas?: number; steps?: number; make?: ReplicaFactory };

const TITLES = [
  'Buy coffee',
  'Call mom',
  'Fix the bike',
  'Read a chapter',
  'Pay rent',
  'Water plants',
  'Ship it',
];
const SYNC_INTERVAL = 250;
const HEAL_DEADLINE = 60_000;

export function simulate(
  seed: number,
  { replicas = 3, steps = 120, make }: SimulationOptions = {},
): Outcome {
  const random = mulberry32(seed);
  const scheduler = new Scheduler();
  const ids = Array.from({ length: replicas }, (_, i) => String.fromCharCode(97 + i));
  const maxLatency = 20 + random() * 980;
  const network = new Network(
    ids,
    scheduler,
    random,
    {
      minLatency: random() * maxLatency,
      maxLatency,
      loss: random() * 0.3,
      duplication: random() * 0.1,
    },
    make,
  );
  const trace: string[] = [];
  const log = (line: string) => trace.push(`${Math.round(scheduler.now)}ms ${line}`);

  for (const id of ids)
    scheduler.every(SYNC_INTERVAL, () => network.replica(id).tick(), random() * SYNC_INTERVAL);

  for (let step = 0; step < steps; step++) {
    scheduler.runUntil(scheduler.now + random() * 200);
    const id = pick(random, ids) as string;
    const replica = network.replica(id);
    const task = pick(random, replica.tasks());
    const roll = random();

    if (roll < 0.08) {
      if (network.offline.delete(id)) log(`${id} back online`);
      else {
        network.offline.add(id);
        log(`${id} offline`);
      }
    } else if (!task || roll < 0.35) {
      const title = pick(random, TITLES) as string;
      log(`${id} add ${replica.add(title)} "${title}"`);
    } else if (roll < 0.55) {
      const title = `${pick(random, TITLES)} ${step}`;
      replica.rename(task.id, title);
      log(`${id} rename ${task.id} "${title}"`);
    } else if (roll < 0.75) {
      replica.toggle(task.id);
      log(`${id} toggle ${task.id}`);
    } else if (roll < 0.9) {
      const index = Math.floor(random() * replica.tasks().length);
      replica.move(task.id, index);
      log(`${id} move ${task.id} to ${index}`);
    } else {
      replica.remove(task.id);
      log(`${id} remove ${task.id}`);
    }
  }

  network.offline.clear();
  log('network healed');
  const healedAt = scheduler.now;
  const all = ids.map((id) => network.replica(id));
  const state = (replica: Replica) =>
    JSON.stringify([
      replica.tasks(),
      Object.entries(replica.vector()).sort(([a], [b]) => (a < b ? -1 : 1)),
    ]);
  const agree = () => new Set(all.map(state)).size === 1;

  while (!agree() && scheduler.now - healedAt < HEAL_DEADLINE)
    scheduler.runUntil(scheduler.now + SYNC_INTERVAL);

  const union = new Map(
    all.flatMap((replica) => replica.ops().map((op) => [`${op.origin}:${op.seq}`, op] as const)),
  );
  const first = all[0] as Replica;
  const outcome = {
    seed,
    ops: union.size,
    time: Math.round(scheduler.now),
    trace,
    views: Object.fromEntries(all.map((replica) => [replica.id, JSON.stringify(replica.tasks())])),
  };

  if (!agree())
    return {
      ...outcome,
      converged: false,
      reason: 'replicas still disagree a minute after the network healed',
    };
  if (!replays([...union.values()], first.tasks(), random)) {
    return {
      ...outcome,
      converged: false,
      reason: 'replaying every operation in a random order gives a different list',
    };
  }
  return { ...outcome, converged: true };
}

function replays(ops: Op[], expected: Task[], random: Random): boolean {
  const shuffled = [...ops];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j] as Op, shuffled[i] as Op];
  }
  const fresh = new Replica('replay', [], () => {});
  fresh.receive('replay', { type: 'ops', ops: shuffled });
  return JSON.stringify(fresh.tasks()) === JSON.stringify(expected);
}
