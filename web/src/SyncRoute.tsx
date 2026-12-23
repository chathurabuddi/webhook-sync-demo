import type { DemoEventKind, EventList, SupportDeskState } from '../../shared/api.ts';

interface Props {
  counts: EventList['counts'];
  supportDesk: SupportDeskState;
  canResend: boolean;
  busy: boolean;
  onSend: (kind: DemoEventKind) => void;
  onSetOnline: (online: boolean) => void;
}

export function SyncRoute({ counts, supportDesk, canResend, busy, onSend, onSetOnline }: Props) {
  const { online, contactCount } = supportDesk;

  return (
    <section className="route" aria-label="Sync route">
      <div className="station">
        <h2>CRM</h2>
        <p>Sends a signed webhook for each contact.</p>
        <div className="send-actions">
          <button className="primary" disabled={busy} onClick={() => onSend('sample')}>
            Send new contact
          </button>
          <button disabled={busy || !canResend} onClick={() => onSend('duplicate')}>
            Send duplicate
          </button>
          <button disabled={busy} onClick={() => onSend('failing')}>
            Send failing event
          </button>
          <button disabled={busy} onClick={() => onSend('forged')}>
            Send forged event
          </button>
        </div>
      </div>

      <div className="link" aria-hidden="true" />

      <div className="station">
        <h2>Sync service</h2>
        <p>Checks, queues and retries every event.</p>
        <dl className="counts">
          <div>
            <dt>In progress</dt>
            <dd>{counts.pending + counts.processing}</dd>
          </div>
          <div>
            <dt>Synced</dt>
            <dd>{counts.succeeded}</dd>
          </div>
          <div className={counts.dead_letter > 0 ? 'needs-attention' : undefined}>
            <dt>Needs attention</dt>
            <dd>{counts.dead_letter}</dd>
          </div>
        </dl>
      </div>

      <div className={online ? 'link' : 'link link-broken'} aria-hidden="true" />

      <div className="station">
        <h2>Support desk</h2>
        <p>{online ? 'Saves every contact it is sent.' : 'Turned off. Syncs will fail.'}</p>
        <div className="desk-status">
          <button
            className="switch"
            role="switch"
            aria-checked={online}
            disabled={busy}
            onClick={() => onSetOnline(!online)}
          >
            <span className="switch-track" aria-hidden="true" />
            {online ? 'Online' : 'Offline'}
          </button>
          <span>
            {contactCount} {contactCount === 1 ? 'contact' : 'contacts'}
          </span>
        </div>
      </div>
    </section>
  );
}
