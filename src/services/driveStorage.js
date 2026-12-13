import { auth } from './firebase';
import { DRIVE_SCRIPT_URL } from '../config';
import { DRIVE_API_KEY } from '../config.media';

/**
 * File storage on Google Drive, through the TLDS Google Apps Script (see google-apps-script/Code.gs).
 * Replaces Firebase Storage, which needs the paid Blaze plan.
 */
const ENDPOINT = String(import.meta.env.VITE_DRIVE_SCRIPT_URL || DRIVE_SCRIPT_URL || '').trim();
const CHUNK = 2 * 1024 * 1024; // 2 MB pieces: small enough to finish quickly on mobile data (must be a multiple of 256 KB)
const FATAL = new Set(['drive/not-configured', 'drive/unauthenticated', 'drive/forbidden', 'drive/too-large', 'drive/bad-type', 'drive/full', 'drive/bad-request', 'drive/expired']);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const err = (code, message) => Object.assign(new Error(message), { code });

export const driveConfigured = () => !!ENDPOINT;

const API_KEY = String(import.meta.env.VITE_DRIVE_API_KEY || DRIVE_API_KEY || '').trim();

/** Links for a Drive file: media for <audio>/<video>, image for <img>, view to open it in Drive, preview to embed Drive's player. */
export const driveLinks = (id) => ({
  media: `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`,
  image: `https://lh3.googleusercontent.com/d/${id}`,
  view: `https://drive.google.com/file/d/${id}/view`,
  preview: `https://drive.google.com/file/d/${id}/preview`,
});

/** The Drive file ID of a stored item, from its driveId or from a Drive link. */
export function driveIdOf(itemOrUrl) {
  if (!itemOrUrl) return '';
  if (typeof itemOrUrl === 'object' && itemOrUrl.driveId) return itemOrUrl.driveId;
  const url = typeof itemOrUrl === 'string' ? itemOrUrl : itemOrUrl.url || itemOrUrl.mediaUrl || '';
  if (!/drive\.google\.com|drive\.usercontent\.google\.com|googleapis\.com\/drive/.test(url)) return '';
  return url.match(/[?&]id=([\w-]+)/)?.[1] || url.match(/\/d\/([\w-]+)/)?.[1] || url.match(/\/files\/([\w-]+)/)?.[1] || '';
}

/**
 * The address the app should play a file from. Drive files go through the official Drive API when a key is set
 * (supports seeking and works inside the app's own player); everything else plays from its stored link.
 */
export function playUrl(itemOrUrl) {
  const id = driveIdOf(itemOrUrl);
  const fallback = typeof itemOrUrl === 'string' ? itemOrUrl : itemOrUrl?.url || itemOrUrl?.mediaUrl || '';
  if (id && API_KEY) return `https://www.googleapis.com/drive/v3/files/${id}?alt=media&key=${encodeURIComponent(API_KEY)}`;
  return fallback;
}
export const hasDriveApiKey = () => !!API_KEY;

async function call(body, timeoutMs = 90 * 1000) {
  if (ENDPOINT && !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(ENDPOINT)) throw err('drive/not-configured', 'The storage script link is wrong. It must look like https://script.google.com/macros/s/.../exec');
  if (!ENDPOINT) throw err('drive/not-configured', 'File storage is not set up yet: the script link is missing (src/config.js).');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // text/plain keeps this a "simple" request, so the browser does not send a CORS preflight Apps Script cannot answer.
    const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctrl.signal });
    let out;
    try { out = await res.json(); } catch { throw err('drive/error', `Storage script answered with status ${res.status}. Check that it is deployed with access for "Anyone".`); }
    if (!out.ok) throw err(out.code || 'drive/error', out.error || 'Upload failed.');
    return out;
  } catch (e) {
    if (e.name === 'AbortError') throw err('drive/timeout', 'The connection timed out.');
    if (e instanceof TypeError) throw err('drive/network', 'No connection to the storage server.');
    throw e;
  } finally { clearTimeout(t); }
}

