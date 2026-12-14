# Contributing

Thanks for taking the time to contribute. Bug reports, fixes and ideas are all welcome.

## Before you start

For anything bigger than a small fix, please open an issue first so we can agree on the approach. Security problems go through [SECURITY.md](SECURITY.md), not public issues.

## Setup

You need Node 24 and pnpm.

```sh
git clone https://github.com/JunLovin/converge
cd converge
pnpm install
pnpm test
```

## Checks

CI runs these on every pull request. Please run them before opening one:

```sh
pnpm check
pnpm test
pnpm sim --seeds 5000
pnpm build
```

## Guidelines

- **Changes to `src/replica.ts` need a simulation run.** Unit tests cover known cases, and the simulator covers the rest. If a seed fails, `pnpm sim --seed <n>` replays it with a full trace.
- **Keep the simulation deterministic.** Every random choice must come from the seeded generator, and time must come from the scheduler. A seed has to produce the same run on every machine.
- **Keep the engine free of runtime dependencies.** The demo page loads the compiled sources directly.
- **When you change the sync protocol,** add a test to `simulation.test.ts` showing that the simulator catches the bug the change could introduce.

## Commits and pull requests

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `ci:`, `refactor:`, `chore:`). Write the subject in the imperative and use the body to explain why.

Pull requests are squash-merged. For changes users will notice, add an entry under "Unreleased" in [CHANGELOG.md](CHANGELOG.md).

## Code of conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). By taking part, you agree to uphold it.
