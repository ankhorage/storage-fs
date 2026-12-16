# Public API

## createFsStorageAdapter

Kind: `function`
Module: `src/features/storage/adapters/createFsStorageAdapter.ts`
Source: `src/features/storage/adapters/createFsStorageAdapter.ts:18:1`

Create a MediaStorageAdapter and StorageReadAdapter that store objects as files below a root directory.

### Signatures

- `(config: FsStorageAdapterConfig) => MediaStorageAdapter & StorageReadAdapter`
  - config: `FsStorageAdapterConfig`
  - returns: `MediaStorageAdapter & StorageReadAdapter`

## FsStorageAdapterConfig

Kind: `type`
Module: `src/types/fsStorage.ts`
Source: `src/types/fsStorage.ts:4:1`

### Members

| Name | Kind | Type | Required | Description |
| --- | --- | --- | --- | --- |
| publicBaseUrl | property | `string \| undefined` | no |  |
| rootDir | property | `string` | yes |  |
| storageId | property | `string \| undefined` | no |  |
