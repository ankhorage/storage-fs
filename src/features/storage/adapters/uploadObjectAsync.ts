import { randomUUID } from 'node:crypto';
import { link, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { StorageUploadInput, StorageUploadResult } from '@ankhorage/contracts/storage';
import type { StorageResult } from '@ankhorage/contracts/storage';

import type { FsStorageContext } from '../../../types/fsStorage.js';
import { buildPublicUrl } from '../domain/buildPublicUrl.js';
import { parseStorageLocation } from '../domain/parseStorageLocation.js';
import { isFileAsync } from '../utils/isFileAsync.js';
import { runGuardedAsync } from '../utils/runGuardedAsync.js';
import { storageFailure } from '../utils/storageFailure.js';

import { confineObjectPathAsync } from './confineObjectPathAsync.js';
import { openRootAsync } from './openRootAsync.js';
import { writeSidecarAsync } from './writeSidecarAsync.js';

// Staged uploads live below the root so the final step stays on one filesystem and is atomic.
const STAGING_DIRECTORY = '.tmp';

/***
 * Store one object atomically.
 *
 * Without `upsert` an existing object is never replaced; with `upsert` it is replaced as a whole.
 * Readers never observe a partially written object.
 */
export async function uploadObjectAsync(
  context: FsStorageContext,
  input: StorageUploadInput,
): Promise<StorageResult<StorageUploadResult>> {
  const location = parseStorageLocation(input, context.storageId);
  if (!location.ok) return location;
  if (!(input.body instanceof Uint8Array)) {
    return storageFailure('invalid_body', 'The upload body must be a Uint8Array.');
  }
  const { body, contentType, upsert } = input;
  const { bucket, segments, storageId, path } = location.data;

  return await runGuardedAsync(async () => {
    const realRoot = await openRootAsync(context, true);
    if (realRoot === null) return storageFailure('io_error', 'The root directory is unavailable.');
    const target = await confineObjectPathAsync(realRoot, [bucket, ...segments]);
    if (!target.ok) return target;

    await mkdir(dirname(target.data), { recursive: true });
    const stagedFile = join(realRoot, STAGING_DIRECTORY, randomUUID());
    await mkdir(dirname(stagedFile), { recursive: true });
    try {
      await writeFile(stagedFile, body, { flag: 'wx' });
      const published = await publishAsync(stagedFile, target.data, upsert === true);
      if (!published.ok) return published;
    } finally {
      await rm(stagedFile, { force: true });
    }
    await writeSidecarAsync(realRoot, bucket, segments, contentType);

    const publicUrl =
      context.publicBaseUrl === undefined
        ? undefined
        : buildPublicUrl(context.publicBaseUrl, location.data);
    return {
      ok: true,
      data: {
        asset: {
          ...(storageId === undefined ? {} : { storageId }),
          bucket,
          path,
          ...(publicUrl === undefined ? {} : { publicUrl }),
        },
      },
    };
  });
}

/*** Move a staged file to its final path, refusing to replace an existing object unless asked. */
async function publishAsync(
  stagedFile: string,
  target: string,
  replace: boolean,
): Promise<StorageResult> {
  if (replace) {
    await rename(stagedFile, target);
    return { ok: true };
  }
  try {
    // A hard link fails atomically when the target exists, unlike an exists-then-rename check.
    await link(stagedFile, target);
    return { ok: true };
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'EEXIST') {
      return (await isFileAsync(target))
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
