import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';

import { createFsStorageAdapter } from '../../../index.js';

import { errorCode, seedObjects, useFsFixture } from './fsStorage.testSupport.js';

const fixture = useFsFixture();

describe('list', () => {
  test('returns object metadata ordered by path', async () => {
    await seedObjects(fixture, ['b.txt', 'a/z.txt', 'a/b.txt']);
    const result = await fixture.storage.list({ bucket: 'media' });

    expect(result.ok && result.data.objects.map((object) => object.path)).toEqual([
      'a/b.txt',
      'a/z.txt',
      'b.txt',
    ]);
    const first = result.ok ? result.data.objects[0] : undefined;
    expect(first).toMatchObject({ bucket: 'media', contentType: 'text/plain', sizeBytes: 7 });
    expect(first?.etag).toBeString();
    expect(first?.createdAt).toBeString();
    expect(first?.updatedAt).toBeString();
  });

  test('filters by prefix', async () => {
    await seedObjects(fixture, ['a/1.txt', 'a/2.txt', 'ab.txt', 'b/1.txt']);
    const folder = await fixture.storage.list({ bucket: 'media', prefix: 'a/' });
    const partial = await fixture.storage.list({ bucket: 'media', prefix: 'a' });

    expect(folder.ok && folder.data.objects.map((object) => object.path)).toEqual([
      'a/1.txt',
      'a/2.txt',
    ]);
    expect(partial.ok && partial.data.objects).toHaveLength(3);
  });
});

describe('list pagination', () => {
  test('pages through all objects with a cursor and no duplicates', async () => {
    await seedObjects(fixture, ['1.txt', '2.txt', '3.txt', '4.txt', '5.txt']);
    const first = await fixture.storage.list({ bucket: 'media', limit: 2 });
    const second = await fixture.storage.list({
      bucket: 'media',
      limit: 2,
      cursor: first.ok ? first.data.nextCursor : undefined,
    });
    const third = await fixture.storage.list({
      bucket: 'media',
      limit: 2,
      cursor: second.ok ? second.data.nextCursor : undefined,
    });

    const paths = [first, second, third].flatMap((page) =>
      page.ok ? page.data.objects.map((object) => object.path) : [],
    );
    expect(paths).toEqual(['1.txt', '2.txt', '3.txt', '4.txt', '5.txt']);
    expect(third.ok && third.data.nextCursor).toBeUndefined();
  });

  test('does not issue a cursor when the page ends exactly at the last object', async () => {
    await seedObjects(fixture, ['1.txt', '2.txt']);
    const result = await fixture.storage.list({ bucket: 'media', limit: 2 });
    expect(result.ok && result.data.nextCursor).toBeUndefined();
  });

  test('returns an empty page for an unknown bucket or root', async () => {
    const fresh = createFsStorageAdapter({ rootDir: join(fixture.sandbox, 'missing') });
    expect(await fresh.list({ bucket: 'media' })).toEqual({ ok: true, data: { objects: [] } });
    expect(await fixture.storage.list({ bucket: 'unknown' })).toEqual({
      ok: true,
      data: { objects: [] },
    });
  });

  test.each([0, -1, 1.5, 1001, Number.NaN])('rejects the limit %p', async (limit) => {
    expect(errorCode(await fixture.storage.list({ bucket: 'media', limit }))).toBe('invalid_limit');
  });

  test('rejects a cursor it did not issue and an unsafe prefix', async () => {
    expect(errorCode(await fixture.storage.list({ bucket: 'media', cursor: '***' }))).toBe(
      'invalid_cursor',
    );
    expect(errorCode(await fixture.storage.list({ bucket: 'media', prefix: '../x' }))).toBe(
      'invalid_prefix',
    );
  });
});
