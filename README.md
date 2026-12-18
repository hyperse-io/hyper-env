# @hyperse/hyper-env

<p align="left">
  <a aria-label="Build" href="https://github.com/hyperse-io/hyper-env/actions?query=workflow%3ACI">
    <img alt="build" src="https://img.shields.io/github/actions/workflow/status/hyperse-io/hyper-env/ci-integrity.yml?branch=main&label=ci&logo=github&style=flat-square&labelColor=000000" />
  </a>
  <a aria-label="stable version" href="https://www.npmjs.com/package/@hyperse/hyper-env">
    <img alt="stable version" src="https://img.shields.io/npm/v/%40hyperse%2Fhyper-env?branch=main&label=version&logo=npm&style=flat-square&labelColor=000000" />
  </a>
  <a aria-label="Top language" href="https://github.com/hyperse-io/hyper-env/search?l=typescript">
    <img alt="GitHub top language" src="https://img.shields.io/github/languages/top/hyperse-io/hyper-env?style=flat-square&labelColor=000000&color=blue">
  </a>
  <a aria-label="Licence" href="https://github.com/hyperse-io/hyper-env/blob/main/LICENSE">
    <img alt="Licence" src="https://img.shields.io/github/license/hyperse-io/hyper-env?style=flat-square&labelColor=000000" />
  </a>
</p>

Runtime Environment Configuration

Populates your environment from `.env` files at **run-time** rather than **build-time**.

- CLI wrapper: `hyper-env [options] -- <command>`.
- Programmatic API: `setupEnv(options)` for standalone use in Node.js entrypoints.
- Deterministic `.env` priority and cross-file variable expansion.
- Next.js standalone helper: `hyper-next-standalone` copies the CLI, its runtime dependencies, and `.env` files into `.next/standalone`.

