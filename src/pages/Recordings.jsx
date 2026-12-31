import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { PlayCircle, Search, Upload } from 'lucide-react';
import UploadMessages from '../components/recordings/UploadMessages';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useQuery } from '../hooks/useQuery';
import { db } from '../services/firebase';
import { deleteRecording, recordingsQuery, updateRecording } from '../services/recordings';
import { Empty, ErrorNote, ListSkeleton, PageHead } from '../components/common/States';
import RecordingRow from '../components/recordings/RecordingRow';
import PlayerModal, { isVideoRec } from '../components/recordings/PlayerModal';
import Modal from '../components/common/Modal';
import { toDate } from '../utils/format';
import { useSite } from '../services/site';

const PAGE = 30;

function EditRecording({ rec, onClose }) {
  const toast = useToast();
  const { programs } = useSite();
  const [f, setF] = useState({ program: rec.program || '', meetingTitle: rec.meetingTitle || '', description: rec.description || '' });
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await updateRecording(rec.id, { program: f.program, meetingTitle: f.meetingTitle.trim() || f.program || 'Recording', description: f.description.trim() }); toast('Recording updated.', 'success'); onClose(); }
    catch { toast('Could not save the changes.', 'error'); setBusy(false); }
  };
  return (
    <Modal title="Edit recording" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Program
          <select value={f.program} onChange={(e) => setF({ ...f, program: e.target.value })}>
            <option value="">None</option>
            {programs.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
            {f.program && !programs.some((p) => p.name === f.program) && <option value={f.program}>{f.program}</option>}
          </select>
        </label>
        <label>Message title<input required maxLength={200} value={f.meetingTitle} onChange={(e) => setF({ ...f, meetingTitle: e.target.value })} /></label>
        <label>Description<textarea rows={5} maxLength={4000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Speaker, scripture passages, topics…" /></label>
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  );
}

export default function Recordings() {
  const { isAdmin, canHost, profile } = useAuth();
  const toast = useToast();
  const { data, loading, error } = useQuery(() => recordingsQuery(), []);
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const [prog, setProg] = useState('all');
  const { programs } = useSite();
  const [sort, setSort] = useState('new');
  const [shown, setShown] = useState(PAGE);
  const [playing, setPlaying] = useState(null);
  const [editing, setEditing] = useState(null);
  const [tab, setTab] = useState('meetings'); // 'meetings' | 'messages'
  const [uploading, setUploading] = useState(false);
  const isMsg = (r) => r.category === 'message';
  const canDl = (r) => canHost || isMsg(r); // every member may download messages

  // Deep link: /recordings?play=<id> (from notifications and shared links).
  const playId = params.get('play');
  useEffect(() => {
    if (!playId || playing?.id === playId) return;
    const found = data.find((r) => r.id === playId);
    if (found) { setPlaying(found); setTab(isMsg(found) ? 'messages' : 'meetings'); return; }
    if (!loading) getDoc(doc(db, 'recordings', playId)).then((s) => { if (s.exists()) setPlaying({ id: s.id, ...s.data() }); else toast('That recording is no longer available.', 'error'); }).catch(() => {});
  }, [playId, data, loading]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (r) => { setPlaying(r); setParams({ play: r.id }, { replace: true }); };
  const close = () => { setPlaying(null); setParams({}, { replace: true }); };

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data
      .filter((r) => (tab === 'messages') === isMsg(r))
      .filter((r) => (type === 'all' || (type === 'video') === isVideoRec(r)))
      .filter((r) => prog === 'all' || (prog === 'none' ? !r.program : r.program === prog))
      .filter((r) => !s || `${r.program || ''} ${r.meetingTitle} ${r.hostName || ''} ${r.description || ''} ${toDate(r.createdAt)?.toLocaleDateString([], { month: 'long', year: 'numeric' }) || ''}`.toLowerCase().includes(s))
      .sort((a, b) => (sort === 'title' ? (a.meetingTitle || '').localeCompare(b.meetingTitle || '')
        : ((toDate(a.createdAt)?.getTime() || 0) - (toDate(b.createdAt)?.getTime() || 0)) * (sort === 'old' ? 1 : -1)));
  }, [data, q, type, sort, tab, prog]);
  useEffect(() => setShown(PAGE), [q, type, sort, tab, prog]);

  const remove = async (r) => {
    if (!window.confirm(`Delete "${r.meetingTitle}" permanently? The file will be removed too.`)) return;
    try { await deleteRecording(r); toast('Recording deleted.'); } catch { toast('Could not delete the recording.', 'error'); }
  };

  return (
    <div className="page narrow">
      <PageHead title="Recordings" sub="Listen again to past meetings and teachings." />
      <div className="tabs-row">
        <div className="seg" role="tablist" aria-label="Library">
          <button role="tab" aria-selected={tab === 'meetings'} className={tab === 'meetings' ? 'on' : ''} onClick={() => setTab('meetings')}>Meetings</button>
          <button role="tab" aria-selected={tab === 'messages'} className={tab === 'messages' ? 'on' : ''} onClick={() => setTab('messages')}>Messages</button>
        </div>
        {tab === 'messages' && canHost && <button className="btn primary sm" onClick={() => setUploading(true)}><Upload size={15} /> Upload messages</button>}
      </div>
      <div className="toolbar">
        <label className="search"><Search size={16} /><input type="search" placeholder="Search by title, speaker or month" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search recordings" /></label>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Media type"><option value="all">All media</option><option value="audio">Audio</option><option value="video">Video</option></select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="new">Newest</option><option value="old">Oldest</option><option value="title">Title</option></select>
      </div>
      {(() => {
        const used = [...new Set([...programs.map((p) => p.name), ...data.filter((r) => (tab === 'messages') === isMsg(r)).map((r) => r.program).filter(Boolean)])];
        return used.length > 0 && (
          <div className="chips scroll program-chips" role="tablist" aria-label="Program">
            <button role="tab" aria-selected={prog === 'all'} className={`chip ${prog === 'all' ? 'on' : ''}`} onClick={() => setProg('all')}>All</button>
            {used.map((p) => <button key={p} role="tab" aria-selected={prog === p} className={`chip ${prog === p ? 'on' : ''}`} onClick={() => setProg(p)}>{p}</button>)}
          </div>
        );
      })()}
      <ErrorNote error={error} />
      {loading ? <ListSkeleton rows={5} /> : list.length ? (
        <>
          <ul className="rows">{list.slice(0, shown).map((r) => <RecordingRow key={r.id} r={r} onPlay={open} canDownload={canDl(r)} onEdit={isAdmin ? setEditing : null} onDelete={isAdmin ? remove : null} />)}</ul>
          {list.length > shown && <button className="btn" onClick={() => setShown((n) => n + PAGE)}>Show more ({list.length - shown} left)</button>}
        </>
      ) : <Empty icon={PlayCircle} title={q || type !== 'all' || prog !== 'all' ? 'No matches' : tab === 'messages' ? 'No messages yet' : 'No recordings yet'} text={q || type !== 'all' || prog !== 'all' ? 'Try a different search or filter.' : tab === 'messages' ? (canHost ? 'Upload teachings saved from Telegram with "Upload messages".' : 'Teachings will appear here once they are uploaded.') : 'Meeting recordings will appear here once a host records one.'} />}
      {playing && <PlayerModal rec={playing} onClose={close} canDownload={canDl(playing)} />}
      {uploading && <UploadMessages profile={profile} onClose={() => setUploading(false)} />}
      {editing && <EditRecording rec={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
