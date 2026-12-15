import { describe, expect, test } from 'bun:test';

import { withObjectLockAsync } from './withObjectLockAsync.js';

/*** Yield to the event loop so that queued work gets a chance to interleave. */
const tickAsync = async (): Promise<void> => {
  await new Promise((done) => setTimeout(done, 1));
};

describe('withObjectLockAsync', () => {
  test('runs mutations of one key one after another in call order', async () => {
    const events: string[] = [];
    const mutate = (name: string) =>
      withObjectLockAsync('a', async () => {
        events.push(`${name}:start`);
        await tickAsync();
        events.push(`${name}:end`);
      });

    await Promise.all([mutate('1'), mutate('2'), mutate('3')]);

    expect(events).toEqual(['1:start', '1:end', '2:start', '2:end', '3:start', '3:end']);
  });

  test('does not block other keys', async () => {
    const events: string[] = [];
    const first = withObjectLockAsync('a', async () => {
      await tickAsync();
      events.push('a');
    });
    await withObjectLockAsync('b', () => {
      events.push('b');
      return Promise.resolve();
    });
    await first;

    expect(events).toEqual(['b', 'a']);
  });

  test('keeps the queue going after a failed mutation', async () => {
    const failed = withObjectLockAsync('a', () => Promise.reject(new Error('boom')));
    const next = withObjectLockAsync('a', () => Promise.resolve('ok'));

    const [failure, value] = await Promise.allSettled([failed, next]);

    expect(failure.status).toBe('rejected');
    expect(value).toEqual({ status: 'fulfilled', value: 'ok' });
  });
});
