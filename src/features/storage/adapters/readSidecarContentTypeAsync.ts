import { readFile } from 'node:fs/promises';

import { isMissingEntry } from '../utils/isMissingEntry.js';

/*** Read the persisted content type from a confined metadata file, if any. */
export async function readSidecarContentTypeAsync(sidecar: string): Promise<string | undefined> {
  try {
    const raw = await readFile(sidecar, 'utf8');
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
