CREATE TABLE IF NOT EXISTS webhook_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id        text NOT NULL UNIQUE,
  type            text NOT NULL,
  payload         jsonb NOT NULL,
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'processing', 'succeeded', 'dead_letter')),
  attempts        integer NOT NULL DEFAULT 0,
  duplicate_count integer NOT NULL DEFAULT 0,
  last_error      text,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until    timestamptz,
  received_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS webhook_events_due_idx
  ON webhook_events (next_attempt_at) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS event_history (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  webhook_event_id uuid NOT NULL REFERENCES webhook_events (id),
  kind             text NOT NULL,
  message          text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS event_history_event_idx
  ON event_history (webhook_event_id, id);

-- Belongs to the simulated support desk. The sync service only reaches it over HTTP.
CREATE TABLE IF NOT EXISTS support_desk_contacts (
  external_id       text PRIMARY KEY,
  name              text NOT NULL,
  email             text NOT NULL,
  company           text NOT NULL,
  source_updated_at timestamptz NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now()
);
