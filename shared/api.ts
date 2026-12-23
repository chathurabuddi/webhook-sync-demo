export type EventStatus = 'pending' | 'processing' | 'succeeded' | 'dead_letter';

export interface SyncEvent {
  id: string;
  eventId: string;
  type: string;
  contactName: string;
  contactEmail: string;
  status: EventStatus;
  attempts: number;
  duplicateCount: number;
  lastError: string | null;
  retryInSeconds: number | null;
  receivedAt: string;
}

export interface EventList {
  events: SyncEvent[];
  counts: Record<EventStatus, number>;
  maxAttempts: number;
}

export type HistoryKind =
  | 'received'
  | 'duplicate'
  | 'attempt_failed'
  | 'succeeded'
  | 'dead_letter'
  | 'replayed';

export interface HistoryEntry {
  id: string;
  kind: HistoryKind;
  message: string;
  createdAt: string;
}

export interface SupportDeskContact {
  externalId: string;
  name: string;
  email: string;
  company: string;
}

export interface SupportDeskState {
  online: boolean;
  contactCount: number;
  contacts: SupportDeskContact[];
}

export type DemoEventKind = 'sample' | 'duplicate' | 'failing' | 'forged';

export interface DemoEventResult {
  webhookStatus: number;
}
