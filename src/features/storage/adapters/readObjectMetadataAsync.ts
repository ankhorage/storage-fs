import { stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { StorageObjectMetadata } from '@ankhorage/contracts/storage';

import { readSidecarContentTypeAsync } from './readSidecarContentTypeAsync.js';

/*** Describe one stored object from its file stats and persisted content type. */
export async function readObjectMetadataAsync(
  realRoot: string,
  bucket: string,
  path: string,
  storageId: string | undefined,
): Promise<StorageObjectMetadata> {
  const segments = path.split('/');
  const stats = await stat(join(realRoot, bucket, ...segments));
  const contentType = await readSidecarContentTypeAsync(realRoot, bucket, segments);
  const createdAtMs = stats.birthtimeMs > 0 ? stats.birthtimeMs : stats.mtimeMs;
  return {
    ...(storageId === undefined ? {} : { storageId }),
    bucket,
    path,
    ...(contentType === undefined ? {} : { contentType }),
    sizeBytes: stats.size,
    createdAt: new Date(createdAtMs).toISOString(),
    updatedAt: stats.mtime.toISOString(),
    // Weak validator: it changes whenever the size or modification time changes.
    etag: `W/"${stats.size}-${Math.trunc(stats.mtimeMs)}"`,
  };
}
