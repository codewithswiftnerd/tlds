import { Check, Trash2, Undo2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useQuery } from '../../hooks/useQuery';
import { allPrayerQuery, deletePrayerRequest, markPrayed } from '../../services/prayer';
import { ErrorNote, ListSkeleton } from '../common/States';
import { fmtDateTime } from '../../utils/format';

/** Admin view of every prayer request. Members never see this list. */
export default function PrayerList() {
  const { profile } = useAuth();
  const toast = useToast();
  const { data, loading, error, retry } = useQuery(allPrayerQuery, []);
  const run = (fn, ok) => fn().then(() => ok && toast(ok, 'success')).catch(() => toast('That did not work. Please try again.', 'error'));
  const fresh = data.filter((p) => p.status !== 'prayed');
  const done = data.filter((p) => p.status === 'prayed');

  const item = (p) => (
    <li key={p.id} className={`prayer-item ${p.status === 'prayed' ? 'done' : ''}`}>
      <div className="prayer-meta">
        <strong>{p.authorName || 'A member'}</strong>
        <span className="muted small">{fmtDateTime(p.createdAt)}{p.contact ? ` · ${p.contact}` : ''}</span>
      </div>
      <p className="prayer-text">{p.text}</p>
      <div className="row gap wrap">
        {p.status === 'prayed'
          ? <><span className="muted small">Prayed{p.handledBy ? ` by ${p.handledBy}` : ''}</span><button className="btn ghost sm" onClick={() => run(() => markPrayed(p.id, profile, false))}><Undo2 size={14} /> Move back</button></>
          : <button className="btn primary sm" onClick={() => run(() => markPrayed(p.id, profile), 'Marked as prayed for.')}><Check size={14} /> Prayed for</button>}
        <button className="btn ghost sm danger-text" onClick={() => window.confirm('Delete this prayer request?') && run(() => deletePrayerRequest(p.id), 'Deleted.')}><Trash2 size={14} /> Delete</button>
      </div>
    </li>
  );

  return (
    <>
      <ErrorNote error={error} onRetry={retry} />
      <h2 className="sec">New ({fresh.length})</h2>
      {loading ? <ListSkeleton rows={2} /> : fresh.length ? <ul className="prayer-list">{fresh.map(item)}</ul> : <p className="muted">No new prayer requests.</p>}
      {done.length > 0 && <><h2 className="sec">Prayed for</h2><ul className="prayer-list">{done.map(item)}</ul></>}
    </>
  );
}
