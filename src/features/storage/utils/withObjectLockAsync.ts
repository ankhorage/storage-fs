// Pending mutations per object, keyed by the confined object path. Entries exist only while
// a mutation is queued or running, so the map stays empty when the adapter is idle.
const queues = new Map<string, Promise<unknown>>();

/***
 * Run one mutation of an object after all earlier mutations of the same object have settled.
 *
 * Body and metadata of an object are written by several steps. Serializing upload and remove per
 * object keeps those steps of different calls from interleaving, so a rollback can never overwrite
 * the result of another mutation. The lock is process-local, which is the supported concurrency
 * boundary; reads stay lock-free.
 */
export async function withObjectLockAsync<TResult>(
  key: string,
  mutation: () => Promise<TResult>,
): Promise<TResult> {
  const earlier = queues.get(key) ?? Promise.resolve();
  const run = earlier.then(mutation);
  const settled = run.then(
    () => undefined,
    () => undefined,
  );
  queues.set(key, settled);
  try {
    return await run;
  } finally {
    if (queues.get(key) === settled) queues.delete(key);
  }
}
