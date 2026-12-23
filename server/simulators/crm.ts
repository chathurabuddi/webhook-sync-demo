import { randomInt, randomUUID } from 'node:crypto';
import type { ContactEvent } from '../webhooks/contactEvent.ts';
import { SIGNATURE_HEADER, signPayload } from '../webhooks/signature.ts';

const FIRST_NAMES = [
  'Amara', 'Bruno', 'Chloe', 'Dinesh', 'Elena', 'Farid', 'Grace', 'Hiro', 'Ines', 'Jonas',
  'Keiko', 'Liam', 'Maya', 'Noah', 'Olga', 'Pedro', 'Quinn', 'Rosa', 'Samir', 'Tara',
];
const LAST_NAMES = [
  'Okafor', 'Silva', 'Martin', 'Perera', 'Rossi', 'Haddad', 'Walker', 'Tanaka', 'Costa', 'Berg',
  'Novak', 'Murphy', 'Sharma', 'Larsen', 'Ivanova', 'Gomez', 'Reid', 'Fischer', 'Khan', 'Dubois',
];
const COMPANIES = ['Northwind Bakery', 'Harbor Cycles', 'Juniper Dental', 'Copper Kettle Cafe', 'Bluebird Travel'];

export const PERSON_COUNT = FIRST_NAMES.length * LAST_NAMES.length;

// Every index below PERSON_COUNT gives a different name, so two contacts never look like a duplicate.
export function personAt(index: number): { firstName: string; lastName: string } {
  const round = Math.floor(index / FIRST_NAMES.length);
  return {
    firstName: FIRST_NAMES[index % FIRST_NAMES.length]!,
    lastName: LAST_NAMES[(index + round) % LAST_NAMES.length]!,
  };
}

let nextPerson = randomInt(PERSON_COUNT);

function newContactEvent(): ContactEvent {
  const { firstName, lastName } = personAt(nextPerson);
  nextPerson = (nextPerson + 1) % PERSON_COUNT;
  return {
    id: `evt_${randomUUID()}`,
    type: 'contact.created',
    contact: {
      id: `crm_${randomUUID()}`,
      name: `${firstName} ${lastName}`,
      email: `${firstName}.${lastName}@example.com`.toLowerCase(),
      company: COMPANIES[randomInt(COMPANIES.length)]!,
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
