import { Plus, Trash2 } from 'lucide-react';

const EMPTY_CONTACT = { role: 'Guide', full_name: '', email: '', phone: '' };

export default function EventStaffContactsField({ value = [], onChange }) {
  const contacts = Array.isArray(value) ? value : [];

  const updateContact = (index, changes) => {
    onChange(contacts.map((contact, i) => (i === index ? { ...contact, ...changes } : contact)));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-700">Guides, faculty & placement officers</p>
        <button
          type="button"
          onClick={() => onChange([...contacts, { ...EMPTY_CONTACT }])}
          className="btn-secondary !py-1 !px-2 text-[11px]"
        >
          <Plus className="w-3 h-3" /> Add contact
        </button>
      </div>
      {contacts.map((contact, index) => (
        <div key={contact.id ?? index} className="grid grid-cols-1 sm:grid-cols-5 gap-2 rounded-lg border border-slate-200 p-2">
          <select
            required
            aria-label="Staff role"
            value={contact.role || 'Guide'}
            onChange={(e) => updateContact(index, { role: e.target.value })}
            className="input-dark text-xs"
          >
            {['Guide', 'Faculty', 'Placement Officer'].map((role) => (
              <option key={role} value={role}>{role}</option>
            ))}
          </select>
          <input
            required
            aria-label="Staff name"
            value={contact.full_name || ''}
            onChange={(e) => updateContact(index, { full_name: e.target.value })}
            placeholder="Full name"
            className="input-dark text-xs"
          />
          <input
            type="email"
            aria-label="Staff email"
            value={contact.email || ''}
            onChange={(e) => updateContact(index, { email: e.target.value })}
            placeholder="Email"
            className="input-dark text-xs"
          />
          <input
            type="tel"
            aria-label="Staff phone"
            value={contact.phone || ''}
            onChange={(e) => updateContact(index, { phone: e.target.value })}
            placeholder="Phone"
            className="input-dark text-xs"
          />
          <button
            type="button"
            onClick={() => onChange(contacts.filter((_, i) => i !== index))}
            aria-label="Remove staff contact"
            className="btn-secondary !py-1.5 !px-2 text-rose-600"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
