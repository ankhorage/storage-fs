import { describe, expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { createFsStorageAdapter } from '../../../index.js';

import { bytes, errorCode, useFsFixture } from './fsStorage.testSupport.js';

const fixture = useFsFixture();

describe('upload', () => {
  test('stores the bytes and returns a stable asset reference with a public URL', async () => {
    const result = await fixture.storage.upload({
      bucket: 'media',
      path: 'photos/a b.png',
      body: bytes('png'),
      contentType: 'image/png',
    });

    expect(result).toEqual({
      ok: true,
      data: {
        asset: {
          bucket: 'media',
          path: 'photos/a b.png',
          publicUrl: 'https://cdn.example.com/files/media/photos/a%20b.png',
        },
      },
    });
    expect(await readFile(join(fixture.rootDir, 'media', 'photos', 'a b.png'), 'utf8')).toBe('png');
  });

  test('omits the public URL when no public base URL is configured', async () => {
    const plain = createFsStorageAdapter({ rootDir: fixture.rootDir });
    const result = await plain.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
    expect(result).toEqual({ ok: true, data: { asset: { bucket: 'media', path: 'a.txt' } } });
  });

  test('keeps an existing object when upsert is not requested', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('first') });
    const second = await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('second'),
    });

    expect(errorCode(second)).toBe('already_exists');
    expect(await readFile(join(fixture.rootDir, 'media', 'a.txt'), 'utf8')).toBe('first');
  });

  test('replaces an existing object when upsert is requested', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('first') });
    const second = await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('second'),
      upsert: true,
    });

    expect(second.ok).toBe(true);
    expect(await readFile(join(fixture.rootDir, 'media', 'a.txt'), 'utf8')).toBe('second');
  });
});

describe('upload conflicts', () => {
  test('lets exactly one of several concurrent uploads without upsert win', async () => {
    const results = await Promise.all(
      ['one', 'two', 'three', 'four'].map((body) =>
        fixture.storage.upload({ bucket: 'media', path: 'race.txt', body: bytes(body) }),
      ),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => errorCode(result) === 'already_exists')).toHaveLength(3);
  });

  test('leaves no staged files behind', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('b') });
    expect(await readdir(join(fixture.rootDir, '.tmp'))).toEqual([]);
  });

  test('rejects a path that conflicts with an existing directory', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'dir/file.txt', body: bytes('a') });
    const result = await fixture.storage.upload({ bucket: 'media', path: 'dir', body: bytes('b') });
    expect(errorCode(result)).toBe('path_conflict');
  });

  test('rejects a path below an existing object', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
    const result = await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt/b',
      body: bytes('b'),
    });
    expect(errorCode(result)).toBe('path_conflict');
  });

  test('rejects a body that is not a Uint8Array', async () => {
    const result = await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: 'text' as unknown as Uint8Array,
    });
    expect(errorCode(result)).toBe('invalid_body');
  });
});

describe('storage identity', () => {
  test('returns the configured storage id on every reference', async () => {
    const scoped = createFsStorageAdapter({ rootDir: fixture.rootDir, storageId: 'local' });
    const uploaded = await scoped.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
    const listed = await scoped.list({ bucket: 'media' });

    expect(uploaded.ok && uploaded.data.asset.storageId).toBe('local');
    expect(listed.ok && listed.data.objects[0]?.storageId).toBe('local');
  });

  test('rejects a request for a different storage id', async () => {
    const scoped = createFsStorageAdapter({ rootDir: fixture.rootDir, storageId: 'local' });
    const result = await scoped.upload({
      storageId: 'remote',
      bucket: 'media',
      path: 'a.txt',
      body: bytes('a'),
    });
    expect(errorCode(result)).toBe('storage_id_mismatch');
  });
});
