#!/usr/bin/env node

import { nextStandalone } from '../dist/next-standalone.js';

nextStandalone(process.argv.slice(2))
  .then(() => {
    console.log(
      'Extract `hyper-env` dependencies to next standalone node_modules.'
    );
  })
  .catch((error) => {
    console.error(
      `hyper-next-standalone: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    process.exitCode = 1;
  });
