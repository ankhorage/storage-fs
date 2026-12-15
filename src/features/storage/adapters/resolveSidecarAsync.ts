import type { StorageResult } from '@ankhorage/contracts/storage';

import { sidecarSegments } from '../utils/sidecarSegments.js';

import { confineObjectPathAsync } from './confineObjectPathAsync.js';

/*** Resolve the confined metadata file of one object; a symlinked `.meta` is rejected. */
export async function resolveSidecarAsync(
  realRoot: string,
  bucket: string,
  path: string,
): Promise<StorageResult<string>> {
  return await confineObjectPathAsync(realRoot, sidecarSegments(bucket, path));
}
