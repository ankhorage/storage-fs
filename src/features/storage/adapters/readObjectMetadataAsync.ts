import { stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { StorageObjectMetadata, StorageResult } from '@ankhorage/contracts/storage';

import { readSidecarContentTypeAsync } from './readSidecarContentTypeAsync.js';
import { resolveSidecarAsync } from './resolveSidecarAsync.js';

/*** Describe one stored object from its file stats and persisted content type. */
export async function readObjectMetadataAsync(
  realRoot: string,
  bucket: string,
  path: string,
  storageId: string | undefined,
): Promise<StorageResult<StorageObjectMetadata>> {
  const sidecar = await resolveSidecarAsync(realRoot, bucket, path);
  if (!sidecar.ok) return sidecar;
  const stats = await stat(join(realRoot, bucket, ...path.split('/')));
  const contentType = await readSidecarContentTypeAsync(sidecar.data);
  const createdAtMs = stats.birthtimeMs > 0 ? stats.birthtimeMs : stats.mtimeMs;
  return {
    ok: true,
    data: {
      ...(storageId === undefined ? {} : { storageId }),
      bucket,
      path,
      ...(contentType === undefined ? {} : { contentType }),
      sizeBytes: stats.size,
      createdAt: new Date(createdAtMs).toISOString(),
      updatedAt: stats.mtime.toISOString(),
      // Weak validator: it changes whenever the size or modification time changes.
      etag: `W/"${stats.size}-${Math.trunc(stats.mtimeMs)}"`,
    },
  };
}
