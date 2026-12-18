import { loadConfig } from './config.js';
import { connectStore } from './store.js';
async function main() {
  const config = loadConfig();
  if (!config.mongoUri) throw new Error('MONGODB_URI is required for the cleanup worker');
  const { store, client } = await connectStore(config);
  let stopped = false;
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => {
      stopped = true;
    });
  while (!stopped) {
    try {
      const count = await store.cleanup();
      if (count) console.log(`Expired ${count} cloud workspaces`);
    } catch (e) {
      console.error('Cleanup failed:', e instanceof Error ? e.name : 'unknown');
    }
    for (let elapsed = 0; elapsed < config.cleanupInterval && !stopped; elapsed += 1000)
      await new Promise((r) => setTimeout(r, 1000));
  }
  await client.close();
}
void main().catch(() => {
  console.error(
    'Cleanup worker failed. Check configuration variable names, MONGODB_URI, MONGODB_DATABASE, and ASSET_DIRECTORY; run npm run doctor for details.',
  );
  process.exitCode = 1;
});
