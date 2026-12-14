import { parseArgs } from 'node:util';
import type { Task } from './replica.ts';
import { simulate } from './simulation.ts';

const { values } = parseArgs({
  options: {
    seeds: { type: 'string', default: '1000' },
    from: { type: 'string', default: '1' },
    seed: { type: 'string' },
  },
});

function positiveInteger(name: string, value: string): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) {
    console.error(`--${name} must be a positive integer, got "${value}"`);
    process.exit(2);
  }
  return number;
}

if (values.seed !== undefined) {
  const outcome = simulate(positiveInteger('seed', values.seed));
  for (const line of outcome.trace) console.log(line);
  console.log();
  for (const [id, view] of Object.entries(outcome.views)) {
    const tasks = (JSON.parse(view) as Task[]).map(
      (task) => `${task.done ? '[x]' : '[ ]'} ${task.title}`,
    );
    console.log(`${id}: ${tasks.join(' | ') || '(empty)'}`);
  }
  console.log();
  console.log(
    outcome.converged
      ? `seed ${outcome.seed} converged`
      : `seed ${outcome.seed} failed: ${outcome.reason}`,
  );
  process.exit(outcome.converged ? 0 : 1);
}

const count = positiveInteger('seeds', values.seeds);
const from = positiveInteger('from', values.from);
const started = performance.now();
let ops = 0;

for (let seed = from; seed < from + count; seed++) {
  const outcome = simulate(seed);
  ops += outcome.ops;
  if (!outcome.converged) {
    console.error(`seed ${seed} failed: ${outcome.reason}`);
    console.error(`replay it with: pnpm sim --seed ${seed}`);
    process.exit(1);
  }
}

const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(`${count} seeds converged (${ops.toLocaleString('en')} operations, ${seconds} s)`);
