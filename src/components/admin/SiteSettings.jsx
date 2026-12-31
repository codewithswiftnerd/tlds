import { useEffect, useState } from 'react';
import { collection } from 'firebase/firestore';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useQuery } from '../../hooks/useQuery';
import { db } from '../../services/firebase';
import { cleanLink, saveSite, useSite } from '../../services/site';

/** Admin: meeting programs, group links and the people who always help with shared notes. */
export default function SiteSettings() {
  const { profile } = useAuth();
  const toast = useToast();
  const site = useSite();
  const users = useQuery(() => collection(db, 'users'), []);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [find, setFind] = useState('');
  useEffect(() => {
    if (!f) setF({ programs: site.programs.map((p) => ({ ...p })), whatsappUrl: site.whatsappUrl, telegramUrl: site.telegramUrl, notesHelpers: site.notesHelpers });
  }, [site]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!f) return null;

  const setP = (i, k, v) => setF({ ...f, programs: f.programs.map((p, j) => (j === i ? { ...p, [k]: v } : p)) });
  const move = (i, d) => { const l = [...f.programs]; [l[i], l[i + d]] = [l[i + d], l[i]]; setF({ ...f, programs: l }); };
  const helper = (uid) => f.notesHelpers.includes(uid);
  const toggleHelper = (uid) => setF({ ...f, notesHelpers: helper(uid) ? f.notesHelpers.filter((x) => x !== uid) : [...f.notesHelpers, uid] });

  const save = async (e) => {
    e.preventDefault();
    const programs = f.programs.map((p) => ({ name: p.name.trim().slice(0, 60), when: (p.when || '').trim().slice(0, 80) })).filter((p) => p.name);
    const names = programs.map((p) => p.name.toLowerCase());
    if (new Set(names).size !== names.length) { toast('Two programs have the same name.', 'error'); return; }
    const whatsappUrl = f.whatsappUrl.trim() ? cleanLink(f.whatsappUrl) : '';
    const telegramUrl = f.telegramUrl.trim() ? cleanLink(f.telegramUrl) : '';
    if ((f.whatsappUrl.trim() && !whatsappUrl) || (f.telegramUrl.trim() && !telegramUrl)) { toast('Paste the full invite link, starting with https://', 'error'); return; }
    setBusy(true);
    try {
      await saveSite(profile, { programs, whatsappUrl, telegramUrl, notesHelpers: f.notesHelpers });
      setF({ ...f, programs, whatsappUrl, telegramUrl });
      toast('Settings saved.', 'success');
    } catch { toast('Could not save the settings.', 'error'); }
    setBusy(false);
  };

  const people = users.data.filter((u) => !u.disabled).sort((a, b) => (helper(b.id) - helper(a.id)) || (a.name || '').localeCompare(b.name || ''));
  const shown = people.filter((u) => helper(u.id) || (find.trim() && `${u.name} ${u.email}`.toLowerCase().includes(find.trim().toLowerCase())));

  return (
    <form className="form settings-form" onSubmit={save}>
      <section className="card-block">
        <h2 className="sec">Meeting programs</h2>
        <p className="muted small">These show as buttons when a host starts or schedules a meeting, and as labels on notifications and recordings.</p>
        {f.programs.map((p, i) => (
          <div key={i} className="program-row">
            <input aria-label="Program name" placeholder="Name, e.g. Royal Feast" maxLength={60} value={p.name} onChange={(e) => setP(i, 'name', e.target.value)} />
            <input aria-label="When it holds" placeholder="When, e.g. Every Sunday" maxLength={80} value={p.when || ''} onChange={(e) => setP(i, 'when', e.target.value)} />
            <div className="program-btns">
              <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp size={15} /></button>
              <button type="button" className="icon-btn" disabled={i === f.programs.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown size={15} /></button>
              <button type="button" className="icon-btn danger-text" onClick={() => setF({ ...f, programs: f.programs.filter((_, j) => j !== i) })} aria-label={`Remove ${p.name || 'program'}`}><Trash2 size={15} /></button>
            </div>
          </div>
        ))}
        <button type="button" className="btn ghost sm" onClick={() => setF({ ...f, programs: [...f.programs, { name: '', when: '' }] })}><Plus size={15} /> Add a program</button>
      </section>

      <section className="card-block">
        <h2 className="sec">Group links</h2>
        <p className="muted small">Shown at the bottom of the Home page, the About page and the sign-in page.</p>
        <label>WhatsApp group invite link<input inputMode="url" value={f.whatsappUrl} onChange={(e) => setF({ ...f, whatsappUrl: e.target.value })} placeholder="https://chat.whatsapp.com/…" /></label>
        <p className="muted small">To approve each person yourself: in WhatsApp open the group, tap the group name, then Group settings, and turn on Approve new members.</p>
        <label>Telegram link<input inputMode="url" value={f.telegramUrl} onChange={(e) => setF({ ...f, telegramUrl: e.target.value })} placeholder="https://t.me/…" /></label>
      </section>

      <section className="card-block">
        <h2 className="sec">Notes helpers</h2>
        <p className="muted small">People who put up scriptures and points in Shared notes during every meeting, like a projectionist. They can edit notes in any meeting they join, but cannot mute or remove anyone.</p>
        <input type="search" placeholder="Find a member to add" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a member" />
        <ul className="helper-list">
          {shown.map((u) => (
            <li key={u.id}><label className="check"><input type="checkbox" checked={helper(u.id)} onChange={() => toggleHelper(u.id)} /> {u.name}<span className="muted small"> {u.email}</span></label></li>
          ))}
          {!shown.length && <li className="muted small">{find.trim() ? 'No member found.' : 'No helpers yet. Search for a member above.'}</li>}
        </ul>
      </section>

      <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
    </form>
  );
}
