import type { StorageResult } from '@ankhorage/contracts/storage';
import type { StorageReadInput, StorageReadResult } from '@ankhorage/contracts/storage-read';

import type { FsStorageContext } from '../../../types/fsStorage.js';
import { parseStorageLocation } from '../domain/parseStorageLocation.js';
import { runGuardedAsync } from '../utils/runGuardedAsync.js';
import { storageFailure } from '../utils/storageFailure.js';
import { withObjectLockAsync } from '../utils/withObjectLockAsync.js';

import { confineObjectPathAsync } from './confineObjectPathAsync.js';
import { openRootAsync } from './openRootAsync.js';
import { readFileBytesAsync } from './readFileBytesAsync.js';
import { readSidecarContentTypeAsync } from './readSidecarContentTypeAsync.js';
import { resolveSidecarAsync } from './resolveSidecarAsync.js';

/***
 * Read the complete bytes of one stored object directly from the filesystem.
 *
 * Nothing is served or fetched over HTTP and nothing is written. When `maxBytes` is set, an object
 * above the limit fails with `size_limit_exceeded` and no bytes are returned.
 */
export async function readObjectAsync(
  context: FsStorageContext,
  input: StorageReadInput,
): Promise<StorageResult<StorageReadResult>> {
  const location = parseStorageLocation(input, context.storageId);
  if (!location.ok) return location;
  const limit = readMaxBytes(input.maxBytes);
  if (!limit.ok) return limit;
  const { bucket, segments, storageId, path } = location.data;

  return await runGuardedAsync(async () => {
    const realRoot = await openRootAsync(context, false);
    if (realRoot === null) return storageFailure('not_found', 'No object exists at this path.');
    const target = await confineObjectPathAsync(realRoot, [bucket, ...segments]);
    if (!target.ok) return target;

    return await withObjectLockAsync(target.data, async () => {
      const content = await readFileBytesAsync(realRoot, target.data, limit.data);
      if (!content.ok) return content;
      // Metadata is only needed once the object itself has been read successfully.
      const sidecar = await resolveSidecarAsync(realRoot, bucket, path);
      if (!sidecar.ok) return sidecar;
      const contentType = await readSidecarContentTypeAsync(sidecar.data);
      const { body, etag } = content.data;
      return {
        ok: true,
        data: {
          ...(storageId === undefined ? {} : { storageId }),
          bucket,
          path,
          body,
          sizeBytes: body.byteLength,
          ...(contentType === undefined ? {} : { contentType }),
          etag,
        },
      };
    });
  });
}

/*** Validate the optional byte limit; undefined means unbounded. */
function readMaxBytes(maxBytes: number | undefined): StorageResult<number | undefined> {
  if (maxBytes === undefined) return { ok: true, data: undefined };
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    return storageFailure('invalid_max_bytes', 'maxBytes must be a non-negative integer.');
  }
  return { ok: true, data: maxBytes };
}
