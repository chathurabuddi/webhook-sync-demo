import { randomInt, randomUUID } from 'node:crypto';
import type { ContactEvent } from '../webhooks/contactEvent.ts';
import { SIGNATURE_HEADER, signPayload } from '../webhooks/signature.ts';

const FIRST_NAMES = ['Amara', 'Bruno', 'Chloe', 'Dinesh', 'Elena', 'Farid', 'Grace', 'Hiro', 'Ines', 'Jonas'];
const LAST_NAMES = ['Okafor', 'Silva', 'Martin', 'Perera', 'Rossi', 'Haddad', 'Walker', 'Tanaka', 'Costa', 'Berg'];
const COMPANIES = ['Northwind Bakery', 'Harbor Cycles', 'Juniper Dental', 'Copper Kettle Cafe', 'Bluebird Travel'];

function pick(values: string[]): string {
  return values[randomInt(values.length)]!;
}

function newContactEvent(): ContactEvent {
  const firstName = pick(FIRST_NAMES);
  const lastName = pick(LAST_NAMES);
  return {
    id: `evt_${randomUUID()}`,
    type: 'contact.created',
    contact: {
      id: `crm_${randomUUID()}`,
      name: `${firstName} ${lastName}`,
      email: `${firstName}.${lastName}@example.com`.toLowerCase(),
      company: pick(COMPANIES),
      updatedAt: new Date().toISOString(),
    },
  };
}

export class CrmSimulator {
  private readonly webhookUrl: string;
  private readonly secret: string;

  constructor(webhookUrl: string, secret: string) {
    this.webhookUrl = webhookUrl;
    this.secret = secret;
  }

  sendNewContact(): Promise<number> {
    return this.deliver(newContactEvent(), this.secret);
  }

  resend(event: ContactEvent): Promise<number> {
    return this.deliver(event, this.secret);
  }

  sendForged(): Promise<number> {
    return this.deliver(newContactEvent(), 'not-the-shared-secret');
  }

  private async deliver(event: ContactEvent, secret: string): Promise<number> {
    const body = Buffer.from(JSON.stringify(event));
    const response = await fetch(this.webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: signPayload(secret, body) },
      body,
    });
    return response.status;
  }
}
