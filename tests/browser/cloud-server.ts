// Isolated real API process used to verify that media survives a backend process restart.
import { createApp } from '../../apps/api/src/app';
import { loadConfig } from '../../apps/api/src/config';
import { connectStore } from '../../apps/api/src/store';
const config = loadConfig();
const { store, client } = await connectStore(config);
const server = createApp(config, store).listen(config.port, '0.0.0.0', () =>
  process.send?.('ready'),
);
process.on('SIGTERM', () => {
  server.close(() => {
    void client.close().then(() => process.exit(0));
  });
  server.closeAllConnections();
});
