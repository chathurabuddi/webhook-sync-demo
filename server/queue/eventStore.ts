import type pg from 'pg';
import type { EventList, EventStatus, HistoryEntry, HistoryKind, SyncEvent } from '../../shared/api.ts';
import { withTransaction } from '../db/database.ts';
import type { ContactEvent } from '../webhooks/contactEvent.ts';
import { retryDelayMs, type RetryPolicy } from './retryPolicy.ts';

export const LEASE_MS = 30_000;
const LIST_LIMIT = 50;

export interface ClaimedEvent {
  id: string;
  attempts: number;
  payload: ContactEvent;
}

async function addHistory(
  client: pg.PoolClient,
  id: string,
  kind: HistoryKind,
  message: string,
): Promise<void> {
  await client.query(
    'INSERT INTO event_history (webhook_event_id, kind, message) VALUES ($1, $2, $3)',
    [id, kind, message],
  );
}

export class EventStore {
  private readonly pool: pg.Pool;
  private readonly retryPolicy: RetryPolicy;

  constructor(pool: pg.Pool, retryPolicy: RetryPolicy) {
    this.pool = pool;
    this.retryPolicy = retryPolicy;
  }

  async recordWebhook(event: ContactEvent): Promise<{ duplicate: boolean }> {
    return withTransaction(this.pool, async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO webhook_events (event_id, type, payload)
         VALUES ($1, $2, $3)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING id`,
        [event.id, event.type, event],
      );
      if (inserted.rows[0]) {
        await addHistory(client, inserted.rows[0].id, 'received', 'Webhook received and queued.');
        return { duplicate: false };
      }

      const existing = await client.query<{ id: string }>(
        `UPDATE webhook_events SET duplicate_count = duplicate_count + 1
         WHERE event_id = $1 RETURNING id`,
        [event.id],
      );
      await addHistory(
        client,
        existing.rows[0]!.id,
        'duplicate',
        'Same event received again. Ignored, nothing was queued.',
      );
      return { duplicate: true };
    });
  }

  // SKIP LOCKED lets several workers share the queue without taking the same event.
  async claimNext(): Promise<ClaimedEvent | null> {
    const result = await this.pool.query<ClaimedEvent>(
      `UPDATE webhook_events
       SET status = 'processing',
           attempts = attempts + 1,
           locked_until = now() + $1 * interval '1 millisecond'
       WHERE id = (
         SELECT id FROM webhook_events
         WHERE status = 'pending' AND next_attempt_at <= now()
         ORDER BY next_attempt_at
         LIMIT 1
         FOR UPDATE SKIP LOCKED
       )
       RETURNING id, attempts, payload`,
      [LEASE_MS],
    );
    return result.rows[0] ?? null;
  }

  async markSucceeded(event: ClaimedEvent): Promise<void> {
    await withTransaction(this.pool, async (client) => {
      const updated = await client.query(
        `UPDATE webhook_events
         SET status = 'succeeded', last_error = NULL, locked_until = NULL
         WHERE id = $1 AND status = 'processing' AND attempts = $2`,
        [event.id, event.attempts],
      );
      if (updated.rowCount === 0) return;
      await addHistory(
        client,
        event.id,
        'succeeded',
        `Attempt ${event.attempts} succeeded. Contact saved in the support desk.`,
      );
    });
  }

  async markFailed(event: ClaimedEvent, error: string): Promise<void> {
    const isFinalAttempt = event.attempts >= this.retryPolicy.maxAttempts;
    const delayMs = isFinalAttempt ? 0 : retryDelayMs(this.retryPolicy, event.attempts);

    await withTransaction(this.pool, async (client) => {
      const updated = await client.query(
        `UPDATE webhook_events
         SET status = $3,
             last_error = $4,
             next_attempt_at = now() + $5 * interval '1 millisecond',
             locked_until = NULL
         WHERE id = $1 AND status = 'processing' AND attempts = $2`,
        [event.id, event.attempts, isFinalAttempt ? 'dead_letter' : 'pending', error, delayMs],
      );
      if (updated.rowCount === 0) return;

      const failure = `Attempt ${event.attempts} failed: ${error}.`;
      if (isFinalAttempt) {
        await addHistory(client, event.id, 'attempt_failed', failure);
        await addHistory(client, event.id, 'dead_letter', 'No attempts left. Waiting for a manual replay.');
      } else {
        await addHistory(
          client,
          event.id,
          'attempt_failed',
          `${failure} Next attempt in ${delayMs / 1000} seconds.`,
        );
      }
    });
  }

  // An expired lease means a worker stopped mid-attempt, for example during a restart.
  async releaseExpiredLeases(): Promise<void> {
    await this.pool.query(
      `WITH released AS (
         UPDATE webhook_events
         SET status = CASE WHEN attempts >= $1 THEN 'dead_letter' ELSE 'pending' END,
             last_error = 'Processing was interrupted',
             next_attempt_at = now(),
             locked_until = NULL
         WHERE status = 'processing' AND locked_until < now()
         RETURNING id, attempts, status
       )
       INSERT INTO event_history (webhook_event_id, kind, message)
       SELECT id,
              CASE WHEN status = 'dead_letter' THEN 'dead_letter' ELSE 'attempt_failed' END,
              'Attempt ' || attempts || ' was interrupted before it finished.'
       FROM released`,
      [this.retryPolicy.maxAttempts],
    );
  }

  async replay(id: string): Promise<boolean> {
    return withTransaction(this.pool, async (client) => {
      const updated = await client.query(
        `UPDATE webhook_events
         SET status = 'pending', attempts = 0, next_attempt_at = now()
         WHERE id = $1 AND status = 'dead_letter'`,
        [id],
      );
      if (updated.rowCount === 0) return false;
      await addHistory(client, id, 'replayed', 'Replayed from the dashboard. Attempts start again from 1.');
      return true;
    });
  }

  async list(): Promise<EventList> {
    const [events, statusCounts] = await Promise.all([
      this.pool.query<SyncEvent>(
        `SELECT id,
                event_id AS "eventId",
                type,
                payload #>> '{contact,name}' AS "contactName",
                payload #>> '{contact,email}' AS "contactEmail",
                status,
                attempts,
                duplicate_count AS "duplicateCount",
                last_error AS "lastError",
                CASE WHEN status = 'pending' AND attempts > 0
                     THEN greatest(0, ceil(extract(epoch FROM next_attempt_at - now())))::int
                END AS "retryInSeconds",
                received_at AS "receivedAt"
         FROM webhook_events
         ORDER BY received_at DESC
         LIMIT $1`,
        [LIST_LIMIT],
      ),
      this.pool.query<{ status: EventStatus; count: number }>(
        'SELECT status, count(*)::int AS count FROM webhook_events GROUP BY status',
      ),
    ]);

    const counts: EventList['counts'] = { pending: 0, processing: 0, succeeded: 0, dead_letter: 0 };
    for (const row of statusCounts.rows) counts[row.status] = row.count;

    return { events: events.rows, counts, maxAttempts: this.retryPolicy.maxAttempts };
  }

  async history(id: string): Promise<HistoryEntry[]> {
    const result = await this.pool.query<HistoryEntry>(
      `SELECT id, kind, message, created_at AS "createdAt"
       FROM event_history WHERE webhook_event_id = $1 ORDER BY event_history.id`,
      [id],
    );
    return result.rows;
  }

  async latestPayload(): Promise<ContactEvent | null> {
    const result = await this.pool.query<{ payload: ContactEvent }>(
      'SELECT payload FROM webhook_events ORDER BY received_at DESC LIMIT 1',
    );
    return result.rows[0]?.payload ?? null;
  }
}
