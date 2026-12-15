import { describe, expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { bytes, useFsFixture } from './fsStorage.testSupport.js';

const fixture = useFsFixture();
const location = { bucket: 'media', path: 'a.txt' } as const;

/*** Read the body and the listed content type of the object, as a consumer would see them. */
async function observeAsync(): Promise<null | { body: string; contentType: string | undefined }> {
  const listed = await fixture.storage.list({ bucket: 'media' });
  const entry = listed.ok ? listed.data.objects[0] : undefined;
  if (entry === undefined) return null;
  const body = await readFile(join(fixture.rootDir, 'media', 'a.txt'), 'utf8');
  return { body, contentType: entry.contentType };
}

/*** Assert that the observed object is exactly the body and content type of one writer. */
function expectWriterOf(
  writers: readonly { body: string; contentType: string }[],
  observed: Awaited<ReturnType<typeof observeAsync>>,
): void {
  const keys = writers.map((writer) => `${writer.body}|${writer.contentType}`);
  expect(keys).toContain(observed === null ? 'none' : `${observed.body}|${observed.contentType}`);
}

describe('parallel mutations of one object', () => {
  test('pair the body of the last winning upsert with its own content type', async () => {
    await fixture.storage.upload({ ...location, body: bytes('seed'), contentType: 'text/seed' });
    const writers = Array.from({ length: 25 }, (_, index) => ({
      body: `body-${index}`,
      contentType: `type/${index}`,
    }));

    const results = await Promise.all(
      writers.map((writer) =>
        fixture.storage.upload({
          ...location,
          body: bytes(writer.body),
          contentType: writer.contentType,
          upsert: true,
        }),
      ),
    );

    const observed = await observeAsync();
    expect(results.every((result) => result.ok)).toBe(true);
    expectWriterOf(writers, observed);
    expect(await readdir(join(fixture.rootDir, '.tmp'))).toEqual([]);
  });

  test('let exactly one parallel upload without upsert win with its own metadata', async () => {
    const writers = Array.from({ length: 10 }, (_, index) => ({
      body: `body-${index}`,
      contentType: `type/${index}`,
    }));

    const results = await Promise.all(
      writers.map((writer) =>
        fixture.storage.upload({
          ...location,
          body: bytes(writer.body),
          contentType: writer.contentType,
        }),
      ),
    );

    const observed = await observeAsync();
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expectWriterOf(writers, observed);
  });
});

describe('parallel upserts and removals of one object', () => {
  test('leave either no object and no metadata or one upsert with its own metadata', async () => {
    await fixture.storage.upload({ ...location, body: bytes('seed'), contentType: 'text/seed' });
    const writers = Array.from({ length: 10 }, (_, index) => ({
      body: `body-${index}`,
      contentType: `type/${index}`,
    }));

    await Promise.all(
      writers.flatMap((writer) => [
        fixture.storage.upload({
          ...location,
          body: bytes(writer.body),
          contentType: writer.contentType,
          upsert: true,
        }),
        fixture.storage.remove(location),
      ]),
    );

    const observed = await observeAsync();
    const metadata = await readdir(join(fixture.rootDir, '.meta')).catch(() => []);
    if (observed === null) expect(metadata).toEqual([]);
    else expectWriterOf(writers, observed);
  });
});
