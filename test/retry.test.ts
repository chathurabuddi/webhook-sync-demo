import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LEASE_MS } from '../server/queue/eventStore.ts';
import { retryDelayMs } from '../server/queue/retryPolicy.ts';
import type { RunningServer } from '../server/server.ts';
import {
  buildEvent,
  deliver,
  onlyEvent,
  resetData,
  RETRY_POLICY,
  skipBackoff,
  startTestServer,
} from './harness.ts';

describe('retryDelayMs', () => {
  it('doubles after each failure', () => {
    expect([1, 2, 3, 4].map((failures) => retryDelayMs(RETRY_POLICY, failures))).toEqual([
      2_000, 4_000, 8_000, 16_000,
    ]);
  });

  it('never exceeds the maximum delay', () => {
    expect(retryDelayMs(RETRY_POLICY, 20)).toBe(60_000);
  });
});

describe('worker', () => {
  let server: RunningServer;
  beforeAll(async () => {
    server = await startTestServer();
  });
  beforeEach(() => resetData(server));
  afterAll(() => server.close());

  async function secondsUntilNextAttempt(): Promise<number> {
    const result = await server.pool.query<{ seconds: number }>(
      'SELECT extract(epoch FROM next_attempt_at - now())::float AS seconds FROM webhook_events',
    );
    return result.rows[0]!.seconds;
  }

  it('waits longer after each failed attempt', async () => {
    server.supportDesk.online = false;
    await deliver(server, buildEvent());

    for (const [index, expectedDelay] of [2, 4, 8].entries()) {
      await skipBackoff(server);
      await server.worker.processNext();

      expect(await onlyEvent(server)).toMatchObject({
        status: 'pending',
        attempts: index + 1,
        lastError: 'Support desk returned 503 Service Unavailable',
      });
      const delay = await secondsUntilNextAttempt();
      expect(delay).toBeGreaterThan(expectedDelay - 1);
      expect(delay).toBeLessThanOrEqual(expectedDelay);
    }
  });

  it('does not retry before the backoff delay has passed', async () => {
    server.supportDesk.online = false;
    await deliver(server, buildEvent());
    await server.worker.processNext();

    expect(await server.worker.processNext()).toBe(false);
    expect((await onlyEvent(server)).attempts).toBe(1);
  });

  it('succeeds on a retry once the support desk is back', async () => {
    server.supportDesk.online = false;
    await deliver(server, buildEvent());
    await server.worker.processNext();

    server.supportDesk.online = true;
    await skipBackoff(server);
    await server.worker.processNext();

    expect(await onlyEvent(server)).toMatchObject({ status: 'succeeded', attempts: 2, lastError: null });
    expect((await server.supportDesk.state()).contactCount).toBe(1);
  });

  it('gives an event to only one of several competing workers', async () => {
    await deliver(server, buildEvent());
    const claims = await Promise.all(Array.from({ length: 5 }, () => server.store.claimNext()));
    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  describe('when a worker stops in the middle of an attempt', () => {
    async function expireLease(): Promise<void> {
      await server.pool.query(
        `UPDATE webhook_events SET locked_until = locked_until - $1 * interval '1 millisecond'`,
        [LEASE_MS + 1],
      );
    }

    it('picks the event up again after its lease expires', async () => {
      await deliver(server, buildEvent());
      await server.store.claimNext();
      expect(await server.worker.processNext()).toBe(false);

      await expireLease();
      await server.worker.processNext();

      expect(await onlyEvent(server)).toMatchObject({ status: 'succeeded', attempts: 2 });
    });

    it('moves the event to dead letter if that was the last attempt', async () => {
      await deliver(server, buildEvent());
      await server.pool.query('UPDATE webhook_events SET attempts = $1', [RETRY_POLICY.maxAttempts - 1]);
      await server.store.claimNext();
      await expireLease();

      expect(await server.worker.processNext()).toBe(false);
      expect((await onlyEvent(server)).status).toBe('dead_letter');
    });

    it('ignores a late result from the worker that lost its lease', async () => {
      await deliver(server, buildEvent());
      const lostClaim = await server.store.claimNext();
      await expireLease();
      await server.worker.processNext();

      await server.store.markFailed(lostClaim!, 'too late');

      expect(await onlyEvent(server)).toMatchObject({ status: 'succeeded', lastError: null });
    });
  });
});
