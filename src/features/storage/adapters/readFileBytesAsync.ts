import { constants } from 'node:fs';
import { type FileHandle, open, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative } from 'node:path';

import type { StorageResult } from '@ankhorage/contracts/storage';

import type { FsStorageFailure } from '../../../types/fsStorage.js';
import { buildEtag } from '../utils/buildEtag.js';
import { isMissingEntry } from '../utils/isMissingEntry.js';
import { storageFailure } from '../utils/storageFailure.js';

/** Complete bytes of one file together with the validator taken from the same open file. */
interface FileBytes {
  readonly body: Uint8Array;
  readonly etag: string;
}

/***
 * Read a whole regular file through a single open handle.
 *
 * The opened handle is checked against the canonical root before and after its use, so a pathname
 * redirected by a concurrent filesystem actor is rejected. Within one adapter process, callers
 * serialize reads with upload and remove. For unsynchronized external writes, size checks detect
 * truncation and extension but cannot detect same-length in-place changes.
 */
export async function readFileBytesAsync(
  realRoot: string,
  file: string,
  maxBytes: number | undefined,
): Promise<StorageResult<FileBytes>> {
  const opened = await openFileAsync(file);
  if (!opened.ok) return opened;
  if (opened.data === null) return notFound();
  const handle = opened.data;
  try {
    const stats = await handle.stat();
    if (!stats.isFile()) return notFound();
    const opened = await verifyOpenedFileAsync(realRoot, file, handle);
    if (!opened.ok) return opened;
    if (maxBytes !== undefined && stats.size > maxBytes) {
      return storageFailure(
        'size_limit_exceeded',
        `The object is ${stats.size} bytes, which exceeds the limit of ${maxBytes} bytes.`,
      );
    }
    const body = new Uint8Array(stats.size);
    const filled = await fillAsync(handle, body, 0);
    // One extra byte beyond the expected end reveals a file that grew while it was read.
    const trailing = await handle.read(new Uint8Array(1), 0, 1, stats.size);
    if (filled !== stats.size || trailing.bytesRead > 0) {
      return storageFailure('io_error', 'The object changed while it was being read.');
    }
    const used = await verifyOpenedFileAsync(realRoot, file, handle);
    if (!used.ok) return used;
    return { ok: true, data: { body, etag: buildEtag(stats.size, stats.mtimeMs) } };
  } finally {
    await handle.close();
  }
}

/*** Open a file without following a final symbolic link; null means it does not exist. */
async function openFileAsync(file: string): Promise<StorageResult<FileHandle | null>> {
  try {
    return { ok: true, data: await open(file, constants.O_RDONLY | constants.O_NOFOLLOW) };
  } catch (error) {
    if (isMissingEntry(error)) return { ok: true, data: null };
    if (isSymlinkRejection(error)) {
      return storageFailure('unsafe_path', 'The path crosses a symbolic link and is rejected.');
    }
    throw error;
  }
}

/*** Verify that the open descriptor is the confined file currently addressed by its pathname. */
async function verifyOpenedFileAsync(
  realRoot: string,
  file: string,
  handle: FileHandle,
): Promise<StorageResult> {
  const resolved = await realpath(file);
  if (!isConfinedPath(realRoot, resolved)) {
    return storageFailure('unsafe_path', 'The opened file is outside the configured root.');
  }
  const [opened, addressed] = await Promise.all([handle.stat(), stat(resolved)]);
  if (opened.dev !== addressed.dev || opened.ino !== addressed.ino) {
    return storageFailure(
      'unsafe_path',
      'The opened file changed while its path was being checked.',
    );
  }
  return { ok: true };
}

/*** Report whether a pathname open was rejected because the final component is a symbolic link. */
function isSymlinkRejection(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ELOOP';
}

/*** Report whether a resolved filesystem path is the root itself or one of its descendants. */
function isConfinedPath(realRoot: string, resolved: string): boolean {
  const remainder = relative(realRoot, resolved);
  return remainder === '' || (!remainder.startsWith('..') && !isAbsolute(remainder));
}

/*** Read from the handle until the buffer is full or the file ends; returns the bytes read. */
async function fillAsync(handle: FileHandle, buffer: Uint8Array, offset: number): Promise<number> {
  if (offset >= buffer.length) return offset;
  const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
  return bytesRead === 0 ? offset : await fillAsync(handle, buffer, offset + bytesRead);
}

/*** Build the canonical failure for an absent object. */
function notFound(): FsStorageFailure {
  return storageFailure('not_found', 'No object exists at this path.');
}
