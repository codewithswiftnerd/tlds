import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarPlus, Radio } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useQuery } from '../hooks/useQuery';
import { useSite } from '../services/site';
import { deleteMeeting, liveMeetingsQuery, pastMeetingsQuery, scheduleMeeting, startMeetingNow, upcomingMeetingsQuery, updateMeeting } from '../services/meetings';
import { ErrorNote, ListSkeleton, PageHead } from '../components/common/States';
import MeetingRow from '../components/meetings/MeetingRow';
import Modal from '../components/common/Modal';
import PhotoPicker, { shrinkImage } from '../components/common/PhotoPicker';
import { toDate } from '../utils/format';
import { explainError, withTimeout } from '../utils/errors';

const pad = (n) => String(n).padStart(2, '0');
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeStr = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const EMPTY = { program: '', title: '', description: '', date: '', time: '', duration: '', moderated: true, repeatWeeks: 1 };
const OTHER = '__other';

function MeetingForm({ existing, onClose }) {
  const { profile } = useAuth();
  const toast = useToast();
  const at = existing ? toDate(existing.scheduledFor) : null;
  const { programs } = useSite();
  const [f, setF] = useState(existing ? {
    program: existing.program || '', title: existing.program && existing.title === existing.program ? '' : existing.title || '', description: existing.description || '', date: at ? dateStr(at) : '', time: at ? timeStr(at) : '',
    duration: existing.duration || '', moderated: existing.speakingMode !== 'open', repeatWeeks: 1,
  } : EMPTY);
  const [flyer, setFlyer] = useState(existing?.flyer || null); // File | {url} | null
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const when = new Date(`${f.date}T${f.time}`);
    if (Number.isNaN(when.getTime())) { toast('Please choose a valid date and time.', 'error'); return; }
    if (!existing && when.getTime() < Date.now() - 60000) { toast('That time has already passed. Use "Start now" for a meeting right away.', 'error'); return; }
    setBusy(true);
    if (!f.program && !f.title.trim()) { toast('Choose the program, or type a title.', 'error'); return; }
    const data = { program: f.program, title: f.title.trim() || f.program, description: f.description.trim(), duration: f.duration.trim(), when, speakingMode: f.moderated ? 'moderated' : 'open' };
    // undefined = keep the saved flyer; a File = new flyer; null = remove it.
    const newFlyer = flyer instanceof Blob ? await shrinkImage(flyer) : flyer ? undefined : (existing?.flyer ? null : undefined);
    const limit = newFlyer ? 5 * 60 * 1000 : 45000;
    try {
      if (existing) await withTimeout(updateMeeting(existing.id, { ...data, flyer: newFlyer }, existing), limit);
      else await withTimeout(scheduleMeeting(profile, { ...data, repeatWeeks: f.repeatWeeks, flyer: newFlyer || null }), limit);
      toast(existing ? 'Meeting updated.' : Number(f.repeatWeeks) > 1 ? `${f.repeatWeeks} weekly meetings scheduled.` : 'Meeting scheduled.', 'success');
      onClose();
    } catch (e) { console.error(e); toast(`${existing ? 'Could not save the meeting.' : 'Could not schedule the meeting.'} ${explainError(e)}`, 'error'); setBusy(false); }
  };

  return (
    <Modal title={existing ? 'Edit meeting' : 'Schedule a meeting'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>Program
          <select value={f.program || OTHER} onChange={(e) => setF({ ...f, program: e.target.value === OTHER ? '' : e.target.value })}>
            {programs.map((p) => <option key={p.name} value={p.name}>{p.name}{p.when ? ` (${p.when})` : ''}</option>)}
            {f.program && !programs.some((p) => p.name === f.program) && <option value={f.program}>{f.program}</option>}
            <option value={OTHER}>Other meeting</option>
          </select>
        </label>
        <label>{f.program ? 'Message title (optional, can be added later)' : 'Title'}<input required={!f.program} maxLength={150} value={f.title} onChange={set('title')} placeholder={f.program ? 'e.g. The Power of Grace' : 'e.g. Special service, Bible Study'} /></label>
        <label>Description<textarea rows={3} maxLength={2000} value={f.description} onChange={set('description')} placeholder="Topic, speaker, what to prepare" /></label>
        <PhotoPicker label="Meeting flyer (optional)" hint="Tap to add the meeting flyer" value={flyer} onChange={setFlyer} />
        <div className="two"><label>Date<input type="date" required value={f.date} onChange={set('date')} /></label>
          <label>Time<input type="time" required value={f.time} onChange={set('time')} /></label></div>
        <div className="two">
          <label>Expected duration<input value={f.duration} onChange={set('duration')} placeholder="e.g. 1 hour 30 min" /></label>
          {!existing && (
            <label>Repeat
              <select value={f.repeatWeeks} onChange={set('repeatWeeks')}>
                <option value={1}>Does not repeat</option>
                {[4, 8, 12, 26].map((n) => <option key={n} value={n}>Weekly, {n} weeks</option>)}
              </select>
            </label>
          )}
        </div>
        <label className="check"><input type="checkbox" checked={f.moderated} onChange={set('moderated')} /> Moderated: only people the host allows can speak</label>
        <button className="btn primary" disabled={busy}>{busy ? (flyer instanceof Blob ? 'Uploading flyer…' : 'Saving…') : existing ? 'Save changes' : 'Schedule meeting'}</button>
      </form>
    </Modal>
  );
}

