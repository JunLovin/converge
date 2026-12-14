import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Replica, type Send, type Vector } from './replica.ts';
import { simulate } from './simulation.ts';

test('every seed converges', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const outcome = simulate(seed);
    assert.ok(outcome.converged, `seed ${seed}: ${outcome.reason}`);
  }
});

test('a seed replays exactly', () => {
  assert.deepEqual(simulate(42), simulate(42));
});

class HighestSeenReplica extends Replica {
  override vector(): Vector {
    return Object.fromEntries(
      [...this.log].map(([origin, ops]) => [origin, Math.max(...ops.keys())]),
    );
  }
}

test('the simulator catches a replica that advertises the highest sequence it has seen', () => {
  const make = (id: string, peers: readonly string[], send: Send) =>
    new HighestSeenReplica(id, peers, send);
  const seeds = Array.from({ length: 50 }, (_, i) => i + 1);
  const failing = seeds.find((seed) => !simulate(seed, { make }).converged);

  assert.ok(failing !== undefined, 'no seed exposed the bug');
  assert.equal(simulate(failing, { make }).converged, false);
});
