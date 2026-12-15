import { readFile } from 'node:fs/promises';

import { isMissingEntry } from '../utils/isMissingEntry.js';
import { sidecarPath } from '../utils/sidecarPath.js';

/*** Read the persisted content type of an object, if any. */
export async function readSidecarContentTypeAsync(
  realRoot: string,
  bucket: string,
  segments: readonly string[],
): Promise<string | undefined> {
  try {
    const raw = await readFile(sidecarPath(realRoot, bucket, segments), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || !('contentType' in parsed)) {
      return undefined;
    }
    return typeof parsed.contentType === 'string' ? parsed.contentType : undefined;
  } catch (error) {
    if (isMissingEntry(error) || error instanceof SyntaxError) return undefined;
    throw error;
  }
}
