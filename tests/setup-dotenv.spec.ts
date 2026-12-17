import fs from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { setupDotenv } from '../src/helpers/setup-dotenv.js';
import { setupEnv } from '../src/setup-env.js';

const TEST_ENV_PREFIX = 'HYPER_ENV_TEST_';

describe('setupDotenv', () => {
  let originalCwd: string;
  const tempDirs: string[] = [];

  const createTempDir = () => {
    const dir = fs.realpathSync(
      fs.mkdtempSync(join(os.tmpdir(), 'hyper-env-dotenv-'))
    );
    tempDirs.push(dir);
    return dir;
  };

  const writeEnvFile = (dir: string, name: string, contents: string) => {
    fs.writeFileSync(join(dir, name), contents);
  };

  beforeEach(() => {
    originalCwd = process.cwd();
  });

  afterEach(() => {
    process.chdir(originalCwd);
    vi.unstubAllEnvs();
    for (const key of Object.keys(process.env)) {
      if (key.startsWith(TEST_ENV_PREFIX)) {
        delete process.env[key];
      }
    }
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('merges files by priority and expands variables across files', () => {
    const dir = createTempDir();
    writeEnvFile(
      dir,
      '.env',
      [
        'HYPER_ENV_TEST_BASE=fromBase',
        'HYPER_ENV_TEST_FOO=base',
        'HYPER_ENV_TEST_FROM_BASE=http://${HYPER_ENV_TEST_BASE}:3000',
      ].join('\n')
    );
    writeEnvFile(
      dir,
      '.env.local',
      [
        'HYPER_ENV_TEST_FOO=local',
        'HYPER_ENV_TEST_URL=http://${HYPER_ENV_TEST_BASE}:3000',
        'HYPER_ENV_TEST_LOCAL_FOO=${HYPER_ENV_TEST_FOO}',
      ].join('\n')
    );
    process.chdir(dir);

    setupEnv({});

    expect(process.env.HYPER_ENV_TEST_FOO).toBe('local');
    expect(process.env.HYPER_ENV_TEST_BASE).toBe('fromBase');
    expect(process.env.HYPER_ENV_TEST_URL).toBe('http://fromBase:3000');
    expect(process.env.HYPER_ENV_TEST_FROM_BASE).toBe('http://fromBase:3000');
    expect(process.env.HYPER_ENV_TEST_LOCAL_FOO).toBe('local');
  });

  it('does not override variables already present in process.env', () => {
    const dir = createTempDir();
    writeEnvFile(
      dir,
      '.env',
      ['HYPER_ENV_TEST_FOO=fromFile', 'HYPER_ENV_TEST_OTHER=fromFile'].join(
        '\n'
      )
    );
    process.env.HYPER_ENV_TEST_FOO = 'fromShell';

    setupDotenv([join(dir, '.env')]);

    expect(process.env.HYPER_ENV_TEST_FOO).toBe('fromShell');
    expect(process.env.HYPER_ENV_TEST_OTHER).toBe('fromFile');
  });

  it('keeps file priority and expansion when override is enabled', () => {
    const dir = createTempDir();
    writeEnvFile(
      dir,
      '.env.low',
      ['HYPER_ENV_TEST_FOO=low', 'HYPER_ENV_TEST_BASE=fromLow'].join('\n')
    );
    writeEnvFile(
      dir,
      '.env.high',
      [
        'HYPER_ENV_TEST_FOO=high',
        'HYPER_ENV_TEST_SELF=http://${HYPER_ENV_TEST_FOO}',
        'HYPER_ENV_TEST_FROM_LOW=http://${HYPER_ENV_TEST_BASE}',
      ].join('\n')
    );
    process.env.HYPER_ENV_TEST_FOO = 'fromShell';

    setupDotenv([join(dir, '.env.high'), join(dir, '.env.low')], {
      override: true,
    });

    expect(process.env.HYPER_ENV_TEST_FOO).toBe('high');
    expect(process.env.HYPER_ENV_TEST_BASE).toBe('fromLow');
    expect(process.env.HYPER_ENV_TEST_SELF).toBe('http://high');
    expect(process.env.HYPER_ENV_TEST_FROM_LOW).toBe('http://fromLow');
  });

  it('writes to a custom processEnv object', () => {
    const dir = createTempDir();
    writeEnvFile(
      dir,
      '.env',
      [
        'HYPER_ENV_TEST_FOO=bar',
        'HYPER_ENV_TEST_URL=${HYPER_ENV_TEST_FOO}',
      ].join('\n')
    );
    const target: Record<string, string | undefined> = {};

    setupDotenv([join(dir, '.env')], { processEnv: target });

    expect(target.HYPER_ENV_TEST_FOO).toBe('bar');
    expect(target.HYPER_ENV_TEST_URL).toBe('bar');
    expect(process.env.HYPER_ENV_TEST_FOO).toBeUndefined();
  });

  it('ignores missing env files', () => {
    const dir = createTempDir();
    expect(() =>
      setupDotenv([join(dir, '.env.missing')], {
        processEnv: {},
      })
    ).not.toThrow();
  });
});
