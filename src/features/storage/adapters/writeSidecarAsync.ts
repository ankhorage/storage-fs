import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { sidecarPath } from '../utils/sidecarPath.js';

/*** Persist the content type of an object, or drop stale metadata when there is none. */
export async function writeSidecarAsync(
  realRoot: string,
  bucket: string,
  segments: readonly string[],
  contentType: string | undefined,
): Promise<void> {
  const file = sidecarPath(realRoot, bucket, segments);
  if (contentType === undefined) {
    await rm(file, { force: true });
    return;
  }
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ contentType }));
}
