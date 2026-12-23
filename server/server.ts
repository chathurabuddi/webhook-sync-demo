import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Config } from './config.ts';
import { dashboardRoutes } from './dashboard/routes.ts';
import { applySchema, createPool } from './db/database.ts';
import { EventStore } from './queue/eventStore.ts';
import { SyncWorker } from './queue/worker.ts';
import { CrmSimulator } from './simulators/crm.ts';
import { SupportDeskSimulator } from './simulators/supportDesk.ts';
import { SupportDeskClient } from './supportDesk/client.ts';
import { webhookRoutes } from './webhooks/routes.ts';

const DASHBOARD_FILES = fileURLToPath(new URL('../dist', import.meta.url));

export async function startServer(config: Config) {
  const pool = createPool(config.databaseUrl);
  await applySchema(pool);

  const server = createServer();
  server.listen(config.port);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const store = new EventStore(pool, config.retryPolicy);
  const worker = new SyncWorker(store, new SupportDeskClient(`${baseUrl}/simulators/support-desk`));
  const crm = new CrmSimulator(`${baseUrl}/webhooks/crm`, config.webhookSecret);
  const supportDesk = new SupportDeskSimulator(pool);

  const app = express();
  app.disable('x-powered-by');
  app.use('/webhooks', webhookRoutes(store, config.webhookSecret));
  app.use('/api', dashboardRoutes({ store, crm, supportDesk }));
  app.use('/simulators/support-desk', supportDesk.routes());
  app.use(express.static(DASHBOARD_FILES));
  server.on('request', app);

  async function close(): Promise<void> {
    await worker.stop();
    server.close();
    server.closeAllConnections();
    await once(server, 'close');
    await pool.end();
  }

  return { baseUrl, pool, store, worker, supportDesk, close };
}

export type RunningServer = Awaited<ReturnType<typeof startServer>>;
