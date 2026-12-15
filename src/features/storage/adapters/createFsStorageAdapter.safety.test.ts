import { describe, expect, test } from 'bun:test';
import { mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { createFsStorageAdapter } from '../../../index.js';

import { bytes, errorCode, useFsFixture } from './fsStorage.testSupport.js';

const fixture = useFsFixture();

describe('path safety', () => {
  test.each(['../escape.txt', '/etc/passwd', 'a/../../escape.txt', 'a\\..\\escape.txt'])(
    'rejects %j on every operation and writes nothing outside the root',
    async (path) => {
      const results = await Promise.all([
        fixture.storage.upload({ bucket: 'media', path, body: bytes('x') }),
        fixture.storage.remove({ bucket: 'media', path }),
        fixture.storage.publicUrl({ bucket: 'media', path }),
        fixture.storage.resolve({ bucket: 'media', path }),
      ]);

      expect(results.map(errorCode)).toEqual(Array.from({ length: 4 }, () => 'invalid_path'));
      expect(await readdir(fixture.sandbox)).toEqual([]);
    },
  );

  test('rejects traversal through the bucket name', async () => {
    const result = await fixture.storage.list({ bucket: '..' });
    expect(errorCode(result)).toBe('invalid_bucket');
  });

  test('refuses to write through a symlinked directory', async () => {
    const outside = join(fixture.sandbox, 'outside');
    await mkdir(outside);
    await mkdir(join(fixture.rootDir, 'media'), { recursive: true });
    await symlink(outside, join(fixture.rootDir, 'media', 'link'));

    const result = await fixture.storage.upload({
      bucket: 'media',
      path: 'link/x.txt',
      body: bytes('x'),
    });

    expect(errorCode(result)).toBe('unsafe_path');
    expect(await readdir(outside)).toEqual([]);
  });
});

describe('symlink safety', () => {
  test('never exposes or removes a symlinked file', async () => {
    const secret = join(fixture.sandbox, 'secret.txt');
    await writeFile(secret, 'secret');
    await mkdir(join(fixture.rootDir, 'media'), { recursive: true });
    await symlink(secret, join(fixture.rootDir, 'media', 'leak.txt'));

    const listed = await fixture.storage.list({ bucket: 'media' });
    const resolved = await fixture.storage.resolve({ bucket: 'media', path: 'leak.txt' });
    const removed = await fixture.storage.remove({ bucket: 'media', path: 'leak.txt' });

    expect(listed).toEqual({ ok: true, data: { objects: [] } });
    expect(errorCode(resolved)).toBe('unsafe_path');
    expect(errorCode(removed)).toBe('unsafe_path');
    expect(await readFile(secret, 'utf8')).toBe('secret');
  });

  test('refuses a symlinked bucket directory', async () => {
    const outside = join(fixture.sandbox, 'outside');
    await mkdir(outside);
    await writeFile(join(outside, 'a.txt'), 'a');
    await mkdir(fixture.rootDir, { recursive: true });
    await symlink(outside, join(fixture.rootDir, 'media'));

    expect(errorCode(await fixture.storage.list({ bucket: 'media' }))).toBe('unsafe_path');
  });
});

describe('configuration', () => {
  test.each([
    { rootDir: '' },
    { rootDir: '/tmp/x', publicBaseUrl: 'not a url' },
    { rootDir: '/tmp/x', publicBaseUrl: 'ftp://example.com' },
  ])('rejects the invalid configuration %j on every operation', async (config) => {
    const invalid = createFsStorageAdapter(config);
    const results = await Promise.all([
      invalid.upload({ bucket: 'media', path: 'a', body: bytes('a') }),
      invalid.remove({ bucket: 'media', path: 'a' }),
      invalid.publicUrl({ bucket: 'media', path: 'a' }),
      invalid.list({ bucket: 'media' }),
      invalid.resolve({ bucket: 'media', path: 'a' }),
    ]);
    expect(results.map(errorCode)).toEqual(Array.from({ length: 5 }, () => 'invalid_config'));
  });
});
