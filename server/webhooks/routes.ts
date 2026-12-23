import express, { Router } from 'express';
import type { EventStore } from '../queue/eventStore.ts';
import { contactEventSchema } from './contactEvent.ts';
import { isValidSignature, SIGNATURE_HEADER } from './signature.ts';

function parseJson(rawBody: Buffer): unknown {
  try {
    return JSON.parse(rawBody.toString('utf8'));
  } catch {
    return undefined;
  }
}

export function webhookRoutes(store: EventStore, secret: string): Router {
  const router = Router();

  // The signature covers the exact bytes sent, so this route must not use a JSON body parser.
  router.post('/crm', express.raw({ type: () => true }), async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

    if (!isValidSignature(secret, rawBody, req.get(SIGNATURE_HEADER))) {
      res.status(401).json({ error: 'Invalid signature' });
      return;
    }

    const event = contactEventSchema.safeParse(parseJson(rawBody));
    if (!event.success) {
      res.status(400).json({ error: 'Invalid event payload' });
      return;
    }

    const { duplicate } = await store.recordWebhook(event.data);
    res.status(duplicate ? 200 : 202).json({ duplicate });
  });

  return router;
}
