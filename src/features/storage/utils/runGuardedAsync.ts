import type { StorageResult } from '@ankhorage/contracts/storage';

import { storageFailure } from './storageFailure.js';

const PATH_CONFLICT_CODES = new Set(['EEXIST', 'EISDIR', 'ENOTDIR']);

/*** Run a storage operation and convert thrown filesystem errors into failed results. */
export async function runGuardedAsync<TData>(
  operation: () => Promise<StorageResult<TData>>,
): Promise<StorageResult<TData>> {
  try {
    return await operation();
  } catch (cause) {
    const code = readErrorCode(cause);
    if (code !== undefined && PATH_CONFLICT_CODES.has(code)) {
      return storageFailure(
        'path_conflict',
        'The path conflicts with an existing file or directory.',
        cause,
      );
    }
    return storageFailure('io_error', 'The filesystem operation failed.', cause);
  }
}

/*** Read the errno-style code of a thrown value, if it has one. */
function readErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}
