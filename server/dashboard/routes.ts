import express, { Router } from 'express';
import { z } from 'zod';
import type { DemoEventKind, DemoEventResult } from '../../shared/api.ts';
import type { EventStore } from '../queue/eventStore.ts';
import type { CrmSimulator } from '../simulators/crm.ts';
import type { SupportDeskSimulator } from '../simulators/supportDesk.ts';

const demoEventSchema = z.object({ kind: z.enum(['sample', 'duplicate', 'failing', 'forged']) });
const supportDeskSchema = z.object({ online: z.boolean() });
const eventIdSchema = z.uuid();

interface Dependencies {
  store: EventStore;
  crm: CrmSimulator;
  supportDesk: SupportDeskSimulator;
}

export function dashboardRoutes({ store, crm, supportDesk }: Dependencies): Router {
  const router = Router();
  router.use(express.json());

  router.param('id', (_req, res, next, id) => {
    if (eventIdSchema.safeParse(id).success) next();
    else res.status(404).json({ error: 'Event not found' });
  });

  router.get('/events', async (_req, res) => {
    res.json(await store.list());
  });

  router.get('/events/:id/history', async (req, res) => {
    res.json(await store.history(req.params.id));
  });

  router.post('/events/:id/replay', async (req, res) => {
    if (await store.replay(req.params.id)) res.status(202).end();
    else res.status(409).json({ error: 'Only events that ran out of attempts can be replayed' });
  });

  router.get('/support-desk', async (_req, res) => {
    res.json(await supportDesk.state());
  });

  router.put('/support-desk', (req, res) => {
    const body = supportDeskSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'Expected { online: boolean }' });
      return;
    }
    supportDesk.online = body.data.online;
    res.status(204).end();
  });

  async function sendDemoEvent(kind: DemoEventKind): Promise<number | null> {
    switch (kind) {
      case 'sample':
        return crm.sendNewContact();
      case 'failing':
        supportDesk.online = false;
        return crm.sendNewContact();
      case 'forged':
        return crm.sendForged();
      case 'duplicate': {
        const latest = await store.latestPayload();
        return latest && crm.resend(latest);
      }
    }
  }

  router.post('/demo/events', async (req, res) => {
    const body = demoEventSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'Unknown demo event' });
      return;
    }
    const webhookStatus = await sendDemoEvent(body.data.kind);
    if (webhookStatus === null) {
      res.status(409).json({ error: 'There is no event to send again yet' });
      return;
    }
    res.json({ webhookStatus } satisfies DemoEventResult);
  });

  return router;
}
