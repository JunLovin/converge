export type TaskFields = {
  title: string;
  done: boolean;
  position: number;
  deleted: boolean;
};

export type Op = {
  origin: string;
  seq: number;
  clock: number;
  task: string;
  set: Partial<TaskFields>;
};

export type Vector = Record<string, number>;

export type Message = { type: 'ops'; ops: Op[] } | { type: 'sync'; vector: Vector };

export type Send = (to: string, message: Message) => void;

export type Task = { id: string; title: string; done: boolean; position: number };

type Stamp = { clock: number; origin: string };
type Stamped<T> = Stamp & { value: T };
type Registers = { [K in keyof TaskFields]?: Stamped<TaskFields[K]> };

const wins = (stamp: Stamp, current: Stamp | undefined) =>
  !current ||
  stamp.clock > current.clock ||
  (stamp.clock === current.clock && stamp.origin > current.origin);

function merge<K extends keyof TaskFields>(
  registers: Registers,
  field: K,
  value: TaskFields[K] | undefined,
  stamp: Stamp,
) {
  if (value !== undefined && wins(stamp, registers[field]))
    registers[field] = { ...stamp, value } as Registers[K];
}

function between(before: number | undefined, after: number | undefined): number {
  if (before === undefined) return after === undefined ? 1 : after - 1;
  return after === undefined ? before + 1 : (before + after) / 2;
}

export class Replica {
  readonly id: string;
  protected readonly log = new Map<string, Map<number, Op>>();
  readonly #peers: readonly string[];
  readonly #send: Send;
  readonly #contiguous = new Map<string, number>();
  readonly #tasks = new Map<string, Registers>();
  #clock = 0;
  #seq = 0;
  #created = 0;

  constructor(id: string, peers: readonly string[], send: Send) {
    this.id = id;
    this.#peers = peers;
    this.#send = send;
  }

  add(title: string): string {
    const task = `${this.id}.${++this.#created}`;
    const last = this.tasks().at(-1);
    this.#commit(task, {
      title,
      done: false,
      position: last ? last.position + 1 : 1,
      deleted: false,
    });
    return task;
  }

  rename(task: string, title: string) {
    this.#commit(task, { title });
  }

  toggle(task: string) {
    this.#commit(task, { done: !this.#tasks.get(task)?.done?.value });
  }

  remove(task: string) {
    this.#commit(task, { deleted: true });
  }

  move(task: string, index: number) {
    const others = this.tasks().filter((t) => t.id !== task);
    const position = between(others[index - 1]?.position, others[index]?.position);
    this.#commit(task, { position });
  }

  tasks(): Task[] {
    const visible: Task[] = [];
    for (const [id, registers] of this.#tasks) {
      if (!registers.title || registers.deleted?.value) continue;
      visible.push({
        id,
        title: registers.title.value,
        done: registers.done?.value ?? false,
        position: registers.position?.value ?? 0,
      });
    }
    return visible.sort(
      (a, b) => a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  }

  vector(): Vector {
    return Object.fromEntries(this.#contiguous);
  }

  ops(): Op[] {
    return [...this.log.values()].flatMap((ops) => [...ops.values()]);
  }

  tick() {
    const message: Message = { type: 'sync', vector: this.vector() };
    for (const peer of this.#peers) this.#send(peer, message);
  }

  receive(from: string, message: Message) {
    if (message.type === 'ops') {
      for (const op of message.ops) this.#store(op);
      return;
    }
    const missing = this.ops().filter((op) => op.seq > (message.vector[op.origin] ?? 0));
    if (missing.length > 0) this.#send(from, { type: 'ops', ops: missing });
  }

  #commit(task: string, set: Partial<TaskFields>) {
    const op: Op = { origin: this.id, seq: ++this.#seq, clock: ++this.#clock, task, set };
    this.#store(op);
    for (const peer of this.#peers) this.#send(peer, { type: 'ops', ops: [op] });
  }

  #store(op: Op) {
    const ops = this.log.get(op.origin) ?? new Map<number, Op>();
    if (ops.has(op.seq)) return;
    ops.set(op.seq, op);
    this.log.set(op.origin, ops);

    let next = this.#contiguous.get(op.origin) ?? 0;
    while (ops.has(next + 1)) next++;
    this.#contiguous.set(op.origin, next);

    this.#clock = Math.max(this.#clock, op.clock);
    const registers = this.#tasks.get(op.task) ?? {};
    const stamp = { clock: op.clock, origin: op.origin };
    merge(registers, 'title', op.set.title, stamp);
    merge(registers, 'done', op.set.done, stamp);
    merge(registers, 'position', op.set.position, stamp);
    merge(registers, 'deleted', op.set.deleted, stamp);
    this.#tasks.set(op.task, registers);
  }
}
