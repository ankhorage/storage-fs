# Public API

## createFsStorageAdapter

Kind: `function`
Module: `src/features/storage/adapters/createFsStorageAdapter.ts`
Source: `src/features/storage/adapters/createFsStorageAdapter.ts:16:1`

Create a MediaStorageAdapter that stores objects as files below a root directory.

### Signatures

- `(config: FsStorageAdapterConfig) => MediaStorageAdapter`
  - config: `FsStorageAdapterConfig`
  - returns: `MediaStorageAdapter`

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
