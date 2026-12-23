import express, { Router } from 'express';
import type pg from 'pg';
import type { SupportDeskContact, SupportDeskState } from '../../shared/api.ts';

const LIST_LIMIT = 10;

export class SupportDeskSimulator {
  online = true;
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  routes(): Router {
    const router = Router();

    router.put('/contacts/:externalId', express.json(), async (req, res) => {
      if (!this.online) {
        res.status(503).json({ error: 'Support desk is offline' });
        return;
      }
      const { name, email, company, updatedAt } = req.body;
      await this.pool.query(
        `INSERT INTO support_desk_contacts (external_id, name, email, company, source_updated_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (external_id) DO UPDATE
         SET name = excluded.name,
             email = excluded.email,
             company = excluded.company,
             source_updated_at = excluded.source_updated_at
         WHERE support_desk_contacts.source_updated_at <= excluded.source_updated_at`,
        [req.params.externalId, name, email, company, updatedAt],
      );
      res.status(204).end();
    });

    return router;
  }

  async state(): Promise<SupportDeskState> {
    const [contacts, total] = await Promise.all([
      this.pool.query<SupportDeskContact>(
        `SELECT external_id AS "externalId", name, email, company
         FROM support_desk_contacts ORDER BY created_at DESC LIMIT $1`,
        [LIST_LIMIT],
      ),
      this.pool.query<{ count: number }>('SELECT count(*)::int AS count FROM support_desk_contacts'),
    ]);
    return { online: this.online, contactCount: total.rows[0]!.count, contacts: contacts.rows };
  }
}
