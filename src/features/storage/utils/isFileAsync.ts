import { lstat } from 'node:fs/promises';

import { isMissingEntry } from './isMissingEntry.js';

/*** Report whether a regular file exists at the path; links and directories are not objects. */
export async function isFileAsync(file: string): Promise<boolean> {
  try {
    return (await lstat(file)).isFile();
  } catch (error) {
    if (isMissingEntry(error)) return false;
    throw error;
  }
}
