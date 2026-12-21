import { MongoClient, type Db, type Collection } from 'mongodb';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, readdir, rm, stat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { type Project } from '../../../packages/shared/src/schema.js';
import {
  initialRetention,
  expired,
  type Retention,
} from '../../../packages/shared/src/retention.js';
import { type AppConfig } from './config.js';
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export type CloudProject = {
  document: Project;
  revision: number;
  hash: string;
  receipts?: { id: string; hash: string }[];
};
export type CloudAsset = {
  id: string;
  fileId?: string;
  name: string;
  mime: string;
  size: number;
  hash: string;
  ready: boolean;
  createdAt: number;
  projectId: string;
};
export type Account = {
  _id: string;
  name: string;
  version: number;
  avatar?: string | null;
  generation: string;
  consent: boolean;
  active: boolean;
  retention: Retention;
  projects: CloudProject[];
  assets: CloudAsset[];
};
export type Session = { _id: string; userId: string; csrf: string; expiresAt: Date };
export type PrivatePreview = { _id: string; owner: string; projectId: string; expiresAt: Date };
export class Store {
  accounts: Collection<Account>;
  sessions: Collection<Session>;
  previews: Collection<PrivatePreview>;
  constructor(
    public db: Db,
    public config: AppConfig,
  ) {
    this.accounts = db.collection<Account>('accounts');
    this.sessions = db.collection<Session>('sessions');
    this.previews = db.collection<PrivatePreview>('privatePreviews');
  }
  async init() {
    await this.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await this.previews.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await this.previews.createIndex({ owner: 1 });
    await this.accounts.createIndex({ 'retention.expiresAt': 1 });
    await mkdir(this.config.assetDir, { recursive: true, mode: 0o700 });
  }
  async account(id: string, name: string) {
    await this.accounts.updateOne(
      { _id: id },
      {
        $setOnInsert: {
          name,
          version: 0,
          generation: randomUUID(),
          consent: false,
          active: false,
          retention: initialRetention(Date.now(), this.config.normalDays),
          projects: [],
          assets: [],
        },
      },
      { upsert: true },
    );
    return (await this.accounts.findOne({ _id: id }))!;
  }
  async mutate(id: string, fn: (a: Account) => void): Promise<Account> {
    for (let i = 0; i < 30; i++) {
      const a = await this.accounts.findOne({ _id: id });
      if (!a) throw new ApiError(401, 'SESSION_EXPIRED', 'Please sign in again');
      const version = a.version;
      fn(a);
      a.version = version + 1;
      const r = await this.accounts.replaceOne({ _id: id, version }, a);
      if (r.modifiedCount) return a;
    }
    throw new ApiError(409, 'BUSY', 'Workspace is busy; retry this operation');
  }
  path(account: string, generation: string, id: string) {
    return path.join(this.config.assetDir, account, generation, id);
  }
  async assetAvailable(a: Account, asset: CloudAsset) {
    if (!asset.ready) return false;
    const info = await stat(this.path(a._id, a.generation, asset.fileId || asset.id)).catch(
      () => null,
    );
    if (!info?.isFile() || info.size !== asset.size) return false;
    const bytes = await readFile(this.path(a._id, a.generation, asset.fileId || asset.id)).catch(
      () => null,
    );
    return !!bytes && createHash('sha256').update(bytes).digest('hex') === asset.hash;
  }
  async assetManifest(a: Account) {
    return Promise.all(
      a.assets.map(async (asset) => ({
        id: asset.id,
        name: asset.name,
        mime: asset.mime,
        size: asset.size,
        hash: asset.hash,
        projectId: asset.projectId,
        ready: await this.assetAvailable(a, asset),
      })),
    );
  }
  async expire(id: string, now = Date.now()): Promise<Account | null> {
    const a = await this.accounts.findOne({ _id: id });
    if (!a || !a.active || !expired(a.retention, now)) return a;
    const changed = await this.accounts.findOneAndUpdate(
      { _id: id, version: a.version },
      {
        $set: { projects: [], assets: [], active: false, consent: false, generation: randomUUID() },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    );
    if (changed)
      await rm(path.join(this.config.assetDir, id, a.generation), { recursive: true, force: true });
    return changed || this.expire(id, now);
  }
  async requireCurrent(id: string, generation: string) {
    const a = await this.expire(id);
    if (!a) throw new ApiError(401, 'SESSION_EXPIRED', 'Please sign in again');
    if (a.generation !== generation)
      throw new ApiError(
        410,
        'WORKSPACE_EXPIRED',
        'This cloud workspace expired or changed. Local copies are safe. Review cloud storage and explicitly save again.',
      );
    return a;
  }
  async cleanup(now = Date.now()) {
    const cursor = this.accounts.find(
      { active: true, 'retention.expiresAt': { $lte: now } },
      { projection: { _id: 1 } },
    );
    let count = 0;
    for await (const a of cursor) {
      await this.expire(a._id, now);
      count++;
    }
    // A crash between reservation and rename can leave metadata without a final file.
    for await (const account of this.accounts.find({
      assets: { $elemMatch: { ready: false, createdAt: { $lte: now - 3600000 } } },
    })) {
      const removed: string[] = [];
      const current = await this.mutate(account._id, (a) => {
        removed.length = 0;
        a.assets = a.assets.filter((asset) => {
          const stale = !asset.ready && asset.createdAt <= now - 3600000;
          if (stale) removed.push(asset.fileId || asset.id);
          return !stale;
        });
      });
      for (const id of removed)
        await rm(this.path(current._id, current.generation, id), { force: true });
    }
    // A crash may leave an unreferenced temporary file or an old generation directory.
    // Compare against current records at deletion time and use a one-hour grace period.
    for (const owner of await readdir(this.config.assetDir, { withFileTypes: true })) {
      if (!owner.isDirectory() || !/^[0-9]+$/.test(owner.name)) continue;
      const ownerDir = path.join(this.config.assetDir, owner.name);
      for (const generation of await readdir(ownerDir, { withFileTypes: true })) {
        if (!generation.isDirectory()) continue;
        const directory = path.join(ownerDir, generation.name);
        for (const file of await readdir(directory, { withFileTypes: true })) {
          if (!file.isFile()) continue;
          const location = path.join(directory, file.name);
          const info = await stat(location).catch(() => null);
          if (!info || info.mtimeMs > now - 3600000) continue;
          const a = await this.accounts.findOne({ _id: owner.name });
          const meta =
            a?.generation === generation.name
              ? a.assets.find((x) => (x.fileId || x.id) === file.name)
              : undefined;
          if (!meta || !meta.ready || !a?.active || expired(a.retention, now)) {
            await rm(location, { force: true });
            if (meta && !meta.ready)
              await this.mutate(owner.name, (current) => {
                current.assets = current.assets.filter(
                  (x) => (x.fileId || x.id) !== file.name || x.ready,
                );
              });
          }
        }
      }
    }
    return count;
  }
}
export async function connectStore(config: AppConfig) {
  const client = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  try {
    await client.connect();
    const store = new Store(client.db(config.mongoDb), config);
    await store.init();
    return { store, client };
  } catch (error) {
    await client.close();
    throw error;
  }
}
