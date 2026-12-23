import { useCallback, useState } from 'react';
import type { DemoEventKind } from '../../shared/api.ts';
import { fetchEvents, fetchSupportDesk, replayEvent, sendDemoEvent, setSupportDeskOnline } from './api.ts';
import { ContactList } from './ContactList.tsx';
import { EventList } from './EventList.tsx';
import { SyncRoute } from './SyncRoute.tsx';
import { usePolling } from './usePolling.ts';

const SENT_MESSAGES: Record<DemoEventKind, (status: number) => string> = {
  sample: (status) => `New contact sent. The sync service accepted it (HTTP ${status}).`,
  duplicate: (status) =>
    `Last event sent again. The sync service recognised the duplicate and ignored it (HTTP ${status}).`,
  failing: (status) =>
    `Support desk turned off, then a new contact sent. The sync service accepted it (HTTP ${status}) and will retry.`,
  forged: (status) =>
    `Event with a forged signature sent. The sync service rejected it (HTTP ${status}) and stored nothing.`,
};

async function loadDashboard() {
  const [eventList, supportDesk] = await Promise.all([fetchEvents(), fetchSupportDesk()]);
  return { eventList, supportDesk };
}

export function App() {
  const { data, failed, refresh } = usePolling(loadDashboard);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (action: () => Promise<string>) => {
      setBusy(true);
      try {
        setNotice(await action());
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Something went wrong');
      }
      await refresh();
      setBusy(false);
    },
    [refresh],
  );

  const send = (kind: DemoEventKind) =>
    run(async () => {
      const { webhookStatus } = await sendDemoEvent(kind);
      return SENT_MESSAGES[kind](webhookStatus);
    });

  const setOnline = (online: boolean) =>
    run(async () => {
      await setSupportDeskOnline(online);
      return online
        ? 'Support desk is back online. Events that need attention can now be replayed.'
        : 'Support desk is offline. New events will be retried.';
    });

  const replay = (eventId: string) =>
    run(async () => {
      await replayEvent(eventId);
      return 'Event replayed. It is back in the queue.';
    });

  return (
    <main className="page">
      <header className="intro">
        <h1>Contact sync</h1>
        <p>
          New CRM contacts are copied to the support desk, once each, even when the support desk goes down.
          Both systems are simulated.
        </p>
      </header>

      {failed && (
        <p className="connection-error" role="alert">
          The sync service cannot be reached. Trying again every second.
        </p>
      )}

      {data && (
        <>
          <SyncRoute
            counts={data.eventList.counts}
            supportDesk={data.supportDesk}
            canResend={data.eventList.events.length > 0}
            busy={busy}
            onSend={send}
            onSetOnline={setOnline}
          />
          <p className="notice" role="status">
            {notice || 'Send a new contact to see it reach the support desk.'}
          </p>
          <div className="columns">
            <EventList
              events={data.eventList.events}
              maxAttempts={data.eventList.maxAttempts}
              busy={busy}
              onReplay={replay}
            />
            <ContactList supportDesk={data.supportDesk} />
          </div>
        </>
      )}
    </main>
  );
}
