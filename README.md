# Contact sync demo

A small, working example of how to connect two business systems so that records are never lost and never duplicated.

This is a demonstration project.
The CRM and the support desk are simulated and all contacts are fictional, so you can run everything on your own computer without any accounts or keys.

![Dashboard showing synced contacts and one ignored duplicate](docs/screenshots/1-synced-and-duplicate.png)

## The problem it solves

Many teams keep customers in one system and support them in another.
When someone adds a contact to the CRM, it should appear in the support desk without anyone typing it twice.

A simple connection works on a good day, then causes trouble on a bad one:

| What goes wrong | What this project does |
| --- | --- |
| The support desk is down for a few minutes and contacts go missing. | Every event is saved first, then retried with growing pauses. |
| The CRM sends the same message twice and creates two customers. | The second message is recognised and ignored. |
| Someone sends fake data to your public web address. | Messages without a valid signature are rejected. |
| A sync fails and nobody knows why. | The dashboard shows each attempt, the error, and a button to try again. |

## What it looks like

**The support desk is down, so the event is waiting for its next attempt.**

![Dashboard showing an event that will be retried in a few seconds](docs/screenshots/2-retrying.png)

**After four failed attempts the event was set aside, then replayed once the support desk was back.**

![Dashboard showing the full history of a replayed event](docs/screenshots/3-replayed.png)

<details>
<summary>On a phone</summary>

<img src="docs/screenshots/4-mobile.png" alt="Dashboard at phone width" width="320" />

</details>

## Run it

You need [Docker](https://docs.docker.com/get-docker/) with Docker Compose.

```bash
docker compose up --build
```

Open <http://localhost:3000>.
If port 3000 is taken, start it with `APP_PORT=3001 docker compose up --build` and open that port instead.
PostgreSQL uses port 5433 on your computer, and `DATABASE_PORT` changes it in the same way.

Then try these in order:

1. **Send new contact.** It is synced within a second and appears in the support desk list.
2. **Send duplicate.** The last event is delivered again, and the number of contacts does not change.
3. **Send forged event.** It is rejected and nothing is stored.
4. **Send failing event.** This turns the support desk off, and you can watch four attempts over about 14 seconds.
5. Turn the support desk back on with its switch, then select **Replay**.

Stop it with `Ctrl+C`.
Your events are kept for the next start.
To delete them as well, run `docker compose down --volumes`.

## How it works

```mermaid
flowchart LR
  crm[Simulated CRM] -- signed webhook --> api[Webhook endpoint]
  api -- save once --> db[(PostgreSQL)]
  db -- claim next event --> worker[Worker]
  worker -- HTTP PUT --> desk[Simulated support desk]
  worker -- result or next retry time --> db
  dashboard[React dashboard] -- status and replay --> db
```

The webhook endpoint only checks and saves the event, so the CRM gets a fast answer even when the support desk is slow or down.
A worker in the same Node.js process does the delivery.
The simulated systems are called over real HTTP, exactly as external ones would be.

| Event status | Meaning |
| --- | --- |
| `pending` | Waiting for its first attempt or its next retry. |
| `processing` | A worker is sending it now. |
| `succeeded` | The support desk has the contact. |
| `dead_letter` | All attempts failed, so it waits for a person to replay it. |

### Design decisions

- **Signature.**
  The CRM signs the timestamp and the exact request body with HMAC-SHA256.
  Signatures older than five minutes are refused, so a captured request cannot be reused later.
- **Idempotency in two places.**
  A unique database constraint on the event ID stops duplicate webhooks, even when they arrive at the same moment.
  The support desk is updated by CRM contact ID, so repeating a delivery updates the same contact.
- **PostgreSQL as the queue.**
  Workers claim events with `FOR UPDATE SKIP LOCKED`, so two workers never take the same one.
  This keeps the queue and the history in one place, with no extra service to run.
- **Retries.**
  The pauses are 2, 4 and 8 seconds, then the event moves to dead letter.
  These values are short so that the demo is easy to watch.
- **Crash recovery.**
  A claimed event has a 30 second lease.
  If the process stops in the middle of an attempt, the event is picked up again after the lease ends.
- **Late events.**
  Each contact carries its last update time, and the simulated support desk ignores an older version.
  A real system without that check would need it in the worker.

### Where to look in the code

| Path | Contents |
| --- | --- |
| [`server/webhooks`](server/webhooks) | Signature check, payload validation and the webhook endpoint |
| [`server/queue`](server/queue) | Event store, retry policy and worker |
| [`server/supportDesk`](server/supportDesk) | HTTP client for the support desk |
| [`server/simulators`](server/simulators) | The two fictional systems |
| [`server/dashboard`](server/dashboard) | API used by the dashboard |
| [`web`](web) | React dashboard |
| [`test`](test) | Automated tests |

## Test it

You need Node.js 24 or later, and Docker must be running.
The tests start their own temporary PostgreSQL container.

```bash
npm ci
```

```bash
npm test
```

The tests cover signature checks, duplicates (including simultaneous ones), backoff timing, dead letter, replay and crash recovery.
Run `npm run typecheck` and `npm run lint` for static checks.

## Develop it

Run `npm ci` once, then run each command in its own terminal and open <http://localhost:5173>.
If you changed `DATABASE_PORT`, set `DATABASE_URL` to match.

```bash
docker compose up database
```

```bash
npm run dev:server
```

```bash
npm run dev:web
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port of the Node.js server |
| `DATABASE_URL` | local Compose database | PostgreSQL connection |
| `WEBHOOK_SECRET` | `local-demo-secret` | Shared secret for signatures |
| `RETRY_MAX_ATTEMPTS` | `4` | Attempts before dead letter |
| `RETRY_BASE_DELAY_MS` | `2000` | First pause, doubled after each failure |
| `RETRY_MAX_DELAY_MS` | `60000` | Longest pause |

## Before using this in production

This demo leaves some things out on purpose:

- The dashboard has no login, so Docker Compose only exposes it on your own computer.
- The secret has a default value for convenience, and a real one belongs in a secret manager.
- Every failure is retried, while a real integration should set aside permanent errors, such as invalid data, straight away.
- Retry pauses would be longer and slightly random, so that many events do not retry at the same moment.
- Old events would need a retention rule, and someone should be alerted when an event reaches dead letter.

### A possible AWS design

This is a design idea only.
It has not been built, deployed or tested.

- API Gateway and a Lambda function check the signature and put the event on an SQS queue.
- A second Lambda function delivers events, and SQS handles retries and the dead-letter queue.
- DynamoDB or RDS for PostgreSQL stores event IDs and history.
- Secrets Manager holds the shared secret, and a CloudWatch alarm reports events in the dead-letter queue.
