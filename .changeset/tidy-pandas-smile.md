---
'@hyperse/hyper-env': minor
---

Dependency refresh and toolchain alignment.

**Breaking**
- Raised the minimum supported runtime to Node.js `>=22.23.5` (`engines.node`) to match the requirements of the upgraded dev tooling (notably `commitizen@6`, which requires `^22.23.5 || ^24.22.3 || >=26.13.1`). The runtime dependencies themselves only require Node.js `>=22`.
- Upgraded `globby` from `^16.2.4` to `^17.0.0` (major), which requires Node.js `>=22` and widens `Options.ignore` to `string | readonly string[]`.

**Changed**
- `@vercel/nft` `^1.11.0` → `^1.11.23`, `dotenv` `^18.0.8` → `^18.0.10`.
- Dev tooling: `@hyperse/eslint-config-hyperse` `^1.7.5` → `^2.1.0` (major; `tsconfig.base.json` now targets `ES2023`), `commitizen` `^4.3.2` → `^6.1.0` (major), `cz-conventional-changelog` `^3.3.0` → `^6.1.3` (major), `@changesets/changelog-github` `^1.0.1` → `^2.0.1` (major), `@changesets/cli` `^3.0.3` → `^3.2.0`, `@commitlint/cli`/`@commitlint/config-conventional` `^21.2.3` → `^21.3.0`, `eslint` `^10.12.0` → `^10.17.0`, `lint-staged` `^17.6.0` → `^17.7.0`, `next` `^16.4.1` → `^16.5.2`, `tsup` `^9.0.0`, `vite` `^8.3.4` → `^8.4.4`, `vitest` `^5.0.4` → `^5.1.2`, `@types/node` `^26.6.5` → `^26.6.12`, `@types/react` `^19.3.0` → `^19.3.4`, `@hyperse/exec-program` `^1.2.1` → `^1.2.2`.
- Pinned `typescript` to `6.x` in both `devDependencies` and `resolutions` (previously `devDependencies` declared `7.x` while `resolutions` forced `6.x`, leaving TS 7 unsupported/uninstalled; `@hyperse/eslint-config-hyperse@2` also requires `typescript <7`).
- Bumped the package manager from `yarn@4.18.1` to `yarn@4.19.0`.
- Added `.nvmrc` (`24`) matching the Node.js version used by CI.

**Fixed**
- `fileWalk` now normalizes `options.ignore` so a single string pattern is not spread into individual characters (globby 17 widened the option to `string | readonly string[]`).
- `setupDotenv` now parses/merges all env files in priority order and expands variables once, so higher-priority files can reference variables defined in lower-priority files (previously `.env.local` referencing `${HOST}` from `.env` expanded to an empty value). `override: true` keeps file priority while overriding pre-existing `process.env` values.
- `searchEnvFiles` resolves paths against `process.cwd()` at call time instead of caching `realpathSync(process.cwd())` at module load, so `process.chdir()` and programmatic `setupEnv()` usage work correctly.
- `hyper-env` CLI now handles child process `error` events (exit code 127 with a clean message instead of an unhandled `ENOENT` stack), maps signal termination to `128 + signal` instead of exit code 0, forwards `SIGINT`/`SIGTERM`/`SIGHUP` to the child, supports Windows `.cmd` shims, and validates unexpected positional arguments / missing `--env` values.
- `hyper-next-standalone` now resolves the repo root correctly on Windows and for paths containing `node_modules` as a substring, validates `--repoCwd` and refuses path traversal outside `.next/standalone`, skips nft-traced `.env` files so monorepo root env files do not leak into sub-project standalone bundles, flattens pnpm store paths, and isolates transitive dependencies under `@hyperse/hyper-env/node_modules` when the package is installed in `node_modules`. The bin now reports failures with a non-zero exit code instead of an unhandled rejection.
- `exports` now lists `types` first, provides a `default` condition for both entries (enabling `require('@hyperse/hyper-env')` on Node.js >=22), adds `main`, and the root entry also exports `setupEnv`.
- Fixed README priority wording (earlier files take priority, not the latter) and documented cross-file variable expansion.
