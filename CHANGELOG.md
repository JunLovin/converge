# Changelog

All notable changes to this project are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-13

### Added

- Replica for a shared task list where every field is a last-writer-wins register ordered by Lamport clock and replica id.
- Sync protocol that pushes each edit and repairs lost messages with version vectors.
- Deterministic simulation with a virtual-time scheduler, a lossy network and network partitions, plus `pnpm sim` to run many seeds or replay one.
- Demo page with three devices, adjustable latency and packet loss, and an in-browser simulation run.

[Unreleased]: https://github.com/JunLovin/converge/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/JunLovin/converge/releases/tag/v0.1.0
