import { resolve } from 'node:path';

import type { MediaStorageAdapter, StorageResult } from '@ankhorage/contracts/storage';
import type { StorageReadAdapter } from '@ankhorage/contracts/storage-read';

import type { FsStorageAdapterConfig, FsStorageContext } from '../../../types/fsStorage.js';
import { buildPublicUrl } from '../domain/buildPublicUrl.js';
import { parseStorageLocation } from '../domain/parseStorageLocation.js';
import { storageFailure } from '../utils/storageFailure.js';

import { listObjectsAsync } from './listObjectsAsync.js';
import { readObjectAsync } from './readObjectAsync.js';
import { removeObjectAsync } from './removeObjectAsync.js';
import { resolveObjectAsync } from './resolveObjectAsync.js';
import { uploadObjectAsync } from './uploadObjectAsync.js';

/*** Create a MediaStorageAdapter and StorageReadAdapter that store objects as files below a root directory. */
export function createFsStorageAdapter(
  config: FsStorageAdapterConfig,
): MediaStorageAdapter & StorageReadAdapter {
  const context = normalizeConfig(config);
  if (!context.ok) {
    const rejected = Promise.resolve(context);
    return {
      upload: () => rejected,
      remove: () => rejected,
      publicUrl: () => rejected,
      list: () => rejected,
      resolve: () => rejected,
      read: () => rejected,
    };
  }
  const settings = context.data;
  return {
    upload: (input) => uploadObjectAsync(settings, input),
    remove: (input) => removeObjectAsync(settings, input),
    publicUrl: (input) => Promise.resolve(derivePublicUrl(settings, input)),
    list: (input) => listObjectsAsync(settings, input),
    resolve: (input) => resolveObjectAsync(settings, input),
    read: (input) => readObjectAsync(settings, input),
  };
}

/*** Derive the public URL of an object without touching the filesystem. */
function derivePublicUrl(
  context: FsStorageContext,
  input: Parameters<MediaStorageAdapter['publicUrl']>[0],
): StorageResult<{ publicUrl: string }> {
  const location = parseStorageLocation(input, context.storageId);
  if (!location.ok) return location;
  if (context.publicBaseUrl === undefined) {
    return storageFailure(
      'public_url_unavailable',
      'No publicBaseUrl is configured, so no URL can be derived.',
    );
  }
  return { ok: true, data: { publicUrl: buildPublicUrl(context.publicBaseUrl, location.data) } };
}

/*** Validate the configuration once, before any filesystem operation uses it. */
function normalizeConfig(config: FsStorageAdapterConfig): StorageResult<FsStorageContext> {
  if (typeof config.rootDir !== 'string' || config.rootDir.trim() === '') {
    return storageFailure('invalid_config', 'rootDir must be a non-empty path.');
  }
  const base = config.publicBaseUrl;
  if (base !== undefined && !isHttpUrl(base)) {
    return storageFailure('invalid_config', 'publicBaseUrl must be an absolute http(s) URL.');
  }
  // Object paths are appended to the base, so a query or fragment would swallow them.
  if (base !== undefined && /[?#]/.test(base)) {
    return storageFailure('invalid_config', 'publicBaseUrl must not contain a query or fragment.');
  }
  return {
    ok: true,
    data: {
      rootDir: resolve(config.rootDir),
      ...(base === undefined ? {} : { publicBaseUrl: base.replace(/\/+$/, '') }),
      ...(config.storageId === undefined ? {} : { storageId: config.storageId }),
    },
  };
}

/*** Report whether a string is an absolute http or https URL. */
function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}
