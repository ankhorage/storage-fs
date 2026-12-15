# @ankhorage/storage-fs

## 0.1.0

### Minor Changes

- 9af5c63: Add `createFsStorageAdapter`, a filesystem-backed `MediaStorageAdapter` that implements `upload`, `remove`, `publicUrl`, `list`, and `resolve` from `@ankhorage/contracts/storage`. Objects are stored atomically below a configured root directory with confined path resolution, `upsert` semantics, and cursor pagination. Signed access is rejected with `unsupported_access`.
