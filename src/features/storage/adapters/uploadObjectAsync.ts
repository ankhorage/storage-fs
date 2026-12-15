import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import type { StorageUploadInput, StorageUploadResult } from '@ankhorage/contracts/storage';
import type { StorageResult } from '@ankhorage/contracts/storage';

import type { FsStorageContext } from '../../../types/fsStorage.js';
import { buildPublicUrl } from '../domain/buildPublicUrl.js';
import { parseStorageLocation } from '../domain/parseStorageLocation.js';
import { runGuardedAsync } from '../utils/runGuardedAsync.js';
import { storageFailure } from '../utils/storageFailure.js';
import { withObjectLockAsync } from '../utils/withObjectLockAsync.js';

import { confineObjectPathAsync } from './confineObjectPathAsync.js';
import { openRootAsync } from './openRootAsync.js';
import { type PublishFiles, publishObjectAsync } from './publishObjectAsync.js';
import { resolveSidecarAsync } from './resolveSidecarAsync.js';

// Staged uploads live below the root so the final step stays on one filesystem and is atomic.
const STAGING_DIRECTORY = '.tmp';

interface StagedFiles {
  readonly body: string;
  readonly metadata: string;
  readonly previous: string;
}

/***
 * Store one object atomically.
 *
 * Without `upsert` an existing object is never replaced; with `upsert` it is replaced as a whole.
 * Readers never observe a partially written object, and a failed upload leaves neither a published
 * object nor changed metadata behind.
 */
export async function uploadObjectAsync(
  context: FsStorageContext,
  input: StorageUploadInput,
): Promise<StorageResult<StorageUploadResult>> {
  const location = parseStorageLocation(input, context.storageId);
  if (!location.ok) return location;
  if (!(input.body instanceof Uint8Array)) {
    return storageFailure('invalid_body', 'The upload body must be a Uint8Array.');
  }
  const { body, contentType, upsert } = input;
  const { bucket, segments, storageId, path } = location.data;

  return await runGuardedAsync(async () => {
    const realRoot = await openRootAsync(context, true);
    if (realRoot === null) return storageFailure('io_error', 'The root directory is unavailable.');
    const target = await confineObjectPathAsync(realRoot, [bucket, ...segments]);
    if (!target.ok) return target;
    const sidecar = await resolveSidecarAsync(realRoot, bucket, path);
    if (!sidecar.ok) return sidecar;
    const staged = await confineStagedFilesAsync(realRoot);
    if (!staged.ok) return staged;

    const published = await withObjectLockAsync(target.data, () =>
      stageAndPublishAsync(
        { ...staged.data, sidecar: sidecar.data, target: target.data },
        { body, contentType },
        upsert === true,
      ),
    );
    if (!published.ok) return published;

    const publicUrl =
      context.publicBaseUrl === undefined
        ? undefined
        : buildPublicUrl(context.publicBaseUrl, location.data);
    return {
      ok: true,
      data: {
        asset: {
          ...(storageId === undefined ? {} : { storageId }),
          bucket,
          path,
          ...(publicUrl === undefined ? {} : { publicUrl }),
        },
      },
    };
  });
}

/*** Resolve confined, unique staging files for the body, the metadata, and a replaced object. */
async function confineStagedFilesAsync(realRoot: string): Promise<StorageResult<StagedFiles>> {
  const id = randomUUID();
  const [body, metadata, previous] = await Promise.all(
    ['body', 'metadata', 'previous'].map((role) =>
      confineObjectPathAsync(realRoot, [STAGING_DIRECTORY, `${id}.${role}`]),
    ),
  );
  if (!body.ok) return body;
  if (!metadata.ok) return metadata;
  if (!previous.ok) return previous;
  return { ok: true, data: { body: body.data, metadata: metadata.data, previous: previous.data } };
}

/*** Build the persisted metadata document of an object. */
function describeMetadata(contentType: string | undefined): { readonly contentType?: string } {
  return contentType === undefined ? {} : { contentType };
}

/*** Stage the body and metadata, publish them together, and always remove the staging files. */
async function stageAndPublishAsync(
  files: PublishFiles,
  content: { readonly body: Uint8Array; readonly contentType: string | undefined },
  replace: boolean,
): Promise<StorageResult> {
  // Everything that can fail for structural reasons happens before anything is published.
  await mkdir(dirname(files.target), { recursive: true });
  await mkdir(dirname(files.sidecar), { recursive: true });
  await mkdir(dirname(files.body), { recursive: true });
  try {
    await writeFile(files.body, content.body, { flag: 'wx' });
    await writeFile(files.metadata, JSON.stringify(describeMetadata(content.contentType)), {
      flag: 'wx',
    });
    return await publishObjectAsync(files, replace);
  } finally {
    await Promise.all(
      [files.body, files.metadata, files.previous].map((file) => rm(file, { force: true })),
    );
  }
}
