/*** Build the weak validator of an object; it changes whenever its size or modification time does. */
export function buildEtag(sizeBytes: number, mtimeMs: number): string {
  return `W/"${sizeBytes}-${Math.trunc(mtimeMs)}"`;
}
