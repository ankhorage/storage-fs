import { rm } from 'node:fs/promises';

import type { StorageRemoveInput, StorageResult } from '@ankhorage/contracts/storage';

import type { FsStorageContext } from '../../../types/fsStorage.js';
import { parseStorageLocation } from '../domain/parseStorageLocation.js';
import { isFileAsync } from '../utils/isFileAsync.js';
import { runGuardedAsync } from '../utils/runGuardedAsync.js';
import { withObjectLockAsync } from '../utils/withObjectLockAsync.js';

import { confineObjectPathAsync } from './confineObjectPathAsync.js';
import { openRootAsync } from './openRootAsync.js';
import { removeSidecarAsync } from './removeSidecarAsync.js';
import { resolveSidecarAsync } from './resolveSidecarAsync.js';

/*** Delete one object; removing an object that does not exist succeeds, so removal is idempotent. */
export async function removeObjectAsync(
  context: FsStorageContext,
  input: StorageRemoveInput,
): Promise<StorageResult> {
  const location = parseStorageLocation(input, context.storageId);
  if (!location.ok) return location;
  const { bucket, segments, path } = location.data;

  return await runGuardedAsync<void>(async () => {
    const realRoot = await openRootAsync(context, false);
    if (realRoot === null) return { ok: true };
    const target = await confineObjectPathAsync(realRoot, [bucket, ...segments]);
    if (!target.ok) return target;

    // Confine the metadata first so that a rejected path never leaves a half-removed object.
    const sidecar = await resolveSidecarAsync(realRoot, bucket, path);
    if (!sidecar.ok) return sidecar;

    await withObjectLockAsync(target.data, async () => {
      if (await isFileAsync(target.data)) {
        await rm(target.data);
        await removeSidecarAsync(sidecar.data);
      }
    });
    return { ok: true };
  });
}
