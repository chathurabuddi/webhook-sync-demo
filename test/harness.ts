import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { inject } from 'vitest';
import type { SyncEvent } from '../shared/api.ts';
import { startServer, type RunningServer } from '../server/server.ts';
import type { ContactEvent } from '../server/webhooks/contactEvent.ts';
import { SIGNATURE_HEADER, signPayload } from '../server/webhooks/signature.ts';

export const SECRET = 'test-secret';
export const RETRY_POLICY = { maxAttempts: 4, baseDelayMs: 2_000, maxDelayMs: 60_000 };

async function createDatabase(): Promise<string> {
  const url = new URL(inject('databaseUrl'));
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ connectionString: url.href });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  url.pathname = `/${name}`;
  return url.href;
}

// The worker loop is not started, so each test decides when an attempt happens.
export async function startTestServer(): Promise<RunningServer> {
  return startServer({
    port: 0,
    databaseUrl: await createDatabase(),
    webhookSecret: SECRET,
    retryPolicy: RETRY_POLICY,
  });
}

export async function resetData(server: RunningServer): Promise<void> {
  await server.pool.query('TRUNCATE webhook_events, event_history, support_desk_contacts');
  server.supportDesk.online = true;
}

export function buildEvent(contact: Partial<ContactEvent['contact']> = {}): ContactEvent {
  return {
    id: `evt_${randomUUID()}`,
    type: 'contact.created',
    contact: {
      id: `crm_${randomUUID()}`,
      name: 'Elena Rossi',
      email: 'elena.rossi@example.com',
      company: 'Juniper Dental',
      updatedAt: '2026-01-10T09:00:00.000Z',
      ...contact,
    },
  };
}

export function postRaw(server: RunningServer, body: string, signature?: string): Promise<Response> {
  return fetch(`${server.baseUrl}/webhooks/crm`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(signature && { [SIGNATURE_HEADER]: signature }),
    },
    body,
  });
}

export function deliver(server: RunningServer, event: unknown): Promise<Response> {
  const body = JSON.stringify(event);
  return postRaw(server, body, signPayload(SECRET, Buffer.from(body)));
}

export async function onlyEvent(server: RunningServer): Promise<SyncEvent> {
  const { events } = await server.store.list();
  if (events.length !== 1) throw new Error(`Expected exactly one event, found ${events.length}`);
  return events[0]!;
}

export async function skipBackoff(server: RunningServer): Promise<void> {
  await server.pool.query(`UPDATE webhook_events SET next_attempt_at = now() WHERE status = 'pending'`);
}

export async function failUntilDeadLetter(server: RunningServer): Promise<void> {
  for (let attempt = 1; attempt <= RETRY_POLICY.maxAttempts; attempt += 1) {
    await skipBackoff(server);
    await server.worker.processNext();
  }
}

export function replay(server: RunningServer, id: string): Promise<Response> {
  return fetch(`${server.baseUrl}/api/events/${id}/replay`, { method: 'POST' });
}
