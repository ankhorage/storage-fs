import { describe, expect, test } from 'bun:test';
import { mkdir, realpath, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { errorCode, useFsFixture } from './fsStorage.testSupport.js';
import { readFileBytesAsync } from './readFileBytesAsync.js';

const fixture = useFsFixture();

describe('readFileBytesAsync', () => {
  test('rejects final and parent paths redirected outside the root while opening bytes', async () => {
    const outside = join(fixture.sandbox, 'outside');
    const root = fixture.rootDir;
    await mkdir(outside);
    await writeFile(join(outside, 'secret.txt'), 'secret');
    await mkdir(root, { recursive: true });
    await symlink(join(outside, 'secret.txt'), join(root, 'leak.txt'));
    await symlink(outside, join(root, 'media'));

    const realRoot = await realpath(root);
    const [final, parent] = await Promise.all([
      readFileBytesAsync(realRoot, join(root, 'leak.txt'), undefined),
      readFileBytesAsync(realRoot, join(root, 'media', 'secret.txt'), undefined),
    ]);

    expect(errorCode(final)).toBe('unsafe_path');
    expect(errorCode(parent)).toBe('unsafe_path');
  });
});
