import { describe, expect, test } from 'bun:test';
import { mkdir, readdir, readFile, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { createFsStorageAdapter } from '../../../index.js';
import { withObjectLockAsync } from '../utils/withObjectLockAsync.js';

import { bytes, errorCode, useFsFixture } from './fsStorage.testSupport.js';

const fixture = useFsFixture();

describe('read', () => {
  test('returns the complete bytes with identity, size, content type and etag', async () => {
    await fixture.storage.upload({
      bucket: 'media',
      path: 'a/b.txt',
      body: bytes('hello'),
      contentType: 'text/plain',
    });

    const result = await fixture.storage.read({ bucket: 'media', path: 'a/b.txt' });

    if (!result.ok) throw new Error('expected a successful read');
    expect(result.data.body).toEqual(bytes('hello'));
    expect(result.data.bucket).toBe('media');
    expect(result.data.path).toBe('a/b.txt');
    expect(result.data.sizeBytes).toBe(5);
    expect(result.data.contentType).toBe('text/plain');
    expect(result.data.storageId).toBeUndefined();
    const listed = await fixture.storage.list({ bucket: 'media' });
    expect(listed.ok && listed.data.objects[0]?.etag).toBe(result.data.etag);
  });

  test('omits the content type of an object stored without one', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'raw.bin', body: bytes('x') });
    const result = await fixture.storage.read({ bucket: 'media', path: 'raw.bin' });
    expect(result.ok && 'contentType' in result.data).toBe(false);
  });

  test('returns empty and binary content unchanged', async () => {
    const binary = new Uint8Array([0, 255, 128, 10, 13]);
    await fixture.storage.upload({ bucket: 'media', path: 'empty', body: new Uint8Array() });
    await fixture.storage.upload({ bucket: 'media', path: 'bin', body: binary });

    const empty = await fixture.storage.read({ bucket: 'media', path: 'empty' });
    const bin = await fixture.storage.read({ bucket: 'media', path: 'bin' });

    expect(empty.ok && empty.data.sizeBytes).toBe(0);
    expect(bin.ok && bin.data.body).toEqual(binary);
  });

  test('reports the configured storageId and rejects a different one', async () => {
    const named = createFsStorageAdapter({ rootDir: fixture.rootDir, storageId: 'local' });
    await named.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });

    const same = await named.read({ bucket: 'media', path: 'a.txt', storageId: 'local' });
    const other = await named.read({ bucket: 'media', path: 'a.txt', storageId: 'remote' });

    expect(same.ok && same.data.storageId).toBe('local');
    expect(errorCode(other)).toBe('storage_id_mismatch');
  });
});

describe('read lookup', () => {
  test('fails with not_found for a missing object, bucket or root', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
    const fresh = createFsStorageAdapter({ rootDir: join(fixture.sandbox, 'missing') });

    expect(errorCode(await fixture.storage.read({ bucket: 'media', path: 'nope.txt' }))).toBe(
      'not_found',
    );
    expect(errorCode(await fixture.storage.read({ bucket: 'other', path: 'a.txt' }))).toBe(
      'not_found',
    );
    expect(errorCode(await fresh.read({ bucket: 'media', path: 'a.txt' }))).toBe('not_found');
  });

  test('treats a directory as not_found', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'dir/a.txt', body: bytes('a') });
    expect(errorCode(await fixture.storage.read({ bucket: 'media', path: 'dir' }))).toBe(
      'not_found',
    );
  });

  test('rejects invalid buckets and paths', async () => {
    expect(errorCode(await fixture.storage.read({ bucket: '..', path: 'a.txt' }))).toBe(
      'invalid_bucket',
    );
    expect(errorCode(await fixture.storage.read({ bucket: 'media', path: '../x' }))).toBe(
      'invalid_path',
    );
  });
});

