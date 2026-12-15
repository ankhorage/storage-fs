import type { StorageResult } from '@ankhorage/contracts/storage';

/** Configuration of the filesystem-backed storage adapter. */
export interface FsStorageAdapterConfig {
  /** Directory below which every bucket is stored; created on the first upload. */
  readonly rootDir: string;
  /** Absolute http(s) URL under which an external file host serves `rootDir`. */
  readonly publicBaseUrl?: string;
  /** Identity of this storage; requests that name a different `storageId` are rejected. */
  readonly storageId?: string;
}

/** Validated runtime configuration shared by all filesystem storage operations. */
export interface FsStorageContext {
  readonly rootDir: string;
  readonly publicBaseUrl?: string;
  readonly storageId?: string;
}

/** A validated bucket and object path, split into safe path segments. */
export interface StorageLocation {
  readonly bucket: string;
  readonly path: string;
  readonly segments: readonly string[];
  readonly storageId?: string;
}

/** Raw location fields as received through the storage contract. */
export interface StorageLocationInput {
  readonly bucket: string;
  readonly path: string;
  readonly storageId?: string;
}

export type FsStorageFailure = Extract<StorageResult, { readonly ok: false }>;
