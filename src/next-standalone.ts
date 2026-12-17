import fs from 'fs';
import fsPromise from 'fs/promises';
import minimist from 'minimist';
import { dirname, isAbsolute, relative, resolve, sep } from 'path';
import { nodeFileTrace } from '@vercel/nft';
import { fileWalk } from './helpers/file-walk.js';
import { getDirname } from './helpers/get-dir-name.js';

type Argv = {
  p: string;
  /**
   * THe project root folder, normally it always `process.cwd()`, it can be a relative path from the repository root folder.
   * @example `docs` for `monorepo`
   * @default `process.cwd()`
   */
  projectCwd: string;

  r: string;
  /**
   * The repository root folder
   * @default `process.cwd()`
   */
  repoCwd: string;
};

const HYPER_ENV_PACKAGE_NAME = '@hyperse/hyper-env';
const ENV_FILE_PATTERN = /^\.env(\..+)?$/;

const splitPathSegments = (filePath: string) =>
  filePath.split(/[\\/]+/).filter((segment) => segment && segment !== '.');

/**
 * Resolves the repository root (the directory containing `node_modules`) from
 * the absolute path of the `hyper-env` binary. Supports both POSIX and Windows
 * separators and only matches a real `node_modules` path segment.
 */
export const resolveRepoCwdFromBinFile = (binFile: string) => {
  const match = /^(.*?)([\\/])node_modules[\\/]/.exec(binFile);
  return match ? `${match[1]}${match[2]}` : null;
};

const isPathInside = (parent: string, child: string) => {
  const rel = relative(parent, child);
  if (!rel || isAbsolute(rel)) {
    return false;
  }
  return (
    rel !== '..' &&
    !rel.startsWith(`..${sep}`) &&
    !rel.startsWith('../') &&
    !rel.startsWith('..\\')
  );
};

/**
 * Maps a file path traced relative to `repoCwd` to its destination relative to
 * `.next/standalone`.
 *
 * - Flattens pnpm's `node_modules/.pnpm/<pkg>/node_modules/<name>` layout so the
 *   CLI is available at the documented `node_modules/@hyperse/hyper-env` path.
 * - When the package is installed under `node_modules`, isolates its transitive
 *   dependencies under `node_modules/@hyperse/hyper-env/node_modules` so they
 *   cannot overwrite packages already traced for the app by Next standalone.
 */
export const mapStandaloneTargetPath = (
  filePath: string,
  isolateDependencies: boolean
) => {
  const segments = splitPathSegments(filePath);
  const pnpmIndex = segments.indexOf('.pnpm');
  let normalizedSegments = segments;
  if (
    pnpmIndex > 0 &&
    segments[pnpmIndex - 1] === 'node_modules' &&
    segments[pnpmIndex + 2] === 'node_modules'
  ) {
    const flattenedSegments = segments.slice(pnpmIndex + 3);
    if (flattenedSegments.length > 0) {
      normalizedSegments = ['node_modules', ...flattenedSegments];
    }
  }

  if (
    normalizedSegments[0] !== 'node_modules' ||
    normalizedSegments.length < 2
  ) {
    return filePath;
  }
  if (!isolateDependencies) {
    return normalizedSegments.join(sep);
  }

  const isScopedPackage = normalizedSegments[1].startsWith('@');
  const packageSegments = isScopedPackage
    ? normalizedSegments.slice(1, 3)
    : normalizedSegments.slice(1, 2);
  const restSegments = normalizedSegments.slice(1 + packageSegments.length);
  if (packageSegments.join('/') === HYPER_ENV_PACKAGE_NAME) {
    return normalizedSegments.join(sep);
  }

  return [
    'node_modules',
    '@hyperse',
    'hyper-env',
    'node_modules',
    ...packageSegments,
    ...restSegments,
  ].join(sep);
};

/**
 * https://github.com/vercel/next.js/discussions/59127
 * https://nextjs.org/docs/pages/api-reference/next-config-js/output
 * Next standalone will that copies only the necessary files for a production deployment including select files in node_modules.
 * For `Dockerfile`, it will lose `hyper-env` command, we will also do a staticlly ananlysis all dependencies of `hyper-env` and manually copy them to the `node_modules` folder.
 */
export const nextStandalone = async (args: string[]) => {
  const binFile = getDirname(import.meta.url, '../bin/hyper-env.mjs');
  const defaultRepoCwd = resolveRepoCwdFromBinFile(binFile) ?? process.cwd();

  const defaultProjectCwd = process.cwd();

  const argv = minimist<Argv>(args, {
    '--': true,
    alias: {
      r: 'repoCwd',
      p: 'projectCwd',
    },
    default: {
      repoCwd: defaultRepoCwd,
      projectCwd: defaultProjectCwd,
    },
  });

  const repoCwd = resolve(defaultRepoCwd, argv.repoCwd);
  const projectCwd = resolve(repoCwd, argv.projectCwd);

  if (!isPathInside(repoCwd, binFile)) {
    throw new Error(
      `The repository root "${repoCwd}" does not contain the hyper-env binary "${binFile}". Please pass a valid --repoCwd.`
    );
  }

  const standaloneRoot = resolve(projectCwd, '.next/standalone');
  const copyToStandalone = async (copyFrom: string, relativeTarget: string) => {
    const copyTo = resolve(standaloneRoot, relativeTarget);
    if (!isPathInside(standaloneRoot, copyTo)) {
      throw new Error(
        `Refusing to copy "${copyFrom}" outside of the standalone directory "${standaloneRoot}".`
      );
    }
    const targetDir = dirname(copyTo);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    await fsPromise.copyFile(copyFrom, copyTo);
  };

  const { fileList } = await nodeFileTrace([binFile], {
    base: repoCwd,
  });

  const isolateDependencies =
    splitPathSegments(relative(repoCwd, binFile))[0] === 'node_modules';

  for (const filePath of fileList) {
    const normalizedFilePath = isAbsolute(filePath)
      ? relative(repoCwd, filePath)
      : filePath;
    const copyFrom = resolve(repoCwd, normalizedFilePath);
    if (!isPathInside(repoCwd, copyFrom)) {
      throw new Error(
        `Refusing to copy traced file "${filePath}" outside of the repository root "${repoCwd}".`
      );
    }
    const segments = splitPathSegments(normalizedFilePath);
    if (segments.length === 1 && ENV_FILE_PATTERN.test(segments[0])) {
      // dotenv's nft integration includes `<base>/.env`; env files are copied
      // from `projectCwd` below so monorepo root env files do not leak into a
      // sub-project's standalone bundle.
      continue;
    }
    await copyToStandalone(
      copyFrom,
      mapStandaloneTargetPath(normalizedFilePath, isolateDependencies)
    );
  }

  const envFiles = await fileWalk(['.env', '.env.*'], {
    cwd: projectCwd,
    absolute: true,
  });

  for (const absEnvFile of envFiles) {
    const copyFrom = resolve(absEnvFile);
    if (!isPathInside(projectCwd, copyFrom)) {
      throw new Error(
        `Refusing to copy env file "${absEnvFile}" outside of the project root "${projectCwd}".`
      );
    }
    await copyToStandalone(copyFrom, relative(projectCwd, copyFrom));
  }
};
