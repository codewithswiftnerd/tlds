import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { saveSite, useSite } from '../services/site';
import { PageHead } from '../components/common/States';
import JoinLinks from '../components/common/JoinLinks';

function Editor({ about, onClose }) {
  const { profile } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ intro: about.intro || '', sections: about.sections.map((s) => ({ ...s })) });
  const [busy, setBusy] = useState(false);
  const setSec = (i, k, v) => setF({ ...f, sections: f.sections.map((s, j) => (j === i ? { ...s, [k]: v } : s)) });
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    const sections = f.sections.map((s) => ({ title: s.title.trim(), body: s.body.trim() })).filter((s) => s.title || s.body);
    try { await saveSite(profile, { about: { intro: f.intro.trim(), sections } }); toast('About page saved.', 'success'); onClose(); }
    catch { toast('Could not save. Please try again.', 'error'); setBusy(false); }
  };
  return (
    <form className="form card-block" onSubmit={save}>
      <label>Opening words<textarea rows={3} maxLength={1500} value={f.intro} onChange={(e) => setF({ ...f, intro: e.target.value })} /></label>
      {f.sections.map((s, i) => (
        <fieldset key={i} className="about-edit">
          <div className="row gap">
            <input aria-label="Section title" placeholder="Title, e.g. Kingdom Trust Foundation" maxLength={120} value={s.title} onChange={(e) => setSec(i, 'title', e.target.value)} />
            <button type="button" className="icon-btn danger-text" aria-label="Remove this part" title="Remove" onClick={() => setF({ ...f, sections: f.sections.filter((_, j) => j !== i) })}><Trash2 size={16} /></button>
          </div>
          <textarea aria-label="Section text" rows={5} maxLength={6000} value={s.body} onChange={(e) => setSec(i, 'body', e.target.value)} placeholder="What people should know about this" />
        </fieldset>
      ))}
      <button type="button" className="btn ghost sm" onClick={() => setF({ ...f, sections: [...f.sections, { title: '', body: '' }] })}><Plus size={15} /> Add a part</button>
      <div className="row gap"><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn ghost" onClick={onClose}>Cancel</button></div>
    </form>
  );
}

export default function About() {
  const { isAdmin } = useAuth();
  const { about, programs } = useSite();
  const [editing, setEditing] = useState(false);
  const filled = about.sections.filter((s) => s.title || s.body);

  return (
    <div className="page narrow">
      <PageHead title="About us" sub={about.intro}>
        {isAdmin && !editing && <button className="btn" onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>}
      </PageHead>
      {editing ? <Editor about={about} onClose={() => setEditing(false)} /> : (
        <div className="about">
          {filled.map((s, i) => (
            <section key={i} className="about-part">
              {s.title && <h2>{s.title}</h2>}
              {s.body ? s.body.split(/\n{2,}/).map((p, j) => <p key={j}>{p}</p>) : <p className="muted">{isAdmin ? 'Tap Edit to write about this.' : 'More about this soon.'}</p>}
            </section>
          ))}
          <section className="about-part">
            <h2>Our meetings</h2>
            <ul className="about-meetings">
              {programs.map((p) => <li key={p.name}><strong>{p.name}</strong>{p.when && <span className="muted"> · {p.when}</span>}</li>)}
            </ul>
          </section>
          <JoinLinks />
        </div>
      )}
    </div>
  );
}
