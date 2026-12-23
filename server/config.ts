import type { RetryPolicy } from './queue/retryPolicy.ts';

export interface Config {
  port: number;
  databaseUrl: string;
  webhookSecret: string;
  retryPolicy: RetryPolicy;
}

function numberFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive whole number, got "${raw}"`);
  }
  return value;
}

export function loadConfig(): Config {
  return {
    port: numberFromEnv('PORT', 3000),
    databaseUrl: process.env.DATABASE_URL ?? 'postgres://sync:sync@127.0.0.1:5433/sync',
    webhookSecret: process.env.WEBHOOK_SECRET ?? 'local-demo-secret',
    retryPolicy: {
      maxAttempts: numberFromEnv('RETRY_MAX_ATTEMPTS', 4),
      baseDelayMs: numberFromEnv('RETRY_BASE_DELAY_MS', 2_000),
      maxDelayMs: numberFromEnv('RETRY_MAX_DELAY_MS', 60_000),
    },
  };
}
