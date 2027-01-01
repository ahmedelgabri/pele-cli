# Checks

- After a focused edit, run the matching Node test file, for example `node --test test/sources.test.ts`. For installed CLI behavior, use `pnpm run test:e2e` so the tarball is rebuilt.
- For short lint and type diagnostics, run `pnpm run lint --type-check --format agent`. Use `pnpm run typecheck` for the standalone TypeScript compiler.
- If test selection is uncertain or runs no tests, run `pnpm run check`. Always run it before finishing. It checks types, lint, formatting, unit tests and the packed CLI. Verify the browser tests ran.
- After changing the lockfile or Nix packaging, also run `nix build --no-link` and check the dependency hash in `flake.nix`.
