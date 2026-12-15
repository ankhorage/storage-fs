import { join } from 'node:path';

import type {
  StorageListInput,
  StorageListResult,
  StorageResult,
} from '@ankhorage/contracts/storage';

import type { FsStorageContext } from '../../../types/fsStorage.js';
import { parseStorageLocation } from '../domain/parseStorageLocation.js';
import { parseStoragePrefix } from '../domain/parseStoragePrefix.js';
import { runGuardedAsync } from '../utils/runGuardedAsync.js';
import { storageFailure } from '../utils/storageFailure.js';

import { collectObjectPathsAsync } from './collectObjectPathsAsync.js';
import { confineObjectPathAsync } from './confineObjectPathAsync.js';
import { openRootAsync } from './openRootAsync.js';
import { readObjectMetadataAsync } from './readObjectMetadataAsync.js';

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

/***
 * List the objects of a bucket in ascending path order.
 *
 * Pagination is keyset based: the opaque cursor encodes the last returned path, so concurrent
 * uploads and removals never cause an object to be skipped or repeated within a stable range.
 */
export async function listObjectsAsync(
  context: FsStorageContext,
  input: StorageListInput,
): Promise<StorageResult<StorageListResult>> {
  const bucket = parseStorageLocation({ ...input, path: 'x' }, context.storageId);
  if (!bucket.ok) return bucket;
  const prefix = parseStoragePrefix(input.prefix);
  if (!prefix.ok) return prefix;
  const limit = readLimit(input.limit);
  if (!limit.ok) return limit;
  const after = readCursor(input.cursor);
  if (!after.ok) return after;
  const { storageId } = bucket.data;

  return await runGuardedAsync(async () => {
    const realRoot = await openRootAsync(context, false);
    if (realRoot === null) return { ok: true, data: { objects: [] } };
    const directory = await confineObjectPathAsync(realRoot, [input.bucket]);
    if (!directory.ok) return directory;

    const matching = (await collectObjectPathsAsync(join(directory.data)))
      .filter((path) => path.startsWith(prefix.data) && (after.data === '' || path > after.data))
      .sort(compareCodeUnits);
    const page = matching.slice(0, limit.data);
    const described = await Promise.all(
      page.map((path) => readObjectMetadataAsync(realRoot, input.bucket, path, storageId)),
    );
    const failed = described.find((entry) => !entry.ok);
    if (failed !== undefined) return failed;
    const objects = described.flatMap((entry) => (entry.ok ? [entry.data] : []));
    const last = page.at(-1);
    const hasMore = matching.length > page.length && last !== undefined;
    return {
      ok: true,
      data: hasMore ? { objects, nextCursor: encodeCursor(last) } : { objects },
    };
  });
}

/*** Order strings by UTF-16 code units so that pagination order is locale independent. */
function compareCodeUnits(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/*** Validate the requested page size. */
function readLimit(limit: number | undefined): StorageResult<number> {
  if (limit === undefined) return { ok: true, data: DEFAULT_LIMIT };
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return storageFailure('invalid_limit', `The limit must be an integer from 1 to ${MAX_LIMIT}.`);
  }
  return { ok: true, data: limit };
}

/*** Encode the last returned path as an opaque cursor. */
function encodeCursor(path: string): string {
  return Buffer.from(path, 'utf8').toString('base64url');
}

/*** Decode a cursor into the path after which listing resumes; empty means from the start. */
function readCursor(cursor: string | undefined): StorageResult<string> {
  if (cursor === undefined || cursor === '') return { ok: true, data: '' };
  const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
  return encodeCursor(decoded) === cursor
    ? { ok: true, data: decoded }
    : storageFailure('invalid_cursor', 'The cursor was not issued by this adapter.');
}
