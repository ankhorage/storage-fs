import type { StorageResult } from '@ankhorage/contracts/storage';

import { storageFailure } from '../utils/storageFailure.js';

/*** Validate a list prefix; it may end in a partial segment but never escapes its bucket. */
export function parseStoragePrefix(prefix: string | undefined): StorageResult<string> {
  if (prefix === undefined || prefix === '') return { ok: true, data: '' };
  if (typeof prefix !== 'string' || /[\\:]/.test(prefix) || hasControlCharacter(prefix)) {
    return invalidPrefix();
  }
  const segments = prefix.split('/');
  const lastIndex = segments.length - 1;
  const isValid = segments.every(
    (segment, index) =>
      segment !== '.' && segment !== '..' && (segment.length > 0 || index === lastIndex),
  );
  return isValid ? { ok: true, data: prefix } : invalidPrefix();
}

/*** Report whether a string contains ASCII control characters. */
function hasControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

/*** Build the failure for an unsafe list prefix. */
function invalidPrefix(): StorageResult<string> {
  return storageFailure(
    'invalid_prefix',
    'A prefix must be a relative path without ".", "..", ":", "\\" or control characters.',
  );
}