/** Like call(), but reports upload progress of the request (0-1), so the bar moves while a piece is sending. */
function callWithProgress(body, onSent, timeoutMs) {
  if (!ENDPOINT) return Promise.reject(err('drive/not-configured', 'File storage is not set up yet.'));
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', ENDPOINT);
    x.setRequestHeader('Content-Type', 'text/plain;charset=utf-8');
    x.timeout = timeoutMs;
    x.upload.onprogress = (e) => { if (e.lengthComputable) onSent?.(e.loaded / e.total); };
    x.onload = () => {
      let out;
      try { out = JSON.parse(x.responseText); } catch { reject(err('drive/error', `Storage script answered with status ${x.status}.`)); return; }
      if (!out.ok) reject(err(out.code || 'drive/error', out.error || 'Upload failed.')); else resolve(out);
    };
    x.onerror = () => reject(err('drive/network', 'No connection to the storage server.'));
    x.ontimeout = () => reject(err('drive/timeout', 'The connection timed out.'));
    x.send(JSON.stringify(body));
  });
}

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

/**
 * Uploads a file or Blob to Drive in 2 MB pieces, resuming after dropped connections.
 * kind: 'recording' | 'music' | 'testimony' | 'announcement'
 * Resolves to { id, url } where url is the playable/viewable link.
 */
export async function uploadToDrive(blob, { kind, name, mimeType, meetingId, onProgress, link = 'media' }) {
  if (!auth.currentUser) throw err('drive/unauthenticated', 'Please sign in again.');
  const size = blob.size;
  const type = mimeType || blob.type || 'application/octet-stream';
  const idToken = await auth.currentUser.getIdToken();
  const { uploadId } = await call({ action: 'start', idToken, kind, name, mimeType: type, size, meetingId: meetingId || null });

  let offset = 0;
  let fails = 0;
  onProgress?.(0);
  for (;;) {
    try {
      const piece = blob.slice(offset, Math.min(size, offset + CHUNK));
      const start = offset;
      const r = await callWithProgress({ action: 'chunk', uploadId, offset, data: await toBase64(piece) },
        (f) => onProgress?.(Math.min(99, Math.floor(((start + f * piece.size * 0.97) / size) * 100))), 5 * 60 * 1000);
      fails = 0;
      if (r.done) { onProgress?.(100); return { id: r.id, url: driveLinks(r.id)[link] }; }
      offset = r.next;
      onProgress?.(Math.min(99, Math.round((offset / size) * 100)));
    } catch (e) {
      fails += 1;
      if (FATAL.has(e.code) || fails > 6) throw e;
      await wait([2000, 5000, 10000, 20000, 30000, 60000][fails - 1]);
      // Ask Drive how much actually arrived, then carry on from there.
      const s = await call({ action: 'status', uploadId }).catch(() => null);
      if (s?.done) { onProgress?.(100); return { id: s.id, url: driveLinks(s.id)[link] }; }
      if (s) offset = s.next;
    }
  }
}

/** Deletes a Drive file the app uploaded (only the uploader or an admin may). A missing file is fine. */
export async function deleteFromDrive(id) {
  if (!id || !auth.currentUser) return;
  const idToken = await auth.currentUser.getIdToken();
  await call({ action: 'delete', idToken, fileId: id });
}

/** Plain-words reason for a failed upload. */
export function driveErrorMessage(e) {
  switch (e?.code) {
    case 'drive/not-configured': return `${e.message} An admin needs to finish the Google Drive setup.`;
    case 'drive/forbidden': return e.message || 'Your account is not allowed to upload this.';
    case 'drive/unauthenticated': return 'Your login has expired. Please sign out and sign in again.';
    case 'drive/full': return 'The Google Drive used for storage is full. Tell an admin.';
    case 'drive/too-large': case 'drive/bad-type': return e.message;
    case 'drive/network': case 'drive/timeout': return 'The connection dropped during the upload. Check your internet and try again.';
    default: return e?.message || 'Upload failed.';
  }
}
