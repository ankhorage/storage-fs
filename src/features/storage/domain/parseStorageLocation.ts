import type { StorageResult } from '@ankhorage/contracts/storage';

import type { StorageLocation, StorageLocationInput } from '../../../types/fsStorage.js';
import { storageFailure } from '../utils/storageFailure.js';

const BUCKET_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MAX_PATH_LENGTH = 1024;
const MAX_SEGMENT_LENGTH = 255;

/*** Validate a bucket and object path so that it can only address a confined, portable file. */
export function parseStorageLocation(
  input: StorageLocationInput,
  configuredStorageId: string | undefined,
): StorageResult<StorageLocation> {
  if (
    configuredStorageId !== undefined &&
    input.storageId !== undefined &&
    input.storageId !== configuredStorageId
  ) {
    return storageFailure(
      'storage_id_mismatch',
      `This adapter serves storage "${configuredStorageId}", not "${input.storageId}".`,
    );
  }
  if (typeof input.bucket !== 'string' || !BUCKET_PATTERN.test(input.bucket)) {
    return storageFailure(
      'invalid_bucket',
      'A bucket must start with a letter or digit and contain only letters, digits, ".", "_" or "-".',
    );
  }
  const segments = splitPath(input.path);
  if (segments === null) {
    return storageFailure(
      'invalid_path',
      'An object path must consist of non-empty, relative segments without ".", "..", ":", "\\" or control characters.',
    );
  }
  const storageId = configuredStorageId ?? input.storageId;
  return {
    ok: true,
    data: {
      ...(storageId === undefined ? {} : { storageId }),
      bucket: input.bucket,
      path: input.path,
      segments,
    },
  };
}

/*** Split an object path into safe segments, or return null when any segment is unsafe. */
function splitPath(path: unknown): null | readonly string[] {
  if (typeof path !== 'string' || path.length === 0 || path.length > MAX_PATH_LENGTH) return null;
  const segments = path.split('/');
  return segments.every(isSafeSegment) ? segments : null;
}

/*** Check one path segment against traversal, reserved characters, and length limits. */
function isSafeSegment(segment: string): boolean {
  return (
    segment.length > 0 &&
    segment.length <= MAX_SEGMENT_LENGTH &&
    segment !== '.' &&
    segment !== '..' &&
    !Array.from(segment).some(isReservedCharacter)
  );
}

/*** Report characters that are path separators, drive markers, or control codes. */
function isReservedCharacter(character: string): boolean {
  const code = character.charCodeAt(0);
  return character === '\\' || character === ':' || code < 0x20 || code === 0x7f;
}
