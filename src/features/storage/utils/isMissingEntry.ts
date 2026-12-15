/*** Report whether a thrown value is a filesystem "no such file or directory" error. */
export function isMissingEntry(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}
