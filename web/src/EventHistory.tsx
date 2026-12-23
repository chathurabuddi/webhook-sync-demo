import { useCallback } from 'react';
import { fetchHistory } from './api.ts';
import { formatTime } from './formatTime.ts';
import { usePolling } from './usePolling.ts';

export function EventHistory({ eventId }: { eventId: string }) {
  const load = useCallback(() => fetchHistory(eventId), [eventId]);
  const { data: entries } = usePolling(load);

  return (
    <ol className="history">
      {entries?.map((entry) => (
        <li key={entry.id} className={entry.kind}>
          <time dateTime={entry.createdAt}>{formatTime(entry.createdAt)}</time>
          <span>{entry.message}</span>
        </li>
      ))}
    </ol>
  );
}
