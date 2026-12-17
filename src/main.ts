import { type ChildProcess, spawn } from 'child_process';
import minimist from 'minimist';
import { constants as osConstants } from 'node:os';
import { searchEnvFiles } from './helpers/search-env-files.js';
import { setupDotenv } from './helpers/setup-dotenv.js';

type Argv = {
  e: string;
  env: string;
  p: string;
  path: string;
};

const FORWARDED_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

const getSignalExitCode = (signal: NodeJS.Signals) => {
  const signalNumber = osConstants.signals[signal];
  return typeof signalNumber === 'number' ? 128 + signalNumber : 1;
};

export const main = (args: string[]) => {
  const argv = minimist<Argv>(args, {
    '--': true,
    alias: {
      e: 'env',
      p: 'path',
    },
    default: {
      e: 'APP_ENV',
      p: '',
    },
    string: ['e', 'env', 'p', 'path'],
  });

  if (argv._.length > 0) {
    console.error(
      `hyper-env: unexpected argument(s) "${argv._.join(' ')}". Put the command after "--", e.g. hyper-env -- next start`
    );
    process.exitCode = 1;
    return;
  }

  const envKey = typeof argv.env === 'string' ? argv.env.trim() : '';
  if (!envKey) {
    console.error(
      'hyper-env: "--env" requires the name of an environment variable (e.g. --env APP_ENV)'
    );
    process.exitCode = 1;
    return;
  }
  const envFilePath = typeof argv.path === 'string' ? argv.path : '';

  const dotenvFiles = searchEnvFiles({
    envKey,
    envFilePath,
  });

  setupDotenv(dotenvFiles);

  const command = argv['--'];
  if (!command || command.length === 0) {
    return;
  }

  const [commandName, ...commandArgs] = command;
  let child: ChildProcess;
  try {
    child = spawn(commandName, commandArgs, {
      stdio: 'inherit',
      // On Windows, package binaries such as `next` are `.cmd` shims which
      // cannot be spawned directly without a shell.
      shell: process.platform === 'win32',
    });
  } catch (error) {
    console.error(
      `hyper-env: failed to run "${commandName}": ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return process.exit(127);
  }

  const signalHandlers = new Map<NodeJS.Signals, () => void>();
  const cleanupSignals = () => {
    for (const [signal, handler] of signalHandlers) {
      process.off(signal, handler);
    }
    signalHandlers.clear();
  };
  for (const signal of FORWARDED_SIGNALS) {
    const handler = () => {
      child.kill(signal);
    };
    signalHandlers.set(signal, handler);
    process.on(signal, handler);
  }

  child.on('error', (error) => {
    cleanupSignals();
    console.error(
      `hyper-env: failed to run "${commandName}": ${error.message}`
    );
    return process.exit(127);
  });
  child.on('exit', (exitCode, signal) => {
    cleanupSignals();
    if (signal) {
      return process.exit(getSignalExitCode(signal));
    }
    return process.exit(exitCode ?? 1);
  });
};
