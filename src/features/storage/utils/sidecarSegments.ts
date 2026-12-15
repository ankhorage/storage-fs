import { createHash } from 'node:crypto';

// Buckets can never start with ".", so this directory cannot collide with object storage.
const SIDECAR_DIRECTORY = '.meta';

/***
 * Name the metadata file of one object below the root.
 *
 * The name is a digest of the bucket and the full object path. Metadata therefore never shares a
 * directory tree with other metadata, so objects such as `foo` and `foo.json/bar` cannot collide.
 */
export function sidecarSegments(bucket: string, path: string): readonly string[] {
  const identity = createHash('sha256')
    .update(JSON.stringify([bucket, path]))
    .digest('hex');
  return [SIDECAR_DIRECTORY, `${identity}.json`];
}
