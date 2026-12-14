import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Message, Replica } from './replica.ts';

function pair() {
  const inbox: { from: string; to: string; message: Message }[] = [];
  const a = new Replica('a', ['b'], (to, message) => inbox.push({ from: 'a', to, message }));
  const b = new Replica('b', ['a'], (to, message) => inbox.push({ from: 'b', to, message }));
  const replicas: Record<string, Replica> = { a, b };
  const flush = () => {
    for (let round = 0; inbox.length > 0 && round < 100; round++) {
      for (const { from, to, message } of inbox.splice(0))
        replicas[to]?.receive(from, structuredClone(message));
    }
  };
  return { a, b, inbox, flush };
}

const titles = (replica: Replica) => replica.tasks().map((task) => task.title);

test('concurrent renames settle on the same title on both replicas', () => {
  const { a, b, flush } = pair();
  const id = a.add('Draft');
  flush();
  a.rename(id, 'From a');
  b.rename(id, 'From b');
  flush();
  assert.deepEqual(a.tasks(), b.tasks());
  assert.deepEqual(titles(a), ['From b']);
});

test('a rename made after seeing another one wins, whoever makes it', () => {
  const { a, b, flush } = pair();
  const id = a.add('Draft');
  flush();
  b.rename(id, 'First');
  flush();
  a.rename(id, 'Second');
  flush();
  assert.deepEqual(titles(a), ['Second']);
  assert.deepEqual(titles(b), ['Second']);
});

test('a removal survives a concurrent rename', () => {
  const { a, b, flush } = pair();
  const id = a.add('Draft');
  flush();
  a.remove(id);
  b.rename(id, 'Renamed');
  flush();
  assert.deepEqual(a.tasks(), []);
  assert.deepEqual(b.tasks(), []);
});

test('duplicated and reordered operations give the same list', () => {
  const { a } = pair();
  const coffee = a.add('Buy coffee');
  const rent = a.add('Pay rent');
  a.add('Call mom');
  a.toggle(coffee);
  a.rename(rent, 'Pay the rent');
  a.move(rent, 0);

  const replay = new Replica('c', [], () => {});
  const ops = a.ops().reverse();
  replay.receive('a', { type: 'ops', ops: [...ops, ...ops] });
  assert.deepEqual(replay.tasks(), a.tasks());
});

test('a lost message is recovered on the next sync', () => {
  const { a, b, inbox, flush } = pair();
  a.add('Lost in transit');
  inbox.length = 0;
  assert.deepEqual(b.tasks(), []);

  b.tick();
  flush();
  assert.deepEqual(titles(b), ['Lost in transit']);
  assert.deepEqual(b.vector(), a.vector());
});

test('move places a task between its new neighbours', () => {
  const { a } = pair();
  a.add('One');
  a.add('Two');
  const three = a.add('Three');
  a.move(three, 1);
  assert.deepEqual(titles(a), ['One', 'Three', 'Two']);
  a.move(three, 0);
  assert.deepEqual(titles(a), ['Three', 'One', 'Two']);
});
