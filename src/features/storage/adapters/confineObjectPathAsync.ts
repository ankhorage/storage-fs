import { lstat } from 'node:fs/promises';
import { join } from 'node:path';

import type { StorageResult } from '@ankhorage/contracts/storage';

import { isMissingEntry } from '../utils/isMissingEntry.js';
import { storageFailure } from '../utils/storageFailure.js';

/***
 * Join validated segments onto the real root and reject any existing symlink on the way.
 *
 * Segments are already free of traversal. Components that do not exist yet are created later as
 * plain directories, so only existing components can redirect a path out of the root.
 */
export async function confineObjectPathAsync(
  realRoot: string,
  segments: readonly string[],
): Promise<StorageResult<string>> {
  const verdict = await inspectComponentsAsync(realRoot, segments);
  return verdict.ok ? { ok: true, data: join(realRoot, ...segments) } : verdict;
}

/*** Walk the existing components of a path and fail on the first symlink. */
async function inspectComponentsAsync(
  current: string,
  remaining: readonly string[],
): Promise<StorageResult> {
  if (remaining.length === 0) return { ok: true };
  const [head, ...tail] = remaining;
  const next = join(current, head);
  try {
    const stats = await lstat(next);
    if (stats.isSymbolicLink()) {
      return storageFailure('unsafe_path', 'The path crosses a symbolic link and is rejected.');
    }
  } catch (error) {
    // A missing component cannot be a link, and nothing below it exists either.
    if (isMissingEntry(error)) return { ok: true };
    throw error;
  }
  return await inspectComponentsAsync(next, tail);
}
