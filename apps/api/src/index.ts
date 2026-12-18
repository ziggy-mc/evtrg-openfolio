import { loadConfig } from './config.js';
import { connectStore } from './store.js';
import { createApp } from './app.js';
const config = loadConfig();
const connection = config.mongoUri ? await connectStore(config) : undefined;
const server = createApp(config, connection?.store).listen(config.port, config.host, () =>
  console.log(
    `Openfolio listening on ${config.host}:${config.port}; cloud ${connection ? 'enabled' : 'disabled'}`,
  ),
);
let cleaning = false;
const clean = async () => {
  if (cleaning || !connection) return;
  cleaning = true;
  try {
    await connection.store.cleanup();
  } catch (e) {
    console.error('Cleanup failed:', e instanceof Error ? e.name : 'unknown');
  } finally {
    cleaning = false;
  }
};
const timer = config.cleanupInApi
  ? setInterval(() => void clean(), config.cleanupInterval)
  : undefined;
if (timer) {
  timer.unref();
  void clean();
}
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    if (timer) clearInterval(timer);
    server.close(() => void connection?.client.close().then(() => process.exit(0)));
  });
