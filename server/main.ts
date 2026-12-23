import { loadConfig } from './config.ts';
import { startServer } from './server.ts';

const server = await startServer(loadConfig());
server.worker.start();
console.log(`Sync service is running at ${server.baseUrl}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void server.close());
}
