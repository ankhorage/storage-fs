import type { StorageLocation } from '../../../types/fsStorage.js';

/*** Derive the public URL of an object from the configured base URL; no signing is involved. */
export function buildPublicUrl(
  publicBaseUrl: string,
  location: Pick<StorageLocation, 'bucket' | 'segments'>,
): string {
  const encoded = [location.bucket, ...location.segments].map(encodeURIComponent);
  return `${publicBaseUrl}/${encoded.join('/')}`;
}
