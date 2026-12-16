import { type FileHandle, open } from 'node:fs/promises';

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
 * The size check, the read, and the etag all come from the same handle, so the result describes
 * one consistent state of the file. The limit is checked before any byte is read, and a file that
 * changes while it is read fails instead of yielding truncated or extended bytes.
 */
export async function readFileBytesAsync(
  file: string,
  maxBytes: number | undefined,
): Promise<StorageResult<FileBytes>> {
  const handle = await openFileAsync(file);
  if (handle === null) return notFound();
  try {
    const stats = await handle.stat();
    if (!stats.isFile()) return notFound();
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
    return { ok: true, data: { body, etag: buildEtag(stats.size, stats.mtimeMs) } };
  } finally {
    await handle.close();
  }
}

/*** Open a file for reading; null means it does not exist. */
async function openFileAsync(file: string): Promise<FileHandle | null> {
  try {
    return await open(file, 'r');
  } catch (error) {
    if (isMissingEntry(error)) return null;
    throw error;
  }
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
