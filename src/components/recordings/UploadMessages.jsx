import { useState } from 'react';
import { Upload } from 'lucide-react';
import Modal from '../common/Modal';
import { useToast } from '../../context/ToastContext';
import { uploadMessage } from '../../services/recordings';
import { explainError } from '../../utils/errors';
import { useSite } from '../../services/site';

const MAX = 2 * 1024 * 1024 * 1024;
const today = () => new Date().toISOString().slice(0, 10);
const nameOf = (f) => f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();

/** Upload one or many teachings (audio or video files, e.g. saved from Telegram) to the Messages library. */
export default function UploadMessages({ profile, onClose }) {
  const toast = useToast();
  const [files, setFiles] = useState([]);
  const [title, setTitle] = useState('');
  const [speaker, setSpeaker] = useState('');
  const [program, setProgram] = useState('');
  const { programs } = useSite();
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null); // { index, progress, done: [], failed: [] }
  const [err, setErr] = useState('');

  const pick = (e) => {
    const list = [...(e.target.files || [])].filter((f) => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|aac|ogg|oga|opus|wav|mp4|webm|mov)$/i.test(f.name));
    e.target.value = '';
    if (list.some((f) => f.size > MAX)) { setErr('One of the files is larger than 2 GB.'); return; }
    setErr(''); setFiles(list);
    if (list.length === 1 && !title) setTitle(nameOf(list[0]));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!files.length) { setErr('Choose at least one audio or video file.'); return; }
    setBusy(true); setErr('');
    const done = [], failed = [];
    for (let i = 0; i < files.length; i += 1) {
      const f = files[i];
      setStatus({ index: i, progress: 0, done, failed });
      try {
        await uploadMessage(profile, {
          file: f,
          title: files.length === 1 ? title.trim() : nameOf(f),
          speaker: speaker.trim(),
          date: files.length === 1 ? date : null, // several files: each keeps its own file date
          description: description.trim(),
          program,
        }, (p) => setStatus({ index: i, progress: p, done, failed }));
        done.push(f.name);
      } catch (x) {
        console.error(x);
        failed.push(`${f.name}: ${explainError(x)}`);
      }
    }
    setBusy(false);
    setStatus({ index: files.length, progress: 100, done, failed });
    if (!failed.length) { toast(done.length === 1 ? 'Message added to the library.' : `${done.length} messages added to the library.`, 'success'); onClose(); }
    else setErr(`${done.length} uploaded, ${failed.length} failed:\n${failed.join('\n')}`);
  };

  const total = files.reduce((n, f) => n + f.size, 0);
  return (
    <Modal title="Upload messages" onClose={busy ? () => {} : onClose}>
      <form className="form" onSubmit={submit}>
        <p className="muted small">Add teachings saved on this phone or computer, like audio you saved from Telegram. You can pick several files at once.</p>
        <label className="file-pick">
          <Upload size={18} />
          <span>{files.length ? `${files.length} file${files.length > 1 ? 's' : ''} chosen (${Math.round(total / 1048576)} MB)` : 'Choose audio or video files'}</span>
          <input type="file" accept="audio/*,video/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.mp4" multiple onChange={pick} disabled={busy} />
        </label>
        {files.length > 1 && <ul className="file-list small">{files.map((f) => <li key={f.name + f.size}>{nameOf(f)}</li>)}</ul>}
        {files.length <= 1 && <label>Title<input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Walking in the Spirit (Part 2)" disabled={busy} /></label>}
        <label>Program (optional)
          <select value={program} onChange={(e) => setProgram(e.target.value)} disabled={busy}>
            <option value="">None</option>
            {programs.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
          </select>
        </label>
        <label>Speaker<input maxLength={120} value={speaker} onChange={(e) => setSpeaker(e.target.value)} placeholder="e.g. Pastor David Okon" disabled={busy} /></label>
        {files.length <= 1 && <label>Date preached<input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} disabled={busy} /></label>}
        <label>Description (optional)<textarea rows={3} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Scripture, topic, series…" disabled={busy} /></label>
        {status && busy && (
          <div>
            <p className="small">Uploading {status.index + 1} of {files.length}: {nameOf(files[status.index] || { name: '' })} · {status.progress}%</p>
            <div className="progress"><i style={{ width: `${status.progress}%` }} /></div>
            <p className="muted small">Keep this page open until it finishes.</p>
          </div>
        )}
        {err && <p className="error-note" role="alert" style={{ whiteSpace: 'pre-line' }}>{err}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Uploading…' : files.length > 1 ? `Upload ${files.length} messages` : 'Upload message'}</button>
      </form>
    </Modal>
  );
}
