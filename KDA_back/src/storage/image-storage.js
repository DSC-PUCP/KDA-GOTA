import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
    UPLOAD_STORAGE_ADAPTER_MODULE,
    UPLOAD_STORAGE_DIR,
    UPLOAD_STORAGE_PROVIDER,
    UPLOAD_STORAGE_PUBLIC_URL,
} from '../config/env.js';

export const isLocalImageStorage = UPLOAD_STORAGE_PROVIDER === 'local';
export const localImageStorageDirectory = path.resolve(process.cwd(), UPLOAD_STORAGE_DIR);

let externalAdapter;
if (!isLocalImageStorage) {
    if (!UPLOAD_STORAGE_ADAPTER_MODULE) {
        throw new Error('STORAGE_ADAPTER_MODULE is required when STORAGE_PROVIDER is not local');
    }

    const adapterPath = path.resolve(UPLOAD_STORAGE_ADAPTER_MODULE);
    const imported = await import(pathToFileURL(adapterPath).href);
    externalAdapter = imported.default || imported;
    if (typeof externalAdapter.putObject !== 'function' || typeof externalAdapter.deleteObject !== 'function') {
        throw new Error('Storage adapter must implement putObject(key, buffer, contentType) and deleteObject(key)');
    }
}

export const storeImage = async ({ key, buffer, contentType }) => {
    if (isLocalImageStorage) {
        await mkdir(localImageStorageDirectory, { recursive: true });
        await writeFile(path.join(localImageStorageDirectory, key), buffer, { flag: 'wx' });
        const baseUrl = UPLOAD_STORAGE_PUBLIC_URL.replace(/\/+$/, '');
        return { url: `${baseUrl}/${encodeURIComponent(key)}` };
    }

    const result = await externalAdapter.putObject(key, buffer, contentType);
    if (!result || typeof result.url !== 'string' || !result.url) {
        throw new Error('Storage adapter putObject must return an object with a public url');
    }
    return { url: result.url };
};

export const deleteImage = async (key) => {
    if (!key) return;
    if (!isLocalImageStorage) {
        await externalAdapter.deleteObject(key);
        return;
    }

    try {
        await unlink(path.join(localImageStorageDirectory, key));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
};
