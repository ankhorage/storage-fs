import { describe, expect, test } from 'bun:test';
import { mkdir, readdir, readFile, rename, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';

import { createFsStorageAdapter } from '../../../index.js';
import { sidecarSegments } from '../utils/sidecarSegments.js';

import { bytes, errorCode, useFsFixture } from './fsStorage.testSupport.js';

const fixture = useFsFixture();

/*** Create a directory outside the root and link it into the root under the given name. */
async function linkOutsideAsync(name: string): Promise<string> {
  const outside = join(fixture.sandbox, 'outside');
  await mkdir(outside);
  await mkdir(fixture.rootDir, { recursive: true });
  await symlink(outside, join(fixture.rootDir, name));
  return outside;
}

/*** Block the metadata file of an object with a directory so that publishing it fails. */
async function blockSidecarAsync(bucket: string, path: string): Promise<void> {
  await mkdir(join(fixture.rootDir, ...sidecarSegments(bucket, path)), { recursive: true });
}

describe('staging and metadata confinement', () => {
  test.each(['.tmp', '.meta'])('refuses uploads when %s is a symlink', async (name) => {
    const outside = await linkOutsideAsync(name);

    const result = await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('a'),
      contentType: 'text/plain',
    });

    expect(errorCode(result)).toBe('unsafe_path');
    expect(await readdir(outside)).toEqual([]);
    expect(await readdir(join(fixture.rootDir, 'media')).catch(() => [])).toEqual([]);
  });

  test('refuses to list or remove through a .meta that became a symlink', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
    const relocated = join(fixture.sandbox, 'relocated-meta');
    await rename(join(fixture.rootDir, '.meta'), relocated);
    await symlink(relocated, join(fixture.rootDir, '.meta'));

    expect(errorCode(await fixture.storage.list({ bucket: 'media' }))).toBe('unsafe_path');
    expect(errorCode(await fixture.storage.remove({ bucket: 'media', path: 'a.txt' }))).toBe(
      'unsafe_path',
    );
    expect(await readFile(join(fixture.rootDir, 'media', 'a.txt'), 'utf8')).toBe('a');
  });
});

describe('metadata identity', () => {
  test('keeps `foo` and `foo.json/bar` independent', async () => {
    const first = await fixture.storage.upload({
      bucket: 'media',
      path: 'foo',
      body: bytes('1'),
      contentType: 'text/plain',
    });
    const second = await fixture.storage.upload({
      bucket: 'media',
      path: 'foo.json/bar',
      body: bytes('2'),
      contentType: 'image/png',
    });
    const listed = await fixture.storage.list({ bucket: 'media' });

    expect(first.ok && second.ok).toBe(true);
    expect(listed.ok && listed.data.objects.map((o) => [o.path, o.contentType])).toEqual([
      ['foo', 'text/plain'],
      ['foo.json/bar', 'image/png'],
    ]);
  });

  test('removing one object keeps the metadata of the other', async () => {
    await fixture.storage.upload({
      bucket: 'media',
      path: 'foo',
      body: bytes('1'),
      contentType: 'text/plain',
    });
    await fixture.storage.upload({
      bucket: 'media',
      path: 'foo.json/bar',
      body: bytes('2'),
      contentType: 'image/png',
    });
    await fixture.storage.remove({ bucket: 'media', path: 'foo' });

    const listed = await fixture.storage.list({ bucket: 'media' });
    expect(listed.ok && listed.data.objects.map((o) => [o.path, o.contentType])).toEqual([
      ['foo.json/bar', 'image/png'],
    ]);
  });
});

describe('failed uploads', () => {
  test('publish no object when the metadata cannot be published', async () => {
    await blockSidecarAsync('media', 'a.txt');

    const result = await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('a'),
      contentType: 'text/plain',
    });

    expect(result.ok).toBe(false);
    expect(await fixture.storage.resolve({ bucket: 'media', path: 'a.txt' })).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });
    expect(await readdir(join(fixture.rootDir, '.tmp'))).toEqual([]);
  });

  test('keep the previous object and metadata when an upsert cannot publish metadata', async () => {
    await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('first'),
      contentType: 'text/plain',
    });
    const sidecar = join(fixture.rootDir, ...sidecarSegments('media', 'a.txt'));
    await rm(sidecar);
    await blockSidecarAsync('media', 'a.txt');

    const result = await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('second'),
      contentType: 'image/png',
      upsert: true,
    });

    expect(result.ok).toBe(false);
    expect(await readFile(join(fixture.rootDir, 'media', 'a.txt'), 'utf8')).toBe('first');
    expect(await readdir(join(fixture.rootDir, '.tmp'))).toEqual([]);
  });
});

describe('successful upserts', () => {
  test('replace the content type together with the object on a successful upsert', async () => {
    await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('first'),
      contentType: 'text/plain',
    });
    await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('second'),
      upsert: true,
    });

    const listed = await fixture.storage.list({ bucket: 'media' });
    expect(listed.ok && listed.data.objects[0]?.contentType).toBeUndefined();
    expect(listed.ok && listed.data.objects[0]?.sizeBytes).toBe(6);
  });
});

describe('publicBaseUrl normalization', () => {
  test.each([
    'https://cdn.example.com/files?token=1',
    'https://cdn.example.com/files#top',
    'https://cdn.example.com/files?',
    'https://cdn.example.com/files/#',
  ])('rejects %j because it would corrupt object URLs', async (publicBaseUrl) => {
    const adapter = createFsStorageAdapter({ rootDir: fixture.rootDir, publicBaseUrl });
    expect(errorCode(await adapter.publicUrl({ bucket: 'media', path: 'a.txt' }))).toBe(
      'invalid_config',
    );
  });
});
