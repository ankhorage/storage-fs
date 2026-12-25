# @ankhorage/storage-fs

## 0.3.0

### Minor Changes

- 849402a: Require `@ankhorage/contracts` `^31.1.0`. The `MediaStorageAdapter` and `StorageReadAdapter` behavior of `createFsStorageAdapter` is unchanged.

## 0.2.0

### Minor Changes

- c1daa4b: Implement the `StorageReadAdapter` from `@ankhorage/contracts/storage-read`. The adapter returned by `createFsStorageAdapter` now provides `read`, which returns the complete bytes of a stored object directly from the filesystem with its `storageId`, `bucket`, `path`, `sizeBytes`, `contentType` and `etag`. A missing object fails with `not_found`, an object above `maxBytes` fails with `size_limit_exceeded` without returning partial bytes, and reads never write or overwrite stored assets. Require `@ankhorage/contracts` `^29.2.0`.

## 0.1.0

### Minor Changes

- 9af5c63: Add `createFsStorageAdapter`, a filesystem-backed `MediaStorageAdapter` that implements `upload`, `remove`, `publicUrl`, `list`, and `resolve` from `@ankhorage/contracts/storage`. Objects are stored atomically below a configured root directory with confined path resolution, `upsert` semantics, and cursor pagination. Signed access is rejected with `unsupported_access`.
