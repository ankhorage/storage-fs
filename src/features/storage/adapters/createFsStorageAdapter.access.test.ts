import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { createFsStorageAdapter } from '../../../index.js';

import { bytes, errorCode, useFsFixture } from './fsStorage.testSupport.js';

const fixture = useFsFixture();

describe('publicUrl', () => {
  test('derives an encoded URL without touching the filesystem', async () => {
    const result = await fixture.storage.publicUrl({ bucket: 'media', path: 'a/b c.png' });
    expect(result).toEqual({
      ok: true,
      data: { publicUrl: 'https://cdn.example.com/files/media/a/b%20c.png' },
    });
  });

  test('fails explicitly when no public base URL is configured', async () => {
    const plain = createFsStorageAdapter({ rootDir: fixture.rootDir });
    expect(errorCode(await plain.publicUrl({ bucket: 'media', path: 'a.txt' }))).toBe(
      'public_url_unavailable',
    );
  });
});

describe('remove', () => {
  test('deletes the object so that it is no longer listed', async () => {
    await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('a'),
      contentType: 'text/plain',
    });

    expect(await fixture.storage.remove({ bucket: 'media', path: 'a.txt' })).toEqual({ ok: true });
    expect(await fixture.storage.list({ bucket: 'media' })).toEqual({
      ok: true,
      data: { objects: [] },
    });
    expect(existsSync(join(fixture.rootDir, 'media', 'a.txt'))).toBe(false);
  });

  test('succeeds for an object or root that does not exist', async () => {
    const fresh = createFsStorageAdapter({ rootDir: join(fixture.sandbox, 'missing') });
    expect(await fresh.remove({ bucket: 'media', path: 'a.txt' })).toEqual({ ok: true });
    expect(await fixture.storage.remove({ bucket: 'media', path: 'nope.txt' })).toEqual({
      ok: true,
    });
  });

  test('allows the path to be uploaded again without upsert', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
    await fixture.storage.remove({ bucket: 'media', path: 'a.txt' });
    const again = await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('b'),
    });
    expect(again.ok).toBe(true);
  });
});

describe('resolve', () => {
  test('resolves an existing object to a public URL by default', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
    const result = await fixture.storage.resolve({ bucket: 'media', path: 'a.txt' });

    expect(result).toEqual({
      ok: true,
      data: {
        asset: {
          access: 'public',
          bucket: 'media',
          path: 'a.txt',
          url: 'https://cdn.example.com/files/media/a.txt',
        },
      },
    });
  });

  test('rejects signed access instead of faking a signed URL', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
    const result = await fixture.storage.resolve({
      bucket: 'media',
      path: 'a.txt',
      access: 'signed',
      expiresInSeconds: 60,
    });
    expect(errorCode(result)).toBe('unsupported_access');
  });

  test('reports a missing object and a missing public base URL', async () => {
    expect(errorCode(await fixture.storage.resolve({ bucket: 'media', path: 'nope.txt' }))).toBe(
      'not_found',
    );

    const plain = createFsStorageAdapter({ rootDir: fixture.rootDir });
    await plain.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
    expect(errorCode(await plain.resolve({ bucket: 'media', path: 'a.txt' }))).toBe(
      'public_url_unavailable',
    );
  });
});
