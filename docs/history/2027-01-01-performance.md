# CLI checks: VoidZero performance review

[Playbook](https://perf.voidzero.dev/index.md), January 1, 2027. Local measurements on macOS arm64, Node 26.12.1, pnpm 12.9.0. No hosted CI runs or deployments. No “Ask first” trials.

## Results

Compared disposable copies of `1960352bddc3` with warm dependencies on the same machine. Times are medians, alternating the order of the commands. Memory is the median peak resident size reported by `wait4`, not the sum of concurrent processes.

| Work                                                    | Before |  After | Peak MiB before / after | Runs each |
| ------------------------------------------------------- | -----: | -----: | ----------------------: | --------: |
| `pnpm run lint`                                         | 206 ms | 177 ms |                116 / 98 |         5 |
| Type checking and lint, timed together                  | 341 ms | 191 ms |                117 / 98 |         5 |
| `pnpm run check`                                        | 7.33 s | 7.12 s |               177 / 177 |         4 |
| First reported failure, full check vs focused Node test | 4.29 s | 149 ms |                       — |         3 |

- **Combined checks.** `pnpm run check` now passes `--type-check` to the existing type-aware lint command. Oxlint 1.99.0 uses tsrs 7.1.0 instead of oxlint-tsgolint. TypeScript 7.0.2 still runs for `pnpm run typecheck` and the emit build. The full check still runs formatting, 37 unit/CLI tests and 76 installed-CLI tests, including browser tests. No skips. Built JS matched byte for byte.
- **Trade-off.** A type-only failure in the aggregate check now waits for lint too (one probe: 129 → 194 ms). Both commands exited 1. Use the standalone compiler for type-only feedback. The clean full check saved about 3%; one of four trials overlapped the baseline range. This is not a CI speed claim.
- **Agent feedback.** Removing case-insensitivity from the Mermaid fence matcher triggered the same assertion in all runs. `node --test test/sources.test.ts` was already fast (148 ms on the baseline). The gain comes from documenting which command to run first, not speeding up the test itself. A focused run is extra work if immediately followed by the full check. Always run the full check before finishing.

## Type and lint coverage

| Standalone command (six runs each) | Median | Peak MiB | Exit on TS2322 |
| ---------------------------------- | -----: | -------: | -------------: |
| `tsc --noEmit`                     | 102 ms |      101 |              1 |
| `tsrs --noEmit`                    |  86 ms |       51 |              2 |
| `tsrs --noEmit --fast`             |  85 ms |       52 |              2 |

All three saw the same 270 files after normalizing paths to bundled libraries. Keep the standalone `tsc` script: tsrs uses TypeScript 7.1.2 semantics and changes the failure exit code. The fast mode difference was within noise.

- Oxlint covered the same 34 files: all 32 project TypeScript files plus two JS examples. A temporary assignment error in each TS file produced TS2322 at matching locations in all three standalone modes and the combined check. There are no project references. If the TypeScript includes or lint ignores change, repeat this comparison: the combined pass only checks linted files.
- In `src`, `test` and `e2e`, probes caught a floating promise at 2:1 and a promise in a void callback at 3:45 before and after. Separate lint, formatting and test probes failed as expected. All probes were removed.
- Compared effective Oxlint settings for source, tests, browser tests and examples. No existing rule was dropped. The new version adds `no-unsafe-class-instance-assignment` and `no-unsafe-enum-assignment` under the existing categories. Zero findings before and after.
- Five slowest rules in separate `--debug=timings` runs (ms, not wall time): before, `no-misused-promises` 20.79, `no-unsafe-assignment` 18.77, `no-unsafe-return` 10.35, `no-floating-promises` 5.06, `strict-boolean-expressions` 4.48. After, `no-unsafe-enum-assignment` 1.85, `complexity` 1.04, `no-deprecated` 0.90, `no-unsafe-class-instance-assignment` 0.90, `no-misused-promises` 0.83.

## Applicability by playbook order

| Item                                      | Decision                                                                                                                |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 1. Replay CI tasks                        | Needs a separately approved Vite+ migration.                                                                            |
| 2. One-step CI setup                      | Nix supplies Node and pnpm. The compatibility matrix tests a packed artifact, not a checkout with project dependencies. |
| 3. Affected PR tests                      | No Vitest graph; the CLI suite uses subprocesses and runtime file reads.                                                |
| 4. Slowest Vitest phase                   | No Vitest runner or phase report.                                                                                       |
| 5. Vitest imports                         | No Vitest module transforms or shared setup files.                                                                      |
| 6. Vitest doctor                          | Requires Vitest 5.                                                                                                      |
| 7. Sharding                               | No Vitest reports to merge; the tests already run locally in seconds.                                                   |
| 8. Discovery                              | Already limited to `test` and `e2e` by separate globs.                                                                  |
| 9. Serial files                           | No Vitest workers; focused feedback runs a single Node file.                                                            |
| 10. Selective isolation                   | No Vitest projects; preserve Node isolation.                                                                            |
| 11. Vite+ migration                       | No Vite prerequisite; no migration approved.                                                                            |
| 12. Oxlint                                | Already used.                                                                                                           |
| 13. Oxfmt                                 | Already used.                                                                                                           |
| 14. Vite upgrade                          | No Vite build.                                                                                                          |
| 15. Vitest 5                              | Neither Vitest nor Jest is installed. Keep `node:test`.                                                                 |
| 16. Rolldown packaging                    | `tsc` emits individual ESM files. There is no bundle to migrate.                                                        |
| 17. Standalone tsrs                       | Measured, retained `tsc` for the reasons above.                                                                         |
| 18. Combined check                        | Kept. No change to the standalone command or build.                                                                     |
| 19. Browser testing                       | Already uses Chromium. No opt-in change tried.                                                                          |
| 20. Runtime managers                      | Nix pins the tools; Node runs TS directly. No nvm, tsx or ts-node.                                                      |
| 21. Hooks                                 | No Husky or lint-staged setup.                                                                                          |
| 22–23. Warmup and dependency optimization | No Vite development server.                                                                                             |
| 24. Hook filters                          | No owned build plugins.                                                                                                 |
| 25. Agent feedback                        | Kept focused Node and Oxlint commands in `AGENTS.md`.                                                                   |
| 26. Import restrictions                   | No documented project import restriction to translate. No trial.                                                        |
| 27. Cloudflare preset                     | Requires approval for a new blocking policy. Not tried.                                                                 |
| 28. Duplicate downloads                   | One runtime dependency, no browser bundle.                                                                              |
| 29. Tree shaking                          | The package exposes a CLI, not a library API.                                                                           |
| 30–31. Chunk caching and inlining         | No browser chunks or routes.                                                                                            |
| 32. Scaffold                              | Existing project.                                                                                                       |
| 33. Deploy                                | No hosted Vite app.                                                                                                     |
| 34. Bundle analysis                       | No Rolldown bundle.                                                                                                     |
| 35. React Compiler                        | No React components.                                                                                                    |
| 36–37. Bundled dev and chunk maps         | No Vite server or client assets.                                                                                        |
| 38. Build report                          | No Rolldown build.                                                                                                      |
| 39. Lightning CSS                         | No CSS build pipeline.                                                                                                  |
| 40. Native MagicString                    | No source-map plugin.                                                                                                   |
| 41–43. Perf Kit                           | No browser app, long-running server or Worker entry point.                                                              |
| 44. Lazy barrels                          | No Rolldown build or library barrels.                                                                                   |
| 45. Remote cache                          | No Vite+ task cache; remote storage also requires approval.                                                             |
