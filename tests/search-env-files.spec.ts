import fs from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { searchEnvFiles } from '../src/helpers/search-env-files.js';

describe('searchEnvFiles', () => {
  let originalCwd: string;
  const tempDirs: string[] = [];

  const createTempDir = () => {
    const dir = fs.realpathSync(
      fs.mkdtempSync(join(os.tmpdir(), 'hyper-env-search-'))
    );
    tempDirs.push(dir);
    return dir;
  };

  beforeEach(() => {
    originalCwd = process.cwd();
  });

  afterEach(() => {
    process.chdir(originalCwd);
    vi.unstubAllEnvs();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns candidates in priority order', () => {
    const dir = createTempDir();
    process.chdir(dir);
    vi.stubEnv('APP_ENV', 'staging');

    expect(
      searchEnvFiles({
        envKey: 'APP_ENV',
        envFilePath: '.env.defaults',
      })
    ).toEqual([
      join(dir, '.env.defaults'),
      join(dir, '.env.staging.local'),
      join(dir, '.env.local'),
      join(dir, '.env.staging'),
      join(dir, '.env'),
    ]);
  });

  it('deduplicates explicit path matching a generated candidate', () => {
    const dir = createTempDir();
    process.chdir(dir);
    vi.stubEnv('APP_ENV', 'staging');

    expect(
      searchEnvFiles({
        envKey: 'APP_ENV',
        envFilePath: '.env.local',
      })
    ).toEqual([
      join(dir, '.env.local'),
      join(dir, '.env.staging.local'),
      join(dir, '.env.staging'),
      join(dir, '.env'),
    ]);
  });

  it('trims the env key value and explicit env file path', () => {
    const dir = createTempDir();
    process.chdir(dir);
    vi.stubEnv('APP_ENV', ' staging ');

    expect(
      searchEnvFiles({
        envKey: 'APP_ENV',
        envFilePath: '  .env.defaults  ',
      })
    ).toEqual([
      join(dir, '.env.defaults'),
      join(dir, '.env.staging.local'),
      join(dir, '.env.local'),
      join(dir, '.env.staging'),
      join(dir, '.env'),
    ]);
  });

  it('supports absolute env file paths', () => {
    const dir = createTempDir();
    const customFile = join(dir, 'config.env');
    process.chdir(dir);

    expect(
      searchEnvFiles({
        envKey: 'APP_ENV',
        envFilePath: customFile,
      })[0]
    ).toBe(customFile);
  });

  it('resolves against the current working directory at call time', () => {
    const firstDir = createTempDir();
    const secondDir = createTempDir();

    process.chdir(firstDir);
    const firstCandidates = searchEnvFiles({
      envKey: 'APP_ENV',
      envFilePath: '',
    });
    expect(firstCandidates).toContain(join(firstDir, '.env'));

    process.chdir(secondDir);
    const secondCandidates = searchEnvFiles({
      envKey: 'APP_ENV',
      envFilePath: '',
    });
    expect(secondCandidates).toContain(join(secondDir, '.env'));
    expect(secondCandidates).not.toContain(join(firstDir, '.env'));
  });
});
