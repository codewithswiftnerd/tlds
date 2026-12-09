import { addDoc, collection, deleteDoc, doc, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { deleteFromDrive, uploadToDrive } from './driveStorage';
import { db, storage } from './firebase';

export const libraryQuery = () => query(collection(db, 'musicTracks'), orderBy('createdAt', 'desc'));

/**
 * Turns common "share" links into direct audio links and tidies what was pasted.
 * - Google Drive "file/d/ID/view" or "open?id=ID" links -> direct download link
 * - Dropbox "?dl=0" links -> "?raw=1"
 * - http:// -> https:// (the database only accepts https links)
 */
export function normalizeAudioUrl(raw) {
  let s = String(raw || '').trim();
  // People often copy a link along with extra text (e.g. from WhatsApp). Keep only the first link.
  const m = s.match(/https?:\/\/\S+/i);
  if (m) s = m[0];
  if (!s) return '';
  if (/^www\./i.test(s)) s = `https://${s}`;
  s = s.replace(/^http:\/\//i, 'https://');
  let u;
  try { u = new URL(s); } catch { return s; }
  const host = u.hostname.replace(/^www\./, '');
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    const id = u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] || u.searchParams.get('id');
    if (id) return `https://drive.google.com/uc?export=download&id=${id}`;
  }
  if (host === 'dropbox.com' || host.endsWith('.dropbox.com')) {
    u.searchParams.delete('dl');
    u.searchParams.set('raw', '1');
    return u.toString();
  }
  return u.toString();
}

/** A sensible song title from a link, e.g. ".../Amazing_Grace.mp3" -> "Amazing Grace". */
export function titleFromUrl(url) {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split('/').pop() || '');
    if (!/\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm)$/i.test(last)) return '';
    return last.replace(/\.[^.]+$/, '').replace(/[_+]+/g, ' ').trim();
  } catch { return ''; }
}

/**
 * Confirms a web link really is a playable audio file (not a YouTube / Spotify page).
 * Rejects with Error('unplayable') or Error('timeout').
 */
export function checkAudioUrl(url) {
  return new Promise((resolve, reject) => {
    const a = new Audio();
    let done = false;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      clearTimeout(t);
      a.onloadedmetadata = null; a.oncanplay = null; a.onerror = null;
      // Stop the test download so it does not keep using data.
      a.removeAttribute('src'); a.load();
      fn(v);
    };
    const t = setTimeout(() => finish(reject, new Error('timeout')), 25000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => finish(resolve, a.duration);
    a.oncanplay = () => finish(resolve, a.duration);
    a.onerror = () => finish(reject, new Error('unplayable'));
    a.src = url;
    a.load(); // some phones (iPhone) only start loading when asked to
  });
}

export async function addTrack(profile, { title, file, url }, onProgress) {
  const base = { title, addedBy: profile.uid, addedByName: profile.name, createdAt: serverTimestamp() };
  if (file) {
    const up = await uploadToDrive(file, { kind: 'music', name: file.name, mimeType: file.type, onProgress });
    try { await addDoc(collection(db, 'musicTracks'), { ...base, url: up.url, driveId: up.id, source: 'upload' }); }
    catch (e) { await deleteFromDrive(up.id).catch(() => {}); throw e; }
    return;
  }
  await addDoc(collection(db, 'musicTracks'), { ...base, url, source: 'link' });
}

export async function deleteTrack(t) {
  if (t.driveId) await deleteFromDrive(t.driveId).catch((e) => console.warn('Could not delete the Drive file', e));
  if (t.storagePath) await deleteObject(ref(storage, t.storagePath)).catch(() => {});
  await deleteDoc(doc(db, 'musicTracks', t.id));
}

/** The shared "what is playing" record for a meeting. Everyone plays it locally, kept in step by time. */
export const writeMusicState = (meetingId, uid, data) =>
  setDoc(doc(db, 'meetings', meetingId, 'music', 'state'), {
    trackId: null, title: '', url: '', playing: false, position: 0, startedAtMs: 0, loop: false,
    ...data, updatedBy: uid, updatedAt: serverTimestamp(),
  });
