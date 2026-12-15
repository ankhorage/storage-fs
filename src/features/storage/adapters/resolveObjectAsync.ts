import type {
  StorageResolveInput,
  StorageResolveResult,
  StorageResult,
} from '@ankhorage/contracts/storage';

import type { FsStorageContext } from '../../../types/fsStorage.js';
import { buildPublicUrl } from '../domain/buildPublicUrl.js';
import { parseStorageLocation } from '../domain/parseStorageLocation.js';
import { isFileAsync } from '../utils/isFileAsync.js';
import { runGuardedAsync } from '../utils/runGuardedAsync.js';
import { storageFailure } from '../utils/storageFailure.js';

import { confineObjectPathAsync } from './confineObjectPathAsync.js';
import { openRootAsync } from './openRootAsync.js';

/*** Resolve an existing object to its public URL; signed access is not supported. */
export async function resolveObjectAsync(
  context: FsStorageContext,
  input: StorageResolveInput,
): Promise<StorageResult<StorageResolveResult>> {
  const location = parseStorageLocation(input, context.storageId);
  if (!location.ok) return location;
  const access = input.access ?? 'public';
  if (access !== 'public') {
    return storageFailure(
      'unsupported_access',
      `Access "${String(access)}" is not supported; a filesystem has no way to sign URLs.`,
    );
  }
  if (context.publicBaseUrl === undefined) {
    return storageFailure(
      'public_url_unavailable',
      'No publicBaseUrl is configured, so no URL can be derived.',
    );
  }
  const { publicBaseUrl } = context;
  const { bucket, segments, storageId, path } = location.data;

  return await runGuardedAsync(async () => {
    const realRoot = await openRootAsync(context, false);
    const target =
      realRoot === null ? null : await confineObjectPathAsync(realRoot, [bucket, ...segments]);
    if (target !== null && !target.ok) return target;
    if (target === null || !(await isFileAsync(target.data))) {
      return storageFailure('not_found', 'No object exists at this path.');
    }
    return {
      ok: true,
      data: {
        asset: {
          ...(storageId === undefined ? {} : { storageId }),
          bucket,
          path,
          url: buildPublicUrl(publicBaseUrl, location.data),
          access: 'public',
        },
      },
    };
  });
}
