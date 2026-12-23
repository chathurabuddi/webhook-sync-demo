import type { SyncEvent } from '../../shared/api.ts';
import { EventRow } from './EventRow.tsx';

interface Props {
  events: SyncEvent[];
  maxAttempts: number;
  busy: boolean;
  onReplay: (eventId: string) => void;
}

export function EventList({ events, maxAttempts, busy, onReplay }: Props) {
  return (
    <section aria-labelledby="events-heading">
      <h2 id="events-heading">Events</h2>
      {events.length === 0 ? (
        <p className="empty">No events yet. Use "Send new contact" to create the first one.</p>
      ) : (
        <ul className="events">
          {events.map((event) => (
            <EventRow key={event.id} event={event} maxAttempts={maxAttempts} busy={busy} onReplay={onReplay} />
          ))}
        </ul>
      )}
    </section>
  );
}
