import fs, { rmSync, writeFileSync } from 'fs';
import fsPromise from 'fs/promises';
import { join } from 'path';
import { getDirname } from '../src/helpers/get-dir-name.js';
import {
  mapStandaloneTargetPath,
  nextStandalone,
  resolveRepoCwdFromBinFile,
} from '../src/next-standalone.js';

describe('Next Standalone', () => {
  const fixtureCwd = getDirname(import.meta.url);
  const envFiles = {
    '.env': '',
    '.env.dev': '',
    '.env.inte': '',
    '.env.rc': '',
    '.env.prod': '',
  };

  beforeAll(() => {
    for (const [envFile] of Object.entries(envFiles)) {
      writeFileSync(join(fixtureCwd, envFile), '');
    }
  });

  afterAll(() => {
    for (const [envFile] of Object.entries(envFiles)) {
      rmSync(join(fixtureCwd, envFile));
    }
  });

  beforeEach(() => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    vi.spyOn(fs, 'mkdirSync');
    vi.spyOn(fsPromise, 'copyFile').mockResolvedValue();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    const node_modules = join(process.cwd(), '.next/standalone/node_modules');
    if (fs.existsSync(node_modules)) {
      rmSync(node_modules, {
        recursive: true,
      });
    }
  });

  it('should copy only the necessary files with default parameters', async () => {
    await nextStandalone([]);

    const fileList = [
      'bin/hyper-env.mjs',
      'dist/index.js',
      'package.json',
      'node_modules/minimist/package.json',
      'node_modules/minimist/index.js',
      'node_modules/dotenv/package.json',
      // `dotenv@18` ships its entrypoint as `dist/index.cjs`.
      'node_modules/dotenv/dist/index.cjs',
      'node_modules/dotenv-expand/package.json',
      // `dotenv-expand@1000` moved its entrypoint under `dist/lib/`.
      'node_modules/dotenv-expand/dist/lib/main.js',
    ];

    for (const filePath of fileList) {
      expect(fsPromise.copyFile).toHaveBeenCalledWith(
        join(process.cwd(), filePath),
        join(process.cwd(), '.next/standalone', filePath)
      );
    }
  });

  it('should copy only the necessary files with specificed correct parameters', async () => {
    const repoCwd = process.cwd();
    const projectCwd = process.cwd();
    await nextStandalone(['--repoCwd', repoCwd, '--projectCwd', projectCwd]);

    const fileList = [
      'bin/hyper-env.mjs',
      'dist/index.js',
      'package.json',
      'node_modules/minimist/package.json',
      'node_modules/minimist/index.js',
      'node_modules/dotenv/package.json',
      // `dotenv@18` ships its entrypoint as `dist/index.cjs`.
      'node_modules/dotenv/dist/index.cjs',
      'node_modules/dotenv-expand/package.json',
      // `dotenv-expand@1000` moved its entrypoint under `dist/lib/`.
      'node_modules/dotenv-expand/dist/lib/main.js',
    ];

    for (const filePath of fileList) {
      expect(fsPromise.copyFile).toHaveBeenCalledWith(
        join(process.cwd(), filePath),
        join(process.cwd(), '.next/standalone', filePath)
      );
    }
  });

  it('should copy .env files from the project working directory', async () => {
    await nextStandalone([
      '--repoCwd',
      process.cwd(),
      '--projectCwd',
      fixtureCwd,
    ]);
    for (const envFile of Object.keys(envFiles)) {
      expect(fsPromise.copyFile).toHaveBeenCalledWith(
        join(fixtureCwd, envFile),
        join(fixtureCwd, '.next/standalone', envFile)
      );
    }
  });

  it('should reject a repoCwd that does not contain the hyper-env binary', async () => {
    await expect(
      nextStandalone(['--repoCwd', '/fromBase', '--projectCwd', '/copyToBase'])
    ).rejects.toThrow(/does not contain the hyper-env binary/);
  });

  it('should reject an invalid repoCwd provided via aliases', async () => {
    await expect(
      nextStandalone(['-r', '/fromBase', '-p', '/copyToBase'])
    ).rejects.toThrow(/does not contain the hyper-env binary/);
  });

  describe('path helpers', () => {
    it('resolves repo cwd from POSIX and Windows bin paths', () => {
      expect(
        resolveRepoCwdFromBinFile(
          '/app/node_modules/@hyperse/hyper-env/bin/hyper-env.mjs'
        )
      ).toBe('/app/');
      expect(
        resolveRepoCwdFromBinFile(
          'C:\\app\\node_modules\\@hyperse\\hyper-env\\bin\\hyper-env.mjs'
        )
      ).toBe('C:\\app\\');
      expect(
        resolveRepoCwdFromBinFile(
          '/home/node_modules_backup/app/node_modules/@hyperse/hyper-env/bin/hyper-env.mjs'
        )
      ).toBe('/home/node_modules_backup/app/');
      expect(resolveRepoCwdFromBinFile('/app/bin/hyper-env.mjs')).toBeNull();
    });

    it('isolates dependencies when hyper-env is installed in node_modules', () => {
      expect(
        mapStandaloneTargetPath(
          'node_modules/@hyperse/hyper-env/bin/hyper-env.mjs',
          true
        )
      ).toBe(
        join('node_modules', '@hyperse', 'hyper-env', 'bin', 'hyper-env.mjs')
      );
      expect(
        mapStandaloneTargetPath('node_modules/dotenv/dist/index.cjs', true)
      ).toBe(
        join(
          'node_modules',
          '@hyperse',
          'hyper-env',
          'node_modules',
          'dotenv',
          'dist',
          'index.cjs'
        )
      );
      expect(
        mapStandaloneTargetPath('node_modules/dotenv/dist/index.cjs', false)
      ).toBe(join('node_modules', 'dotenv', 'dist', 'index.cjs'));
    });

    it('flattens pnpm store paths', () => {
      expect(
        mapStandaloneTargetPath(
          'node_modules/.pnpm/dotenv@18.0.10/node_modules/dotenv/dist/index.cjs',
          true
        )
      ).toBe(
        join(
          'node_modules',
          '@hyperse',
          'hyper-env',
          'node_modules',
          'dotenv',
          'dist',
          'index.cjs'
        )
      );
      expect(
        mapStandaloneTargetPath(
          'node_modules/.pnpm/@hyperse+hyper-env@1.1.1/node_modules/@hyperse/hyper-env/bin/hyper-env.mjs',
          true
        )
      ).toBe(
        join('node_modules', '@hyperse', 'hyper-env', 'bin', 'hyper-env.mjs')
      );
    });
  });
});
