import { setTimeout as sleep } from 'node:timers/promises';
import type { SupportDeskClient } from '../supportDesk/client.ts';
import type { EventStore } from './eventStore.ts';

const IDLE_POLL_MS = 500;

export class SyncWorker {
  private readonly store: EventStore;
  private readonly supportDesk: SupportDeskClient;
  private readonly stopSignal = new AbortController();
  private loop: Promise<void> | null = null;

  constructor(store: EventStore, supportDesk: SupportDeskClient) {
    this.store = store;
    this.supportDesk = supportDesk;
  }

  start(): void {
    this.loop ??= this.run();
  }

  async stop(): Promise<void> {
    this.stopSignal.abort();
    await this.loop;
  }

  async processNext(): Promise<boolean> {
    await this.store.releaseExpiredLeases();
    const event = await this.store.claimNext();
    if (!event) return false;

    try {
      await this.supportDesk.saveContact(event.payload.contact);
    } catch (error) {
      await this.store.markFailed(event, error instanceof Error ? error.message : String(error));
      return true;
    }
    await this.store.markSucceeded(event);
    return true;
  }

  private async run(): Promise<void> {
    while (!this.stopSignal.signal.aborted) {
      const didWork = await this.processNext().catch((error: unknown) => {
        console.error('Worker could not process the queue:', error);
        return false;
      });
      if (!didWork) await this.waitForNextPoll();
    }
  }

  private async waitForNextPoll(): Promise<void> {
    await sleep(IDLE_POLL_MS, undefined, { signal: this.stopSignal.signal }).catch(() => undefined);
  }
}
