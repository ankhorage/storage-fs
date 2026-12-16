---
'@ankhorage/storage-fs': minor
---

Implement the `StorageReadAdapter` from `@ankhorage/contracts/storage-read`. The adapter returned by `createFsStorageAdapter` now provides `read`, which returns the complete bytes of a stored object directly from the filesystem with its `storageId`, `bucket`, `path`, `sizeBytes`, `contentType` and `etag`. A missing object fails with `not_found`, an object above `maxBytes` fails with `size_limit_exceeded` without returning partial bytes, and reads never write or overwrite stored assets. Require `@ankhorage/contracts` `^29.2.0`.
