import dotenv, { type DotenvConfigOptions } from 'dotenv';
import dotenvExpand from 'dotenv-expand';
import { existsSync } from 'node:fs';

/** setupDotenv is used to setup the dotenv files
 * @param dotenvFiles the list of dotenv files to setup, ordered from highest to lowest priority
 * @param dotenvOptions the options to pass to the dotenv config
 * */
export const setupDotenv = (
  dotenvFiles: string[],
  dotenvOptions: Omit<DotenvConfigOptions, 'path'> = {}
) => {
  const {
    processEnv: targetEnv = process.env,
    override = false,
    ...configOptions
  } = dotenvOptions;

  // Parse and merge files from lowest to highest priority so values in a
  // higher-priority file win. Values already present in `process.env` keep the
  // highest priority unless `override` is explicitly requested.
  const parsed: Record<string, string> = {};
  for (const dotenvFile of [...dotenvFiles].reverse()) {
    if (!existsSync(dotenvFile)) {
      continue;
    }
    const fileParsed: Record<string, string> = {};
    dotenv.config({
      // `dotenv@18` started logging `◇ injected env (n) from <path>` to
      // stderr on every successful load. Defaulting to quiet keeps the
      // pre-v18 silent behaviour (and keeps stdout/stderr clean for the
      // CLI), while callers can still opt back in via `quiet: false`.
      quiet: true,
      ...configOptions,
      path: dotenvFile,
      // Parse each file in isolation; the merged result is expanded once
      // below so cross-file variable references resolve correctly.
      processEnv: fileParsed,
      override: true,
    });
    Object.assign(parsed, fileParsed);
  }

  if (Object.keys(parsed).length === 0) {
    return;
  }

  // `dotenv-expand` resolves variables from `processEnv` before `parsed`.
  // Seed it with the target environment; with `override: true`, drop keys
  // defined in the env files so references resolve to the file values.
  const expansionEnv: Record<string, string> = {};
  for (const [key, value] of Object.entries(targetEnv)) {
    if (typeof value === 'string') {
      expansionEnv[key] = value;
    }
  }
  if (override) {
    for (const key of Object.keys(parsed)) {
      delete expansionEnv[key];
    }
  }

  const expanded = dotenvExpand.expand({
    parsed,
    processEnv: expansionEnv,
  });
  const expandedParsed = expanded.parsed ?? parsed;

  for (const [key, value] of Object.entries(expandedParsed)) {
    if (override || !Object.prototype.hasOwnProperty.call(targetEnv, key)) {
      targetEnv[key] = value;
    }
  }
};
