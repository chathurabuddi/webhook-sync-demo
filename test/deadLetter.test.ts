import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { RunningServer } from '../server/server.ts';
import {
  buildEvent,
  deliver,
  failUntilDeadLetter,
  onlyEvent,
  replay,
  resetData,
  skipBackoff,
  startTestServer,
} from './harness.ts';

let server: RunningServer;
beforeAll(async () => {
  server = await startTestServer();
});
beforeEach(() => resetData(server));
afterAll(() => server.close());

async function deadLetterEvent() {
  server.supportDesk.online = false;
  await deliver(server, buildEvent());
  await failUntilDeadLetter(server);
  return onlyEvent(server);
}

it('stops retrying and moves the event to dead letter after the last attempt', async () => {
  expect(await deadLetterEvent()).toMatchObject({
    status: 'dead_letter',
    attempts: 4,
    lastError: 'Support desk returned 503 Service Unavailable',
  });

  await skipBackoff(server);
  expect(await server.worker.processNext()).toBe(false);
});

it('delivers a dead-letter event when it is replayed after the problem is fixed', async () => {
  const event = await deadLetterEvent();
  server.supportDesk.online = true;

  expect((await replay(server, event.id)).status).toBe(202);
  await server.worker.processNext();

  expect(await onlyEvent(server)).toMatchObject({ status: 'succeeded', attempts: 1, lastError: null });
  expect((await server.supportDesk.state()).contactCount).toBe(1);
});

it('gives a replayed event a full set of attempts if the problem is still there', async () => {
  const event = await deadLetterEvent();
  await replay(server, event.id);
  await server.worker.processNext();
  expect(await onlyEvent(server)).toMatchObject({ status: 'pending', attempts: 1 });

  await failUntilDeadLetter(server);
  expect((await onlyEvent(server)).status).toBe('dead_letter');
});

it('keeps the full history across a replay', async () => {
  const event = await deadLetterEvent();
  server.supportDesk.online = true;
  await replay(server, event.id);
  await server.worker.processNext();

  const history = await server.store.history(event.id);
  expect(history.map((entry) => entry.kind)).toEqual([
    'received',
    'attempt_failed',
    'attempt_failed',
    'attempt_failed',
    'attempt_failed',
    'dead_letter',
    'replayed',
    'succeeded',
  ]);
});

it('refuses to replay an event that is not in dead letter', async () => {
  await deliver(server, buildEvent());
  const waiting = await onlyEvent(server);
  expect((await replay(server, waiting.id)).status).toBe(409);

  await server.worker.processNext();
  expect((await replay(server, waiting.id)).status).toBe(409);
  expect((await onlyEvent(server)).status).toBe('succeeded');
});

it('accepts only one of two simultaneous replays', async () => {
  const event = await deadLetterEvent();
  const responses = await Promise.all([replay(server, event.id), replay(server, event.id)]);
  expect(responses.map((response) => response.status).sort()).toEqual([202, 409]);
});