describe('read maxBytes', () => {
  test('returns an object whose size equals or is below the limit', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('12345') });

    const exact = await fixture.storage.read({ bucket: 'media', path: 'a.txt', maxBytes: 5 });
    const roomy = await fixture.storage.read({ bucket: 'media', path: 'a.txt', maxBytes: 100 });

    expect(exact.ok && exact.data.sizeBytes).toBe(5);
    expect(roomy.ok && roomy.data.body).toEqual(bytes('12345'));
  });

  test('fails with size_limit_exceeded and returns no bytes above the limit', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('12345') });

    const result = await fixture.storage.read({ bucket: 'media', path: 'a.txt', maxBytes: 4 });

    expect(result.ok).toBe(false);
    expect(errorCode(result)).toBe('size_limit_exceeded');
    expect('data' in result).toBe(false);
  });

  test('supports a zero limit only for an empty object', async () => {
    await fixture.storage.upload({ bucket: 'media', path: 'empty', body: new Uint8Array() });
    await fixture.storage.upload({ bucket: 'media', path: 'one', body: bytes('x') });

    expect((await fixture.storage.read({ bucket: 'media', path: 'empty', maxBytes: 0 })).ok).toBe(
      true,
    );
    expect(
      errorCode(await fixture.storage.read({ bucket: 'media', path: 'one', maxBytes: 0 })),
    ).toBe('size_limit_exceeded');
  });

  test('reports not_found before applying the limit', async () => {
    expect(
      errorCode(await fixture.storage.read({ bucket: 'media', path: 'nope.txt', maxBytes: 0 })),
    ).toBe('not_found');
  });

  test.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects the invalid limit %p',
    async (maxBytes) => {
      await fixture.storage.upload({ bucket: 'media', path: 'a.txt', body: bytes('a') });
      const result = await fixture.storage.read({ bucket: 'media', path: 'a.txt', maxBytes });
      expect(errorCode(result)).toBe('invalid_max_bytes');
    },
  );
});

describe('read safety', () => {
  test('never reads through a symlinked file or directory', async () => {
    const secret = join(fixture.sandbox, 'secret.txt');
    const outside = join(fixture.sandbox, 'outside');
    await writeFile(secret, 'secret');
    await mkdir(outside);
    await writeFile(join(outside, 'x.txt'), 'x');
    await mkdir(join(fixture.rootDir, 'media'), { recursive: true });
    await symlink(secret, join(fixture.rootDir, 'media', 'leak.txt'));
    await symlink(outside, join(fixture.rootDir, 'media', 'link'));

    const file = await fixture.storage.read({ bucket: 'media', path: 'leak.txt' });
    const nested = await fixture.storage.read({ bucket: 'media', path: 'link/x.txt' });

    expect(errorCode(file)).toBe('unsafe_path');
    expect(errorCode(nested)).toBe('unsafe_path');
  });

  test('does not modify or create anything while reading', async () => {
    await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('keep'),
      contentType: 'text/plain',
    });
    const file = join(fixture.rootDir, 'media', 'a.txt');
    const before = await stat(file);
    const tree = (await readdir(fixture.rootDir, { recursive: true })).sort();

    await fixture.storage.read({ bucket: 'media', path: 'a.txt' });
    await fixture.storage.read({ bucket: 'media', path: 'a.txt', maxBytes: 1 });
    await fixture.storage.read({ bucket: 'media', path: 'missing.txt' });

    expect(await readFile(file, 'utf8')).toBe('keep');
    expect((await stat(file)).mtimeMs).toBe(before.mtimeMs);
    expect((await readdir(fixture.rootDir, { recursive: true })).sort()).toEqual(tree);
  });

  test('does not create the root when reading from a missing one', async () => {
    const root = join(fixture.sandbox, 'absent');
    await createFsStorageAdapter({ rootDir: root }).read({ bucket: 'media', path: 'a.txt' });
    expect(await readdir(fixture.sandbox)).not.toContain('absent');
  });

  test('reports an invalid configuration on read like every other operation', async () => {
    const broken = createFsStorageAdapter({ rootDir: '' });
    expect(errorCode(await broken.read({ bucket: 'media', path: 'a.txt' }))).toBe('invalid_config');
  });
});

describe('read concurrency', () => {
  test('waits for the per-object operation boundary before returning body and metadata', async () => {
    await fixture.storage.upload({
      bucket: 'media',
      path: 'a.txt',
      body: bytes('before'),
      contentType: 'text/before',
    });
    const gate = Promise.withResolvers<void>();
    const file = join(fixture.rootDir, 'media', 'a.txt');
    const held = withObjectLockAsync(file, async () => await gate.promise);
    let settled = false;
    const reading = fixture.storage.read({ bucket: 'media', path: 'a.txt' }).then((result) => {
      settled = true;
      return result;
    });

    await Promise.resolve();
    expect(settled).toBe(false);
    gate.resolve();
    await held;

    const result = await reading;
    expect(result.ok && result.data.body).toEqual(bytes('before'));
    expect(result.ok && result.data.contentType).toBe('text/before');
  });
});