function StartDialog({ onClose }) {
  const { profile } = useAuth();
  const { programs } = useSite();
  const toast = useToast();
  const nav = useNavigate();
  const [title, setTitle] = useState('');
  const [other, setOther] = useState(false);
  const [busy, setBusy] = useState('');
  const start = async (program) => {
    if (!program && !title.trim()) { toast('Type a name for the meeting.', 'error'); return; }
    setBusy(program || OTHER);
    try { nav(`/meetings/${await withTimeout(startMeetingNow(profile, { program, title: title.trim() }), 45000)}`); }
    catch (e) { console.error(e); toast(`Could not start a meeting. ${explainError(e)}`, 'error'); setBusy(''); }
  };
  return (
    <Modal title="Start a meeting" onClose={onClose}>
      <div className="form">
        <p className="muted small">Pick the program. Members see its name on the alert, and the recording is saved under it.</p>
        <div className="program-picks">
          {programs.map((p) => (
            <button key={p.name} type="button" className="program-pick" disabled={!!busy} onClick={() => start(p.name)}>
              <strong>{busy === p.name ? 'Starting…' : p.name}</strong>{p.when && <small>{p.when}</small>}
            </button>
          ))}
          <button type="button" className={`program-pick other ${other ? 'on' : ''}`} disabled={!!busy} onClick={() => setOther(true)}><strong>Other meeting</strong><small>Type its name</small></button>
        </div>
        <label>{other ? 'Meeting name' : 'Message title (optional, you can add it later)'}<input maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={other ? 'e.g. Special thanksgiving service' : 'e.g. The Power of Grace'} autoFocus={other} /></label>
        {other && <button className="btn primary" disabled={!!busy} onClick={() => start('')}>{busy ? 'Starting…' : 'Start meeting'}</button>}
      </div>
    </Modal>
  );
}

function CancelDialog({ m, upcoming, onClose }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const series = m.seriesId ? upcoming.filter((x) => x.seriesId === m.seriesId && toDate(x.scheduledFor) >= toDate(m.scheduledFor)) : [];
  const run = async (list) => {
    setBusy(true);
    try { await Promise.all(list.map((x) => deleteMeeting(x.id, x))); toast(list.length > 1 ? `${list.length} meetings cancelled.` : 'Meeting cancelled.'); onClose(); }
    catch { toast('Could not cancel.', 'error'); setBusy(false); }
  };
  return (
    <Modal title="Cancel meeting" onClose={onClose}>
      <p>Cancel &ldquo;{m.title}&rdquo;? Members will no longer see it.</p>
      <div className="row gap wrap dialog-actions">
        <button className="btn primary" disabled={busy} onClick={() => run([m])}>Cancel this meeting</button>
        {series.length > 1 && <button className="btn" disabled={busy} onClick={() => run(series)}>Cancel this and the next {series.length - 1}</button>}
        <button className="btn ghost" onClick={onClose}>Keep it</button>
      </div>
    </Modal>
  );
}

export default function Meetings() {
  const { canHost } = useAuth();
  const live = useQuery(liveMeetingsQuery, []);
  const upcoming = useQuery(() => upcomingMeetingsQuery(), []);
  const past = useQuery(() => pastMeetingsQuery(), []);
  const [form, setForm] = useState(null); // null | {} new | meeting
  const [cancelling, setCancelling] = useState(null);
  const [starting, setStarting] = useState(false);

  return (
    <div className="page">
      <PageHead title="Meetings" sub="Join live sessions and see what is coming up.">
        {canHost && <>
          <button className="btn" onClick={() => setForm({})}><CalendarPlus size={16} /> Schedule</button>
          <button className="btn primary" onClick={() => setStarting(true)}><Radio size={16} /> Start now</button>
        </>}
      </PageHead>
      <ErrorNote error={live.error || upcoming.error || past.error} onRetry={() => { live.retry(); upcoming.retry(); past.retry(); }} />
      {live.data.length > 0 && <section><h2 className="sec">Live now</h2><ul className="rows">{live.data.map((m) => <MeetingRow key={m.id} m={m} />)}</ul></section>}
      <section>
        <h2 className="sec">Upcoming</h2>
        {upcoming.loading ? <ListSkeleton /> : upcoming.data.length ? <ul className="rows">{upcoming.data.map((m) => <MeetingRow key={m.id} m={m} onCancel={setCancelling} onEdit={setForm} />)}</ul> : <p className="muted">No upcoming meetings.</p>}
      </section>
      <section>
        <h2 className="sec">Recent</h2>
        {past.loading ? <ListSkeleton rows={2} /> : past.data.length ? <ul className="rows">{past.data.map((m) => <MeetingRow key={m.id} m={m} />)}</ul> : <p className="muted">Past meetings will appear here.</p>}
      </section>

      {form && <MeetingForm existing={form.id ? form : null} onClose={() => setForm(null)} />}
      {starting && <StartDialog onClose={() => setStarting(false)} />}
      {cancelling && <CancelDialog m={cancelling} upcoming={upcoming.data} onClose={() => setCancelling(null)} />}
    </div>
  );
}
