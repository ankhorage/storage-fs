import { mkdir, realpath } from 'node:fs/promises';

import type { FsStorageContext } from '../../../types/fsStorage.js';
import { isMissingEntry } from '../utils/isMissingEntry.js';

/*** Resolve the real root directory, optionally creating it; null means it does not exist. */
export async function openRootAsync(
  context: FsStorageContext,
  create: boolean,
): Promise<null | string> {
  if (create) await mkdir(context.rootDir, { recursive: true });
  try {
    return await realpath(context.rootDir);
  } catch (error) {
    if (isMissingEntry(error)) return null;
    throw error;
  }
}
