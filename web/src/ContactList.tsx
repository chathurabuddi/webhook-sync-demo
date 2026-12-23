import type { SupportDeskState } from '../../shared/api.ts';

export function ContactList({ supportDesk }: { supportDesk: SupportDeskState }) {
  const { contacts, contactCount } = supportDesk;

  return (
    <section aria-labelledby="contacts-heading">
      <h2 id="contacts-heading">Contacts in the support desk</h2>
      {contacts.length === 0 ? (
        <p className="empty">Nothing has been synced yet.</p>
      ) : (
        <ul className="contacts">
          {contacts.map((contact) => (
            <li key={contact.externalId}>
              <strong>{contact.name}</strong>
              <span>{contact.company}</span>
            </li>
          ))}
        </ul>
      )}
      {contactCount > contacts.length && (
        <p className="empty">
          Showing the latest {contacts.length} of {contactCount}.
        </p>
      )}
    </section>
  );
}
