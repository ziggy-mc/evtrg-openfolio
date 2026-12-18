import { loadConfig } from '../apps/api/src/config.js';
import { connectStore } from '../apps/api/src/store.js';
async function main() {
  const config = loadConfig();
  if (!config.mongoUri) throw new Error('Configure MONGODB_URI first');
  const { store, client } = await connectStore(config);
  try {
    const command = process.argv[2] || 'status';
    if (command === 'cleanup') {
      console.log({ expiredWorkspaces: await store.cleanup() });
    } else if (command === 'status') {
      console.log({
        accounts: await store.accounts.countDocuments(),
        activeWorkspaces: await store.accounts.countDocuments({ active: true }),
        sessions: await store.sessions.countDocuments({ expiresAt: { $gt: new Date() } }),
      });
    } else throw new Error('Use npm run admin -- status | cleanup');
  } finally {
    await client.close();
  }
}
void main().catch(() => {
  console.error(
    'Maintenance command failed. Check configuration variable names, MONGODB_URI, MONGODB_DATABASE, and ASSET_DIRECTORY; run npm run doctor for details.',
  );
  process.exitCode = 1;
});
