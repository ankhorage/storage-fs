import { rm } from 'node:fs/promises';

import { sidecarPath } from '../utils/sidecarPath.js';

/*** Remove the metadata of an object; a missing file is not an error. */
export async function removeSidecarAsync(
  realRoot: string,
  bucket: string,
  segments: readonly string[],
): Promise<void> {
  await rm(sidecarPath(realRoot, bucket, segments), { force: true });
}
