import { createHmac, timingSafeEqual } from 'node:crypto';

export const SIGNATURE_HEADER = 'x-webhook-signature';

const TOLERANCE_SECONDS = 5 * 60;
const HEADER_PATTERN = /^t=(\d+),v1=([0-9a-f]{64})$/;

function computeDigest(secret: string, timestamp: number, rawBody: Buffer): Buffer {
  return createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest();
}

function currentTimestamp(): number {
  return Math.floor(Date.now() / 1000);
}

export function signPayload(
  secret: string,
  rawBody: Buffer,
  timestamp = currentTimestamp(),
): string {
  return `t=${timestamp},v1=${computeDigest(secret, timestamp, rawBody).toString('hex')}`;
}

export function isValidSignature(
  secret: string,
  rawBody: Buffer,
  header: string | undefined,
  now = currentTimestamp(),
): boolean {
  const match = HEADER_PATTERN.exec(header ?? '');
  if (!match) return false;

  const timestamp = Number(match[1]);
  if (Math.abs(now - timestamp) > TOLERANCE_SECONDS) return false;

  const received = Buffer.from(match[2]!, 'hex');
  return timingSafeEqual(received, computeDigest(secret, timestamp, rawBody));
}
