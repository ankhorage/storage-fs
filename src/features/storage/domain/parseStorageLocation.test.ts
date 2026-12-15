import { describe, expect, test } from 'bun:test';

import { parseStorageLocation } from './parseStorageLocation.js';

describe('parseStorageLocation', () => {
  test('splits a valid path into segments and keeps the configured storage id', () => {
    const result = parseStorageLocation({ bucket: 'media', path: 'a/b/c.png' }, 'local');
    expect(result).toEqual({
      ok: true,
      data: {
        storageId: 'local',
        bucket: 'media',
        path: 'a/b/c.png',
        segments: ['a', 'b', 'c.png'],
      },
    });
  });

  test.each([
    '',
    '/abs',
    'a//b',
    'a/',
    '../x',
    'a/../b',
    './a',
    'a/./b',
    'a\\b',
    'C:/x',
    'a\u0000b',
  ])('rejects the unsafe path %j', (path) => {
    const result = parseStorageLocation({ bucket: 'media', path }, undefined);
    expect(result.ok).toBe(false);
    expect(result.ok ? undefined : result.error.code).toBe('invalid_path');
  });

  test.each(['', '..', '.hidden', 'a/b', 'a\\b', '-x'])(
    'rejects the unsafe bucket %j',
    (bucket) => {
      const result = parseStorageLocation({ bucket, path: 'x' }, undefined);
      expect(result.ok ? undefined : result.error.code).toBe('invalid_bucket');
    },
  );

  test('rejects a storage id that differs from the configured one', () => {
    const result = parseStorageLocation(
      { storageId: 'other', bucket: 'media', path: 'x' },
      'local',
    );
    expect(result.ok ? undefined : result.error.code).toBe('storage_id_mismatch');
  });
});
