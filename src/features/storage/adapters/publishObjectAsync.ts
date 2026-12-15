import { link, rename, rm } from 'node:fs/promises';

import type { StorageResult } from '@ankhorage/contracts/storage';

import { isFileAsync } from '../utils/isFileAsync.js';
import { storageFailure } from '../utils/storageFailure.js';

export interface PublishFiles {
  /** Fully written staged object body. */
  readonly body: string;
  /** Fully written staged metadata document. */
  readonly metadata: string;
  /** Staging path that keeps a replaced object until the metadata is published. */
  readonly previous: string;
  readonly sidecar: string;
  readonly target: string;
}

/***
 * Publish a staged object together with its metadata.
 *
 * The object goes live first and the metadata second. Should the metadata step fail, the object is
 * rolled back, either removed or restored to its previous content, so a failed upload never leaves
 * a published object behind. Without `replace` an existing object is never touched.
 */
export async function publishObjectAsync(
  files: PublishFiles,
  replace: boolean,
): Promise<StorageResult> {
  const hadPrevious = replace && (await keepPreviousAsync(files));
  if (replace) {
    await rename(files.body, files.target);
  } else {
    const linked = await linkObjectAsync(files);
    if (!linked.ok) return linked;
  }
  try {
    await rename(files.metadata, files.sidecar);
  } catch (error) {
    await rollbackAsync(files, hadPrevious);
    throw error;
  }
  return { ok: true };
}

/*** Set the current object aside so that it can be restored; report whether there was one. */
async function keepPreviousAsync(files: PublishFiles): Promise<boolean> {
  if (!(await isFileAsync(files.target))) return false;
  await link(files.target, files.previous);
  return true;
}

/*** Publish without replacing: a hard link fails atomically when the target exists. */
async function linkObjectAsync(files: PublishFiles): Promise<StorageResult> {
  try {
    await link(files.body, files.target);
    return { ok: true };
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'EEXIST') {
      return (await isFileAsync(files.target))
        ? storageFailure(
            'already_exists',
            'An object already exists at this path; pass upsert to replace it.',
            error,
          )
        : storageFailure('path_conflict', 'A directory already exists at this path.', error);
    }
    throw error;
  }
}

/*** Undo the object publication after the metadata could not be published. */
async function rollbackAsync(files: PublishFiles, hadPrevious: boolean): Promise<void> {
  if (hadPrevious) await rename(files.previous, files.target);
  else await rm(files.target, { force: true });
}
