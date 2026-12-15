import type { FsStorageFailure } from '../../../types/fsStorage.js';

/*** Build a failed storage result with a stable error code. */
export function storageFailure(code: string, message: string, cause?: unknown): FsStorageFailure {
  return {
    ok: false,
    error: cause === undefined ? { code, message } : { code, message, cause },
  };
}
