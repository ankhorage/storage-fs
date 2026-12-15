import { join } from 'node:path';

// Buckets can never start with ".", so this directory cannot collide with object storage.
const SIDECAR_DIRECTORY = '.meta';

/*** Resolve the metadata file that belongs to one object. */
export function sidecarPath(realRoot: string, bucket: string, segments: readonly string[]): string {
  return join(realRoot, SIDECAR_DIRECTORY, bucket, ...segments) + '.json';
}
