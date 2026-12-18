import { loadConfig } from './config.js';
import { connectStore } from './store.js';
import { createApp } from './app.js';
let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig();
} catch (error) {
  console.error(
    'Configuration error:',
    error instanceof Error ? error.message : 'check .env variable names',
  );
  process.exit(1);
}
const app = createApp(config);
let connection: Awaited<ReturnType<typeof connectStore>> | undefined;
let connecting = false,
  stopped = false,
  cleaning = false;
const server = app.listen(config.port, config.host, () =>
  console.log(
    `Openfolio API listening on port ${config.port}. Guest editing is available; ${config.mongoUri ? 'connecting to MongoDB…' : 'cloud disabled (MONGODB_URI is unset).'}`,
  ),
);
server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? 'PORT is already in use. Run npm run doctor or choose another PORT.'
      : 'API startup failed. Check HOST and PORT.',
  );
  process.exit(1);
});
async function connect() {
  if (!config.mongoUri || connecting || connection || stopped) return;
  connecting = true;
  try {
    connection = await connectStore(config);
    if (stopped) {
      await connection.client.close();
      return;
    }
    app.locals.setCloudStore(connection.store);
    console.log('MongoDB connected. Cloud workspace is available.');
  } catch {
    console.error(
      'Cloud storage unavailable. Check ASSET_DIRECTORY permissions as well as MongoDB. MongoDB unavailable. Check MONGODB_URI and MONGODB_DATABASE and start MongoDB. Guest mode remains available; retrying in 30 seconds.',
    );
  } finally {
    connecting = false;
  }
}
void connect();
const reconnect = setInterval(() => void connect(), 30000);
reconnect.unref();
const clean = async () => {
  if (cleaning || !connection) return;
  cleaning = true;
  try {
    await connection.store.cleanup();
  } catch {
    console.error('Cleanup failed. Check MongoDB and ASSET_DIRECTORY permissions.');
  } finally {
    cleaning = false;
  }
};
const timer = config.cleanupInApi
  ? setInterval(() => void clean(), config.cleanupInterval)
  : undefined;
timer?.unref();
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    stopped = true;
    clearInterval(reconnect);
    if (timer) clearInterval(timer);
    server.close(() => {
      void (async () => {
        await connection?.client.close();
        process.exit(0);
      })();
    });
  });
