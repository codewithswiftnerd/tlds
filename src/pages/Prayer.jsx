import { useState } from 'react';
import { Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useQuery } from '../hooks/useQuery';
import { myPrayerQuery, sendPrayerRequest } from '../services/prayer';
import { PageHead } from '../components/common/States';
import PrayerList from '../components/prayer/PrayerList';
import { fmtDate } from '../utils/format';

export default function Prayer() {
  const { profile, isAdmin } = useAuth();
  const toast = useToast();
  const mine = useQuery(() => myPrayerQuery(profile.uid), [profile.uid]);
  const [f, setF] = useState({ text: '', contact: profile.phone || '' });
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(isAdmin ? 'all' : 'send');

  const submit = async (e) => {
    e.preventDefault();
    if (!f.text.trim()) return;
    setBusy(true);
    try {
      await sendPrayerRequest(profile, { text: f.text.trim(), contact: f.contact.trim() });
      setF({ ...f, text: '' });
      toast('Your request has been sent. We are praying with you.', 'success');
    } catch { toast('Could not send your request. Check your connection and try again.', 'error'); }
    setBusy(false);
  };

  return (
    <div className="page narrow">
      <PageHead title="Prayer requests" sub="Tell us what you would like us to pray about." />
      {isAdmin && (
        <div className="seg" role="tablist" aria-label="Prayer requests">
          <button role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Requests received</button>
          <button role="tab" aria-selected={tab === 'send'} className={tab === 'send' ? 'on' : ''} onClick={() => setTab('send')}>Send a request</button>
        </div>
      )}
      {tab === 'all' && isAdmin ? <PrayerList /> : (
        <>
          <form className="form card-block" onSubmit={submit}>
            <p className="private-note"><Lock size={15} /> Only the church admins can read your request. It is never shown on the site.</p>
            <label>Your request<textarea required rows={6} maxLength={4000} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder="Write as much or as little as you like" /></label>
            <label>Phone number (optional)<input value={f.contact} maxLength={120} onChange={(e) => setF({ ...f, contact: e.target.value })} placeholder="If you would like someone to call you" /></label>
            <button className="btn primary" disabled={busy || !f.text.trim()}>{busy ? 'Sending…' : 'Send prayer request'}</button>
          </form>
          {mine.data.length > 0 && (
            <>
              <h2 className="sec">Your requests</h2>
              <ul className="prayer-list">
                {mine.data.map((p) => (
                  <li key={p.id} className="prayer-item">
                    <span className="muted small">{fmtDate(p.createdAt)} · {p.status === 'prayed' ? 'Prayed for' : 'Received'}</span>
                    <p className="prayer-text clamp">{p.text}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
