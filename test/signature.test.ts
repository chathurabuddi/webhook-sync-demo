import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RunningServer } from '../server/server.ts';
import { isValidSignature, signPayload } from '../server/webhooks/signature.ts';
import { buildEvent, deliver, postRaw, resetData, SECRET, startTestServer } from './harness.ts';

const NOW = 1_800_000_000;
const body = Buffer.from('{"hello":"world"}');

describe('isValidSignature', () => {
  it('accepts a body signed with the shared secret', () => {
    expect(isValidSignature(SECRET, body, signPayload(SECRET, body, NOW), NOW)).toBe(true);
  });

  it('rejects a body signed with another secret', () => {
    expect(isValidSignature(SECRET, body, signPayload('other', body, NOW), NOW)).toBe(false);
  });

  it('rejects a body that was changed after signing', () => {
    const signature = signPayload(SECRET, body, NOW);
    expect(isValidSignature(SECRET, Buffer.from('{"hello":"w0rld"}'), signature, NOW)).toBe(false);
  });

  it('rejects a timestamp that was changed after signing', () => {
    const signature = signPayload(SECRET, body, NOW).replace(`t=${NOW}`, `t=${NOW + 1}`);
    expect(isValidSignature(SECRET, body, signature, NOW)).toBe(false);
  });

  it.each([
    ['300 seconds old', NOW - 300, true],
    ['301 seconds old', NOW - 301, false],
    ['301 seconds in the future', NOW + 301, false],
  ])('checks the age of a signature that is %s', (_label, signedAt, expected) => {
    expect(isValidSignature(SECRET, body, signPayload(SECRET, body, signedAt), NOW)).toBe(expected);
  });

  it.each([undefined, '', 'nonsense', `t=${NOW},v1=abc`, `t=soon,v1=${'a'.repeat(64)}`])(
    'rejects the malformed header %j',
    (header) => {
      expect(isValidSignature(SECRET, body, header, NOW)).toBe(false);
    },
  );
});

describe('POST /webhooks/crm', () => {
  let server: RunningServer;
  beforeAll(async () => {
    server = await startTestServer();
  });
  beforeEach(() => resetData(server));
  afterAll(() => server.close());

  async function storedEvents(): Promise<number> {
    return (await server.store.list()).events.length;
  }

  it('accepts and stores a correctly signed event', async () => {
    expect((await deliver(server, buildEvent())).status).toBe(202);
    expect(await storedEvents()).toBe(1);
  });

  it('rejects an unsigned event and stores nothing', async () => {
    expect((await postRaw(server, JSON.stringify(buildEvent()))).status).toBe(401);
    expect(await storedEvents()).toBe(0);
  });

  it('rejects a tampered event and stores nothing', async () => {
    const signature = signPayload(SECRET, Buffer.from(JSON.stringify(buildEvent())));
    const response = await postRaw(server, JSON.stringify(buildEvent({ name: 'Mallory' })), signature);
    expect(response.status).toBe(401);
    expect(await storedEvents()).toBe(0);
  });

  it('rejects a signed event with an invalid payload', async () => {
    expect((await deliver(server, { id: 'evt_1', type: 'contact.created' })).status).toBe(400);
    const notJson = 'not json';
    const response = await postRaw(server, notJson, signPayload(SECRET, Buffer.from(notJson)));
    expect(response.status).toBe(400);
    expect(await storedEvents()).toBe(0);
  });
});
