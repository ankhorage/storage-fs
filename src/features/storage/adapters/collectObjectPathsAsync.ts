import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { isMissingEntry } from '../utils/isMissingEntry.js';

/*** Collect the "/"-separated paths of all regular files below a directory; links are skipped. */
export async function collectObjectPathsAsync(
  directory: string,
  relativePrefix = '',
): Promise<readonly string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map(async (entry): Promise<readonly string[]> => {
        const relative = `${relativePrefix}${entry.name}`;
        if (entry.isFile()) return [relative];
        if (!entry.isDirectory()) return [];
        return await collectObjectPathsAsync(join(directory, entry.name), `${relative}/`);
      }),
    );
    return nested.flat();
  } catch (error) {
    if (isMissingEntry(error)) return [];
    throw error;
  }
}