## Table of contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Getting started](#getting-started)
- [How env files are loaded](#how-env-files-are-loaded)
  - [Loading order and priority](#loading-order-and-priority)
  - [Environment-specific files (`--env` / `envKey`)](#environment-specific-files---env--envkey)
  - [Variable expansion across files](#variable-expansion-across-files)
  - [Empty values (`KEY=`)](#empty-values-key)
  - [Precedence example](#precedence-example)
- [CLI usage](#cli-usage)
  - [Arguments and options](#arguments-and-options)
  - [Examples](#examples)
- [Programmatic usage (`setup-env`)](#programmatic-usage-setup-env)
  - [API](#api)
  - [Standalone examples](#standalone-examples)
  - [Custom target object and `override`](#custom-target-object-and-override)
- [Next.js standalone and Docker](#nextjs-standalone-and-docker)
  - [`hyper-next-standalone`](#hyper-next-standalone)
  - [Dockerfile example](#dockerfile-example)
  - [package.json scripts](#packagejson-scripts)
  - [start.sh](#startsh)
- [Next.js runtime environment variables](#nextjs-runtime-environment-variables)
- [FAQ and troubleshooting](#faq-and-troubleshooting)

## Requirements

- Node.js `>=22.23.5` (see `engines.node` in `package.json`).
- The package is ESM-first. On Node.js 22+, both `import` and `require('@hyperse/hyper-env')` are supported.

## Installation

```bash
# yarn
yarn add @hyperse/hyper-env

# npm
npm install @hyperse/hyper-env

# pnpm
pnpm add @hyperse/hyper-env
```

## Getting started

Create a `.env` file in your project root:

```bash
# .env
NEXT_APP_NEXT="Next.js"
NEXT_APP_CRA="Create React App"
NEXT_APP_NOT_SECRET_CODE="1234"
```

Run any command with the environment loaded:

```bash
hyper-env -- next start
```

Or from a `package.json` script:

```json
{
  "scripts": {
    "start": "hyper-env --env APP_ENV -- next start"
  }
}
```

You can also load `.env` files directly from code with the standalone [`setupEnv`](#programmatic-usage-setup-env) API:

```ts
import { setupEnv } from '@hyperse/hyper-env';
// or: import { setupEnv } from '@hyperse/hyper-env/setup-env';

setupEnv({
  envKey: 'APP_ENV',
  envFilePath: '.env.defaults',
});

console.log(process.env.API_HOST);
```

The example Next.js page in [pages/index.tsx](pages/index.tsx) is used by the integration tests.

## How env files are loaded

### Loading order and priority

When `hyper-env` (or `setupEnv`) runs, it resolves candidate `.env` files against the **current working directory** at the moment of the call.

Priority from highest to lowest:

| Priority | Source                                          | Notes                                                                                  |
| -------- | ----------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1        | Existing `process.env`                          | Never overwritten by `.env` files unless programmatic `override: true` is used.        |
| 2        | Explicit file (`--path` / `-p` / `envFilePath`) | Relative paths resolve from the current working directory; absolute paths are allowed. |
| 3        | `.env.{value}.local`                            | `{value}` is the value of the variable named by `--env` / `envKey`.                    |
| 4        | `.env.local`                                    | Always checked (if it exists).                                                         |
| 5        | `.env.{value}`                                  | Environment-specific file.                                                             |
| 6        | `.env`                                          | Base fallback file.                                                                    |

Important rules:

- **Earlier candidates win.** Priority 2 beats priority 3, which beats priority 4, and so on. This applies both to CLI flags and the programmatic API.
- **Missing files are ignored.** Non-existent candidates do not cause an error.
- **Duplicates are removed.** If `--path .env.local` points at a file that is also a generated candidate, it is loaded once.
- **Existing `process.env` wins.** Values already present in the process environment keep priority 1 unless you explicitly pass `override: true` via `setupEnv({ dotenvOptions: { override: true } })`.
- **`{value}` comes from `process.env[envKey]`.** It is trimmed; if the variable is unset or empty, the two environment-specific candidates are skipped.
- `.env.local` is typically added to `.gitignore`.

### Environment-specific files (`--env` / `envKey`)

`--env` / `-e` (and `envKey` in `setupEnv`) expects the **name of an environment variable**, not the environment value itself.

```bash
# Correct: APP_ENV is read from the environment, and its value selects .env.staging
APP_ENV=staging hyper-env --env APP_ENV -- next start

# Wrong: passes the literal value "staging" as the variable name
hyper-env --env staging -- next start
```

- CLI `--env` defaults to `APP_ENV`.
- Programmatic `setupEnv({ envKey })` defaults to `''` (no environment-specific lookup). Pass `envKey: 'APP_ENV'` to match the CLI default.
- Set `APP_ENV=staging` first, then `hyper-env` also looks for `.env.staging.local`, `.env.staging`, in addition to `.env.local` and `.env`.

### Variable expansion across files

All existing candidate files are **merged from lowest priority to highest priority first**, and variable expansion is then performed **once** on the merged result.

This means:

- A higher-priority file can reference a variable defined in a lower-priority file.
- If multiple files define the same variable, the higher-priority file's value is used and used for expansion.
- Existing `process.env` values are used as the highest-priority values unless `override: true` is set.

Example:

```bash
# .env
HOST=localhost
PORT=3000
API_URL=http://${HOST}:${PORT}

# .env.staging
HOST=staging.example.com

# .env.local
API_URL=http://${HOST}:${PORT}/api
```

Run with `APP_ENV=staging hyper-env --env APP_ENV -- next start`:

- `HOST` = `staging.example.com` (from `.env.staging`, higher priority than `.env`)
- `PORT` = `3000` (from `.env`)
- `API_URL` = `http://staging.example.com:3000/api` (from `.env.local`; its `${HOST}` reference is expanded using the merged value)

If `.env.local` referenced a variable only defined in `.env` and the files were loaded one-by-one in priority order, that reference would have expanded to an empty string. Because `hyper-env` expands after merging, `${VAR}` references across files work as expected.

> Note: values already present in `process.env` are not overridden by `.env` files by default, and dotenv-expand uses those existing values when expanding references. Pass `override: true` programmatically if you explicitly want `.env` values to replace existing environment variables.

### Empty values (`KEY=`)

`hyper-env` follows the standard `dotenv` / POSIX environment semantics: **an empty assignment is still a value**.

```dotenv
REDIS_PORT=
REDIS_PASSWORD=
```

This is **not** equivalent to omitting the variable:

| Scenario                                                                                               | Result                                                                                         |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `.env` contains `REDIS_PORT=` and nothing else defines it                                              | `REDIS_PORT` exists in `process.env` with value `''` (not `undefined`)                         |
| `.env` has `REDIS_PORT=6379`, `.env.local` has `REDIS_PORT=`                                           | `REDIS_PORT` becomes `''` — the higher-priority empty value overrides the lower-priority value |
| Shell already has `REDIS_PORT=6380`, default `override: false`                                         | Keeps `'6380'`; existing `process.env` wins                                                    |
| Shell has `REDIS_PORT=6380`, `setupEnv({ dotenvOptions: { override: true } })`, file has `REDIS_PORT=` | Becomes `''`; `override: true` lets the file's empty value replace the existing value          |

Practical guidance:

- **To mean “not configured”**, omit the line or comment it out (`# REDIS_PORT=6379`). Do not rely on a blank assignment to fall back to a lower-priority file.
- **To provide a default for both unset and empty values**, use shell-style expansion supported by `dotenv-expand`:

  ```dotenv
  REDIS_PORT=${REDIS_PORT:-6379}
  ```

  This expands to `6379` when `REDIS_PORT` is either undefined or `''`.

- **In application code**, choose the check that matches the semantics you need:
  - `process.env.REDIS_PORT ?? '6379'` — only falls back when the variable is `undefined`; an empty string stays `''`.
  - `process.env.REDIS_PORT || '6379'` — treats both `undefined` and `''` as missing.
  - Validate required secrets in your config schema (for example, reject blank strings) instead of relying on presence alone.

### Precedence example

Given `APP_ENV=production`:

```text
process.env.FOO=fromProcess   # highest priority
./config/.env.defaults        FOO=fromExplicitPath
.env.production.local         FOO=fromProductionLocal
.env.local                    FOO=fromLocal
.env.production               FOO=fromProduction
.env                          FOO=fromBase
```

Running `hyper-env -e APP_ENV -p config/.env.defaults -- next start` loads the candidates in this order:

1. `process.env.FOO` (existing value wins)
2. `config/.env.defaults`
3. `.env.production.local`
4. `.env.local`
5. `.env.production`
6. `.env`

If `process.env.FOO` is not set, `FOO` comes from `config/.env.defaults`. If the explicit file is omitted, it comes from `.env.production.local`, then `.env.local`, and so on.

## CLI usage

```bash
hyper-env [options] -- <command>
```

The command after `--` is spawned with inherited stdio and environment. The loaded variables are available in the child process's `process.env`.

- Child exit codes are propagated to the parent.
- If the child is terminated by a signal, `hyper-env` exits with `128 + signal` (for example `SIGKILL` → `137`).
- `SIGINT`, `SIGTERM`, and `SIGHUP` are forwarded to the child process.
- If the command cannot be started, `hyper-env` prints an error and exits with code `127`.
- If no command is provided after `--` (or no `--` is given, e.g. just `hyper-env`), the env files are loaded and the CLI exits.

### Arguments and options

| Option                | Alias | Default   | Description                                                                                                   |
| --------------------- | ----- | --------- | ------------------------------------------------------------------------------------------------------------- |
| `--env <ENV_VAR>`     | `-e`  | `APP_ENV` | Name of an environment variable whose value selects `.env.{value}` and `.env.{value}.local`.                  |
| `--path <file>`       | `-p`  | `''`      | Explicit `.env` file to load with highest file priority (after existing `process.env`). Relative or absolute. |
| `-- <command> [args]` |       |           | Command and arguments to run after env files are loaded.                                                      |

Notes:

- Arguments before `--` are parsed by `hyper-env`; everything after `--` is passed verbatim to the command.
- Positional arguments without `--` are rejected with a helpful error instead of being silently ignored.
- `--env` without a value is rejected; pass the variable name, e.g. `--env APP_ENV`.

### Examples

```bash
# Load .env.local and .env, then run next start
hyper-env -- next start

# Select .env.staging.local / .env.staging using the APP_ENV variable
APP_ENV=staging hyper-env --env APP_ENV -- next start

# Same as above using short flags
APP_ENV=staging hyper-env -e APP_ENV -- node server.js

# Load an explicit env file first (highest file priority)
hyper-env --path config/.env.defaults -- next start

# Combine explicit file and environment-specific files
APP_ENV=staging hyper-env -e APP_ENV -p config/.env.defaults -- node server.js

# Run any Node script
hyper-env -- node scripts/migrate.js
```

Windows PowerShell:

```powershell
$env:APP_ENV = "staging"
npx hyper-env --env APP_ENV -- next start
```

## Programmatic usage (`setup-env`)

`setupEnv` writes the merged values into `process.env` (or a custom target object) and does not require the CLI. It resolves the current working directory at call time, so calling `process.chdir()` before `setupEnv()` works as expected.

Both import paths are supported:

```ts
// Root entry (also exports `main`)
import { setupEnv } from '@hyperse/hyper-env';

// Dedicated subpath
import { setupEnv } from '@hyperse/hyper-env/setup-env';
```

CommonJS on Node.js 22+:

```js
const { setupEnv } = require('@hyperse/hyper-env');
const { setupEnv: setupEnvSubpath } = require('@hyperse/hyper-env/setup-env');
```

### API

```ts
setupEnv(options?: {
  envKey?: string;
  envFilePath?: string;
  dotenvOptions?: Omit<DotenvConfigOptions, 'path'>;
}): void;
```

| Option                     | Default       | Description                                                                                                  |
| -------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------ |
| `envKey`                   | `''`          | Name of the environment variable that selects `.env.{value}` / `.env.{value}.local`.                         |
| `envFilePath`              | `''`          | Explicit env file path, highest file priority. Relative to cwd or absolute.                                  |
| `dotenvOptions.quiet`      | `true`        | Suppresses dotenv's `injected env` log. Set `false` to opt back in.                                          |
| `dotenvOptions.override`   | `false`       | When `true`, values from env files replace existing `process.env` values (file priority is still respected). |
| `dotenvOptions.processEnv` | `process.env` | Object to write values into instead of `process.env`.                                                        |
| `dotenvOptions.encoding`   | `'utf8'`      | File encoding used when parsing env files.                                                                   |
| `dotenvOptions.debug`      | `false`       | Enable dotenv debug logging.                                                                                 |
| `dotenvOptions.fast`       | `false`       | Use dotenv's faster parser.                                                                                  |

> `envKey` defaults to `''` in the programmatic API, unlike the CLI default `APP_ENV`. Pass `envKey: 'APP_ENV'` if you want the same behavior as the CLI.

### Standalone examples

Load the same files as the CLI default (`.env.local` and `.env`):

```ts
import { setupEnv } from '@hyperse/hyper-env';

setupEnv();

console.log(process.env.DATABASE_URL);
```

Load environment-specific files using `APP_ENV`:

```ts
import { setupEnv } from '@hyperse/hyper-env';

setupEnv({ envKey: 'APP_ENV' });

// With APP_ENV=staging this loads (in priority order):
// .env.staging.local, .env.local, .env.staging, .env
```

Use it in a custom Node.js bootstrap before reading configuration:

```ts
// bootstrap.ts
import { setupEnv } from '@hyperse/hyper-env';

setupEnv({
  envKey: 'APP_ENV',
  envFilePath: '.env.defaults',
});

const apiHost = process.env.API_HOST;
// Start your server / read config after setupEnv() has run.
```

Load an explicit file only:

```ts
import { setupEnv } from '@hyperse/hyper-env';

setupEnv({
  envFilePath: 'config/.env.defaults',
});
```

Enable dotenv logging while debugging:

```ts
setupEnv({
  envKey: 'APP_ENV',
  dotenvOptions: { quiet: false, debug: true },
});
```

### Custom target object and `override`

Write into a custom object without touching `process.env`:

```ts
import { setupEnv } from '@hyperse/hyper-env';

const env: Record<string, string | undefined> = {};

setupEnv({
  envKey: 'APP_ENV',
  dotenvOptions: { processEnv: env },
});

console.log(env.API_HOST);
console.log(process.env.API_HOST); // undefined
```

Explicitly let `.env` files override existing `process.env` values:

```ts
import { setupEnv } from '@hyperse/hyper-env';

process.env.API_HOST = 'from-shell';

setupEnv({
  envKey: 'APP_ENV',
  dotenvOptions: { override: true },
});

// API_HOST now comes from the highest-priority env file instead of process.env.
```

`override: true` preserves the file priority order: an explicit path still beats `.env.{value}.local`, which beats `.env.local`, and so on.

### Embedding the CLI

The root entry also exports `main(args)`:

```ts
import { main } from '@hyperse/hyper-env';

main(['--env', 'APP_ENV', '--', 'next', 'start']);
```

This is the same entrypoint used by the `hyper-env` binary.

## Next.js standalone and Docker

Next.js `output: 'standalone'` traces only the files referenced by the Next app. That does not include the `hyper-env` CLI or its runtime dependencies, and may not include your `.env` files. `hyper-next-standalone` fixes this after `next build`.

### `hyper-next-standalone`

```bash
next build && hyper-next-standalone
```

Make sure `next.config.js` / `next.config.mjs` has `output: 'standalone'`.

Options:

| Option               | Alias | Default                                           | Description                                                                                        |
| -------------------- | ----- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `--repoCwd <dir>`    | `-r`  | Directory containing the installed `node_modules` | Repository root used as the base for tracing. Must contain the `hyper-env` binary.                 |
| `--projectCwd <dir>` | `-p`  | `process.cwd()`                                   | Project root whose `.next/standalone` receives files and whose `.env` / `.env.*` files are copied. |

Behavior:

- Traces `bin/hyper-env.mjs` with `@vercel/nft` and copies the CLI plus its runtime dependencies into `.next/standalone`.
- Copies `.env` and `.env.*` files from `projectCwd` into `.next/standalone` (nft's implicit root `.env` trace is skipped to avoid leaking monorepo root env files into a sub-project).
- Handles Windows path separators and pnpm's `node_modules/.pnpm` layout.
- When `hyper-env` is installed under `node_modules`, its transitive dependencies are isolated under `node_modules/@hyperse/hyper-env/node_modules` so they cannot overwrite dependencies already traced for the app.
- Validates `--repoCwd` contains the CLI binary and refuses to copy any file outside `.next/standalone`.
- On failure, prints an error and exits with a non-zero exit code.

Monorepo example:

```json
{
  "scripts": {
    "build-docker": "next build && hyper-next-standalone --repoCwd ../.. --projectCwd apps/web"
  }
}
```

### Dockerfile example

```dockerfile
FROM node:24-alpine AS base
RUN corepack enable

# Install dependencies only when needed
FROM base AS deps
RUN apk add --no-cache libc6-compat

ENV LC_ALL=en_US.UTF-8
WORKDIR /opt

# Install dependencies based on the preferred package manager
COPY package.json yarn.lock* .yarnrc.yml package-lock.json* pnpm-lock.yaml* ./
COPY .yarn/releases/ ./.yarn/releases/

RUN \
  if [ -f yarn.lock ]; then yarn --immutable; \
  elif [ -f package-lock.json ]; then npm ci; \
  elif [ -f pnpm-lock.yaml ]; then corepack enable pnpm && pnpm i --frozen-lockfile; \
  else echo "Lockfile not found." && exit 1; \
  fi

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /opt
COPY --from=deps /opt/node_modules ./node_modules
COPY . .

# `hyper-next-standalone` copies the CLI, its deps, and env files into .next/standalone
RUN yarn build-docker

# Production image, copy all the files and run next
FROM base AS runner
RUN apk add --no-cache curl
WORKDIR /opt

ENV NODE_ENV=production

RUN addgroup --system --gid 700 op
RUN adduser --system --uid 700 op

RUN mkdir .next
RUN chown op:op .next

# The standalone output (including the copied hyper-env CLI and .env files)
COPY --from=builder --chown=op:op /opt/.next/standalone ./
COPY --from=builder --chown=op:op /opt/.next/static ./.next/static

USER op

EXPOSE 8080
ENV PORT=8080
ENV HOSTNAME="0.0.0.0"

COPY start.sh /opt/start.sh
USER root
RUN chmod +x /opt/start.sh
USER op

# server.js is created by next build from the standalone output
# https://nextjs.org/docs/pages/api-reference/next-config-js/output
CMD sh start.sh
```

### package.json scripts

```json
{
  "scripts": {
    "dev": "APP_ENV=rc hyper-env -- next dev",
    "build": "next build",
    "build-docker": "next build && hyper-next-standalone",
    "start": "APP_ENV=prod hyper-env -- next start",
    "start:integration": "APP_ENV=integration hyper-env -- next start",
    "start:prod": "APP_ENV=prod hyper-env -- next start",
    "start:rc": "APP_ENV=rc hyper-env -- next start",
    "docker": "APP_ENV=prod ./node_modules/@hyperse/hyper-env/bin/hyper-env.mjs -- node server.js",
    "docker:integration": "APP_ENV=integration ./node_modules/@hyperse/hyper-env/bin/hyper-env.mjs -- node server.js",
    "docker:prod": "APP_ENV=prod ./node_modules/@hyperse/hyper-env/bin/hyper-env.mjs -- node server.js",
    "docker:rc": "APP_ENV=rc ./node_modules/@hyperse/hyper-env/bin/hyper-env.mjs -- node server.js"
  }
}
```

### start.sh

```sh
exec npm run "docker:${DeployEnv}"
```

`exec` keeps `hyper-env` as the container's main process, and `hyper-env` forwards `SIGTERM` / `SIGINT` to `node server.js` for graceful shutdown.

## Next.js runtime environment variables

Next.js bundles environment variables for the browser at build time. See:

- https://nextjs.org/docs/pages/building-your-application/configuring/environment-variables

`hyper-env` attaches environment variables to `process.env` at **runtime** on the server only. To expose runtime env variables to browser code, use `next-runtime-env` (or a similar mechanism); otherwise browser-side code will not see them. If you use the Pages Router, the page must use SSR.

```json
{
  "dependencies": {
    "next-runtime-env": "^3.2.2"
  }
}
```

```tsx
// pages/env.tsx
import type { GetServerSideProps } from 'next';
import { HealthClient } from './client';

// Must be SSR for `next-runtime-env`.
export const getServerSideProps: GetServerSideProps = async () => {
  return {
    props: {},
  };
};

export default function EnvPage() {
  return (
    <div>
      <HealthClient />
    </div>
  );
}
```

```tsx
// pages/client.tsx
'use client';

import { env } from 'next-runtime-env';

export default function HealthClient() {
  return (
    <div>
      <p>Client env:</p>
      <div>
        <p>NEXT_PUBLIC_ENV(env): {env('NEXT_PUBLIC_ENV')}</p>
        <p>NEXT_PUBLIC_TEXT(process): {process.env.NEXT_PUBLIC_TEXT}</p>
      </div>
    </div>
  );
}
```

```tsx
// pages/_app.tsx
import { PublicEnvScript } from 'next-runtime-env';

<PublicEnvScript />;
```

## FAQ and troubleshooting

### Why is my env value not used?

Check the priority order:

1. Existing `process.env` values always win unless `override: true` is used programmatically.
2. An explicit `--path` / `envFilePath` beats `.env.{value}.local`, `.env.local`, `.env.{value}`, and `.env`.
3. A higher-priority file beats a lower-priority one.

Use `setupEnv({ dotenvOptions: { quiet: false, debug: true } })` to inspect which values are being set.

### `hyper-env --env staging -- next start` does not load `.env.staging`

`--env` takes the **name** of the environment variable, not its value:

```bash
APP_ENV=staging hyper-env --env APP_ENV -- next start
```

### Why does `setupEnv({})` not load `.env.staging`?

The programmatic API defaults `envKey` to `''`. Pass `setupEnv({ envKey: 'APP_ENV' })` (and set `APP_ENV=staging`) to enable environment-specific files.

### `hyper-next-standalone` says the repo root does not contain the hyper-env binary

When running from a monorepo or a custom directory, pass the repository root that contains `node_modules` and the installed `hyper-env` binary:

```bash
hyper-next-standalone --repoCwd ../.. --projectCwd apps/web
```

### Why does `hyper-env -- next start` print an error about `"--"`?

Put the command after `--`:

```bash
hyper-env -- next start
```

### Why doesn't the browser see a variable loaded by hyper-env?

Browser env values in Next.js are inlined at build time. See [Next.js runtime environment variables](#nextjs-runtime-environment-variables) and expose runtime values through `next-runtime-env` for client components.
