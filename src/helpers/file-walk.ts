import type { Options } from 'globby';
import { globby } from 'globby';

export const fileWalk = (
  pattern: string | readonly string[],
  options: Options = {}
): Promise<string[]> => {
  // `globby@17` widened `Options.ignore` to `string | readonly string[]`.
  // Normalize a single string so it is not spread into individual characters.
  const ignorePattern =
    typeof options.ignore === 'string'
      ? [options.ignore]
      : (options.ignore ?? []);
  return globby(pattern, {
    absolute: false,
    dot: true,
    unique: true,
    ...options,
    ignore: [...ignorePattern, '**/__MACOSX/**', '**/*.DS_Store'],
  });
};
