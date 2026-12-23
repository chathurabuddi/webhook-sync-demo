import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { RunningServer } from '../server/server.ts';
import { buildEvent, deliver, onlyEvent, resetData, startTestServer } from './harness.ts';

let server: RunningServer;
beforeAll(async () => {
  server = await startTestServer();
});
beforeEach(() => resetData(server));
afterAll(() => server.close());

it('acknowledges a duplicate webhook without queueing it again', async () => {
  const event = buildEvent();
  await deliver(server, event);
  await server.worker.processNext();

  const response = await deliver(server, event);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ duplicate: true });
  expect(await server.worker.processNext()).toBe(false);
  expect(await onlyEvent(server)).toMatchObject({ status: 'succeeded', attempts: 1, duplicateCount: 1 });
  expect((await server.supportDesk.state()).contactCount).toBe(1);
});

it('queues one event when the same webhook arrives many times at once', async () => {
  const event = buildEvent();
  const responses = await Promise.all(Array.from({ length: 8 }, () => deliver(server, event)));

  expect(responses.filter((response) => response.status === 202)).toHaveLength(1);
  expect(responses.filter((response) => response.status === 200)).toHaveLength(7);
  expect((await onlyEvent(server)).duplicateCount).toBe(7);
});

it('updates the existing contact when a later event changes it', async () => {
  const created = buildEvent();
  await deliver(server, created);
  await deliver(server, {
    ...buildEvent({ id: created.contact.id, company: 'Harbor Cycles', updatedAt: '2026-01-11T09:00:00.000Z' }),
    type: 'contact.updated',
  });
  await server.worker.processNext();
  await server.worker.processNext();

  const { contacts } = await server.supportDesk.state();
  expect(contacts).toHaveLength(1);
  expect(contacts[0]).toMatchObject({ externalId: created.contact.id, company: 'Harbor Cycles' });
});

it('does not overwrite a contact with an older version that arrives late', async () => {
  const newer = buildEvent({ company: 'Harbor Cycles', updatedAt: '2026-01-11T09:00:00.000Z' });
  await deliver(server, newer);
  await server.worker.processNext();
  await deliver(server, buildEvent({ id: newer.contact.id, updatedAt: '2026-01-10T09:00:00.000Z' }));
  await server.worker.processNext();

  const { contacts } = await server.supportDesk.state();
  expect(contacts).toEqual([expect.objectContaining({ company: 'Harbor Cycles' })]);
});
