import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { byteLimit } from './byte-limit.js';
import { assertSafeKey, assertSafePrefix, type ListOptions, type ObjectStorage, type PutOptions, type StoredObjectInfo } from './object-storage.js';

export class LocalObjectStorage implements ObjectStorage {
  readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  /** Absolute path for a key, guaranteed to stay inside rootDir. */
  resolvePath(key: string): string {
    assertSafeKey(key);
    const full = path.resolve(this.rootDir, ...key.split('/'));
    if (!full.startsWith(this.rootDir + path.sep)) throw new Error('key escapes storage root');
    return full;
  }

  async put(key: string, body: Buffer | Readable, options: PutOptions = {}): Promise<void> {
    const target = this.resolvePath(key);
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${randomUUID()}.part`;
    const { maxBytes } = options;
    try {
      const source = Buffer.isBuffer(body) ? Readable.from([body]) : body;
      if (maxBytes === undefined) await pipeline(source, createWriteStream(temp));
      else await pipeline(source, byteLimit(maxBytes), createWriteStream(temp));
      await rename(temp, target);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.resolvePath(key));
  }

  async stat(key: string): Promise<{ size: number } | null> {
    try {
      const info = await stat(this.resolvePath(key));
      return info.isFile() ? { size: info.size } : null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async list(prefix: string, { limit, startAfter }: ListOptions): Promise<StoredObjectInfo[]> {
    assertSafePrefix(prefix);
    const rootKey = prefix.slice(0, -1);
    let entries;
    try {
      entries = await readdir(this.resolvePath(rootKey), { recursive: true, withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ENOTDIR') return [];
      throw error;
    }
    const keys = entries
      .filter((entry) => entry.isFile())
      .map((entry) => `${rootKey}/${path.relative(this.resolvePath(rootKey), path.join(entry.parentPath, entry.name)).split(path.sep).join('/')}`)
      .filter((key) => startAfter === undefined || key > startAfter)
      .sort()
      .slice(0, Math.max(1, limit));
    const found: StoredObjectInfo[] = [];
    for (const key of keys) {
      try {
        const info = await stat(this.resolvePath(key));
        found.push({ key, size: info.size, lastModified: info.mtime });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; // deleted between readdir and stat
      }
    }
    return found;
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolvePath(key), { force: true });
  }

  async ping(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true });
  }
}
