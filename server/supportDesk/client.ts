import type { CrmContact } from '../webhooks/contactEvent.ts';

// Must stay well below the queue lease, so an attempt always ends before its lease does.
const REQUEST_TIMEOUT_MS = 5_000;

export class SupportDeskClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  // PUT with the CRM contact ID makes this safe to repeat: the same contact is updated, never added twice.
  async saveContact(contact: CrmContact): Promise<void> {
    const { id, ...details } = contact;
    const response = await this.send(`${this.baseUrl}/contacts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(details),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Support desk returned ${response.status} ${response.statusText}`);
    }
  }

  private async send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new Error(`Support desk did not respond within ${REQUEST_TIMEOUT_MS / 1000} s`, {
          cause: error,
        });
      }
      throw new Error('Support desk could not be reached', { cause: error });
    }
  }
}
