import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import { randomBytes, createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { Store } from '../../apps/api/src/store';
import { loadConfig } from '../../apps/api/src/config';
import { createApp } from '../../apps/api/src/app';
export async function cloudFixture(port = 3401) {
  const directory = await mkdtemp(path.resolve('work/browser-cloud-'));
  const mongo = await MongoMemoryServer.create({
    binary: { version: '7.0.14', downloadDir: path.resolve('work/mongodb') },
  });
  const client = await new MongoClient(mongo.getUri()).connect();
  const origin = `http://127.0.0.1:${port}`;
  const config = loadConfig({
    APP_URL: origin,
    ASSET_DIRECTORY: directory,
    DISCORD_CLIENT_ID: 'test-client',
    DISCORD_CLIENT_SECRET: 'test-secret',
    CLOUD_ASSET_BYTES: '10485760',
  });
  const store = new Store(client.db('browser-fixture'), config);
  await store.init();
  const server = createApp(config, store).listen(port, '0.0.0.0');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  return {
    origin,
    store,
    async session(user = 'fixture-user') {
      let account = await store.account(user, 'Browser Test');
      account = await store.mutate(account._id, (a) => {
        a.consent = true;
      });
      const raw = randomBytes(32).toString('hex');
      await store.sessions.insertOne({
        _id: createHash('sha256').update(raw).digest('hex'),
        userId: account._id,
        csrf: randomBytes(32).toString('hex'),
        expiresAt: new Date(Date.now() + 86400000),
      });
      return {
        name: 'openfolio_session',
        value: raw,
        url: origin,
        httpOnly: true,
        sameSite: 'Lax' as const,
      };
    },
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await client.close();
      await mongo.stop();
      await rm(directory, { recursive: true, force: true });
    },
  };
}
