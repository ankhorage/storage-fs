import { rm } from 'node:fs/promises';

/*** Remove a confined metadata file; a missing file is not an error. */
export async function removeSidecarAsync(sidecar: string): Promise<void> {
  await rm(sidecar, { force: true });
}
