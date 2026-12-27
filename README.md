# converge

[![CI](https://github.com/JunLovin/converge/actions/workflows/ci.yml/badge.svg)](https://github.com/JunLovin/converge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A local-first sync engine for a shared task list, and the deterministic simulation that tests it.

Every device keeps the whole list and edits it offline. When devices reconnect, they swap the operations they are missing and end up with the same list, with no server deciding who wins.

**[Open the live demo](https://junlovin.github.io/converge/)**: three devices on a network you control. Take one offline, edit the same task on two of them and reconnect.

![The laptop goes offline, the phone and the laptop rename the same task, and after reconnecting all three devices show the same list](.github/assets/demo.gif)

## How it works

**Every field is a last-writer-wins register.** A task's title, done flag, position and deleted flag are stored separately, each with the Lamport clock and replica id of the write that set it. The higher clock wins and the replica id breaks ties. An edit made after seeing another one always wins, and truly concurrent edits resolve the same way on every device. That is what happened to "Buy tea" in the recording above.

**Applying operations is commutative and idempotent.** Order and duplicates don't matter, so the network is free to delay, reorder or repeat messages.

**Sync has two parts.** Each edit is pushed to the other replicas right away, which is fast but unreliable. Every so often each replica also sends its version vector: for every replica, the highest sequence number up to which it holds every operation. The peer answers with whatever is missing, which repairs lost messages and catches up a device that was offline.

The whole engine is [`src/replica.ts`](src/replica.ts), under 160 lines with no dependencies.

## Deterministic simulation

Unit tests check the cases I thought of. The simulator checks the ones I didn't.

Each seed builds three replicas on a simulated network with its own latency (up to 1 s), packet loss (up to 30%) and duplication (up to 10%). It makes 120 random edits while devices go offline and come back, heals the network and then checks two things:

1. Within a simulated minute, every replica has the same list and the same version vector.
2. Replaying every operation in a random order on a fresh replica produces that same list.

Time is virtual and every random choice comes from the seed, so a failing seed replays exactly:

```sh
pnpm sim --seeds 10000   # 10000 seeds converged (1,103,911 operations, 14.6 s)
pnpm sim --seed 42       # prints the trace and the final lists
```

CI runs 5,000 seeds on every push, and the demo page runs 1,000 in your browser.

### It catches real bugs

A tempting shortcut is to advertise the highest sequence number seen from each replica, instead of the highest one with no gaps before it:

```ts
override vector(): Vector {
  return Object.fromEntries([...this.log].map(([origin, ops]) => [origin, Math.max(...ops.keys())]));
}
```

Every unit test in [`replica.test.ts`](src/replica.test.ts) still passes with this change. But once a message is lost and a later one arrives, the replica claims to have the lost operation, never asks for it again and drifts apart from the others for good. The simulator catches it in 253 of the first 300 seeds, and [`simulation.test.ts`](src/simulation.test.ts) keeps it that way.

## Running it

You need Node 24 and pnpm.

```sh
pnpm install
pnpm test    # unit tests and 500 simulated seeds
pnpm check   # Biome and the TypeScript compiler
pnpm build && python3 -m http.server -d dist   # the demo at http://localhost:8000
```

Node 24 runs the TypeScript sources directly. `tsc` only produces the JavaScript for the demo page.

## Project layout

| Path                | Contents                                                                             |
| ------------------- | ------------------------------------------------------------------------------------ |
| `src/replica.ts`    | The replica: operations, registers, version vectors and the sync protocol.           |
| `src/simulation.ts` | Seeded random numbers, a virtual-time scheduler, a lossy network and the simulation. |
| `src/cli.ts`        | `pnpm sim`: runs many seeds or replays one.                                          |
| `demo/`             | The demo page, which runs the same replicas and network in real time.                |

## Limitations

This is a focused engine, not a product. It leaves out:

- **Persistence and a real transport.** Replicas live in memory, and the demo runs all three in one page over the simulated network. A WebSocket transport would plug in behind the `Send` callback, and storage behind the operation log.
- **Authentication.** Peers are trusted, and incoming messages are not validated.
- **Compaction.** The operation log only grows, and deleted tasks stay in it.
- **Unlimited reordering.** Positions are floating-point numbers. After about 50 moves between the same two neighbours they run out of precision, and the order falls back to task ids.
- **Merging concurrent edits to the same field.** Last-writer-wins keeps one of them. That is fine for a title or a checkbox, but collaborative text editing needs a sequence CRDT instead.

## How it was built

I built converge with [Claude Code](https://claude.com/claude-code). The [simulation](#deterministic-simulation) is how I check that the engine is right.

## License

[MIT](LICENSE)
