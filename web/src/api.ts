import type {
  DemoEventKind,
  DemoEventResult,
  EventList,
  HistoryEntry,
  SupportDeskState,
} from '../../shared/api.ts';

async function request(path: string, method = 'GET', body?: unknown): Promise<Response> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const details: { error?: string } = await response.json().catch(() => ({}));
    throw new Error(details.error ?? `The sync service returned ${response.status}`);
  }
  return response;
}

export async function fetchEvents(): Promise<EventList> {
  return (await request('/events')).json();
}

export async function fetchSupportDesk(): Promise<SupportDeskState> {
  return (await request('/support-desk')).json();
}

export async function fetchHistory(eventId: string): Promise<HistoryEntry[]> {
  return (await request(`/events/${eventId}/history`)).json();
}

export async function sendDemoEvent(kind: DemoEventKind): Promise<DemoEventResult> {
  return (await request('/demo/events', 'POST', { kind })).json();
}

export async function setSupportDeskOnline(online: boolean): Promise<void> {
  await request('/support-desk', 'PUT', { online });
}

export async function replayEvent(eventId: string): Promise<void> {
  await request(`/events/${eventId}/replay`, 'POST');
}
