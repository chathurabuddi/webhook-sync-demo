import { useState } from 'react';
import type { SyncEvent } from '../../shared/api.ts';
import { EventHistory } from './EventHistory.tsx';
import { formatTime } from './formatTime.ts';

interface Props {
  event: SyncEvent;
  maxAttempts: number;
  busy: boolean;
  onReplay: (eventId: string) => void;
}

function describeStatus(event: SyncEvent): { label: string; tone: string } {
  switch (event.status) {
    case 'succeeded':
      return { label: 'Synced', tone: 'good' };
    case 'dead_letter':
      return { label: 'Needs attention', tone: 'bad' };
    case 'processing':
      return { label: 'Sending', tone: 'active' };
    case 'pending':
      return event.attempts === 0
        ? { label: 'Queued', tone: 'active' }
        : { label: event.retryInSeconds ? `Retrying in ${event.retryInSeconds} s` : 'Retrying now', tone: 'waiting' };
  }
}

function Attempts({ used, max, succeeded }: { used: number; max: number; succeeded: boolean }) {
  return (
    <div className="attempts">
      <span className="attempt-marks" aria-hidden="true">
        {Array.from({ length: max }, (_, index) => {
          const attempt = index + 1;
          const result = attempt > used ? 'unused' : attempt === used && succeeded ? 'passed' : 'failed';
          return <span key={attempt} className={`attempt-mark ${result}`} />;
        })}
      </span>
      {used} of {max} attempts
    </div>
  );
}

export function EventRow({ event, maxAttempts, busy, onReplay }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const status = describeStatus(event);
  const historyId = `history-${event.id}`;

  return (
    <li className="event">
      <div className="event-summary">
        <div className="event-contact">
          <strong>{event.contactName}</strong>
          <span>{event.contactEmail}</span>
        </div>
        <div className="event-status">
          <span className={`status ${status.tone}`}>{status.label}</span>
          <time dateTime={event.receivedAt}>{formatTime(event.receivedAt)}</time>
        </div>
        <Attempts used={event.attempts} max={maxAttempts} succeeded={event.status === 'succeeded'} />
        <div className="event-actions">
          {event.status === 'dead_letter' && (
            <button className="primary" disabled={busy} onClick={() => onReplay(event.id)}>
              Replay
            </button>
          )}
          <button aria-expanded={isOpen} aria-controls={historyId} onClick={() => setIsOpen(!isOpen)}>
            {isOpen ? 'Hide history' : 'History'}
          </button>
        </div>
      </div>
      {event.lastError && <p className="event-error">Last error: {event.lastError}</p>}
      {event.duplicateCount > 0 && (
        <p className="event-duplicates">
          {event.duplicateCount} {event.duplicateCount === 1 ? 'duplicate' : 'duplicates'} ignored
        </p>
      )}
      <div id={historyId} hidden={!isOpen}>
        {isOpen && <EventHistory eventId={event.id} />}
      </div>
    </li>
  );
}
