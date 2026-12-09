import { useEffect, useRef, useState } from 'react';
import { ImagePlus, RefreshCw, Trash2 } from 'lucide-react';

/**
 * Big tap-to-add photo box with a preview (for meeting flyers and announcement pictures).
 * value: a File (new pick) | { url } (already saved) | null.  onChange gets a File or null.
 */
export default function PhotoPicker({ label = 'Flyer or photo (optional)', hint = 'Tap to add a flyer or photo', value, onChange }) {
  const input = useRef(null);
  const [preview, setPreview] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (value instanceof Blob) { const u = URL.createObjectURL(value); setPreview(u); return () => URL.revokeObjectURL(u); }
    setPreview(value?.url || '');
    return undefined;
  }, [value]);

  const pick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) { setErr('Please choose a picture (JPG, PNG or WebP).'); return; }
    if (f.size > 25 * 1024 * 1024) { setErr('That picture is larger than 25 MB.'); return; }
    setErr(''); onChange(f);
  };

  return (
    <div className="photo-field">
      <span className="photo-label">{label}</span>
      <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
      {preview ? (
        <div className="photo-preview">
          <img src={preview} alt="Selected flyer" />
          <div className="photo-actions">
            <button type="button" className="btn sm" onClick={() => input.current.click()}><RefreshCw size={14} /> Change</button>
            <button type="button" className="btn sm ghost danger-text" onClick={() => onChange(null)}><Trash2 size={14} /> Remove</button>
          </div>
        </div>
      ) : (
        <button type="button" className="photo-drop" onClick={() => input.current.click()}>
          <ImagePlus size={28} />
          <strong>{hint}</strong>
          <small>JPG, PNG or WebP. Big photos are shrunk automatically.</small>
        </button>
      )}
      {err && <p className="error-note" role="alert">{err}</p>}
    </div>
  );
}

/** Shrinks a phone photo to at most 1600 px on the long side as a JPEG, so it uploads fast and loads fast. */
export async function shrinkImage(file, max = 1600, quality = 0.85) {
  if (!(file instanceof Blob) || !file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) { bmp.close?.(); return file; }
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); // PNGs with transparency
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.jpg`, { type: 'image/jpeg' });
  } catch { return file; }
}
