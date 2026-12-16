import { afterEach, beforeEach } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { MediaStorageAdapter, StorageResult } from '@ankhorage/contracts/storage';
import type { StorageReadAdapter } from '@ankhorage/contracts/storage-read';

import { createFsStorageAdapter } from '../../../index.js';

export interface FsFixture {
  rootDir: string;
  sandbox: string;
  storage: MediaStorageAdapter & StorageReadAdapter;
}

/*** Encode text as upload bytes. */
export const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/*** Return the error code of a failed result, or undefined for a successful one. */
export function errorCode(result: StorageResult | StorageResult<unknown>): string | undefined {
  return result.ok ? undefined : result.error.code;
}

/*** Provide a fresh temporary root and adapter for every test and remove it afterwards. */
export function useFsFixture(): FsFixture {
  const fixture: FsFixture = {
    rootDir: '',
    sandbox: '',
    storage: createFsStorageAdapter({ rootDir: tmpdir() }),
  };
  beforeEach(async () => {
    fixture.sandbox = await mkdtemp(join(tmpdir(), 'storage-fs-'));
    fixture.rootDir = join(fixture.sandbox, 'root');
    fixture.storage = createFsStorageAdapter({
      publicBaseUrl: 'https://cdn.example.com/files/',
      rootDir: fixture.rootDir,
    });
  });
  afterEach(async () => {
    await rm(fixture.sandbox, { force: true, recursive: true });
  });
  return fixture;
}

/*** Upload one small text object per path into the "media" bucket. */
export async function seedObjects(fixture: FsFixture, paths: readonly string[]): Promise<void> {
  for (const path of paths) {
    await fixture.storage.upload({
      body: bytes(path),
      bucket: 'media',
      contentType: 'text/plain',
      path,
    });
  }
}
