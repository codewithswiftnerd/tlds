import { meetingLabel } from './meetings';
import { addDoc, collection, deleteDoc, doc, limit, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { deleteFromDrive, driveErrorMessage, uploadToDrive } from './driveStorage';
import { db, storage } from './firebase';
import { postFeed } from './feed';
import { removeRecording, putMeta } from './recordingStore';
import { explainError, withTimeout } from '../utils/errors';

export const recordingsQuery = (n) => query(collection(db, 'recordings'), orderBy('createdAt', 'desc'), ...(n ? [limit(n)] : []));

const extFor = (mime) => (mime.includes('mp4') ? (mime.startsWith('video') ? 'mp4' : 'm4a') : mime.includes('ogg') ? 'ogg' : 'webm');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const FATAL = ['drive/not-configured', 'drive/unauthenticated', 'drive/forbidden', 'drive/too-large', 'drive/bad-type', 'drive/full', 'drive/bad-request'];

/** Plain-words reason for a failed recording upload. */
export function uploadErrorMessage(e) {
  if (e?.code === 'drive/forbidden') return 'Upload refused: your account is not allowed to add recordings for this meeting.';
  if (e?.code?.startsWith('drive/')) return `Upload failed. ${driveErrorMessage(e)} The recording is still safe on this device.`;
  return `Upload failed. ${explainError(e)} The recording is still safe on this device.`;
}

/**
 * Uploads a finished recording (with automatic retries), writes its library entry, tells members, and only
 * then deletes the copy kept on this device. If the library write fails the uploaded files are removed again.
 * meta: { meetingId, meetingTitle, program, description, hostName, createdBy }
 */
export async function uploadRecording({ deviceId, blob, mimeType, durationSec, mediaType, poster, meta, profile }, onProgress) {
  const stamp = Date.now();
  const base = `${(meta.meetingTitle || 'recording').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'recording'} ${new Date(meta.startedAt || stamp).toISOString().slice(0, 16).replace('T', ' ')}`;
  let media = null, posterFile = null, lastErr = null;

  for (let attempt = 0; attempt < 3 && !media; attempt += 1) {
    if (attempt) await wait([0, 5000, 20000][attempt]);
    try { media = await uploadToDrive(blob, { kind: 'recording', name: `${base}.${extFor(mimeType)}`, mimeType, meetingId: meta.meetingId, onProgress }); }
    catch (e) {
      lastErr = e;
      if (FATAL.includes(e?.code)) break;
    }
  }
  if (!media) throw lastErr || new Error('upload failed');

  if (poster) { try { posterFile = await uploadToDrive(poster, { kind: 'recording', name: `${base}.jpg`, mimeType: 'image/jpeg', meetingId: meta.meetingId, link: 'image' }); } catch { posterFile = null; } }

  try {
    const added = await withTimeout(addDoc(collection(db, 'recordings'), {
      meetingId: meta.meetingId, meetingTitle: meta.meetingTitle || meta.program || 'Meeting recording', program: meta.program || '', description: meta.description || '',
      hostName: meta.hostName || profile.name, url: media.url, driveId: media.id, contentType: mimeType,
      posterUrl: posterFile?.url || null, posterDriveId: posterFile?.id || null,
      mediaType, durationSec, size: blob.size, recordedAt: meta.startedAt || stamp,
      createdBy: profile.uid, createdAt: serverTimestamp(),
    }), 45000);
    postFeed(profile, { type: 'recordings', title: `New recording: ${meetingLabel({ title: meta.meetingTitle, program: meta.program })}`, body: meta.hostName ? `Hosted by ${meta.hostName}` : '', link: `/recordings?play=${added.id}`, refId: added.id });
  } catch (e) {
    await deleteFromDrive(media.id).catch(() => {});
    if (posterFile) await deleteFromDrive(posterFile.id).catch(() => {});
    throw e;
  }
  if (deviceId) {
    await putMeta({ id: deviceId, ...meta, status: 'uploaded' }).catch(() => {});
    await removeRecording(deviceId).catch(() => {});
  }
}

/** Saves a copy to the device's Downloads folder (fallback when the upload keeps failing). */
export function saveToDevice(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export const fileNameFor = (title, mimeType, when = Date.now()) =>
  `${(title || 'recording').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'recording'}-${new Date(when).toISOString().slice(0, 10)}.${extFor(mimeType || 'audio/webm')}`;

/** Reads how long an audio/video file is (seconds), or 0 if the browser cannot tell. */
function mediaDuration(file) {
  return new Promise((resolve) => {
    const el = document.createElement(file.type.startsWith('video') ? 'video' : 'audio');
    const url = URL.createObjectURL(file);
    const done = (v) => { URL.revokeObjectURL(url); resolve(Number.isFinite(v) ? Math.round(v) : 0); };
    el.preload = 'metadata';
    el.onloadedmetadata = () => done(el.duration);
    el.onerror = () => done(0);
    setTimeout(() => done(0), 15000);
    el.src = url;
  });
}

/**
 * Adds a teaching ("message") to the library, e.g. one saved from Telegram. Saved to the Drive "Messages" folder,
 * shown under Recordings -> Messages, and downloadable by every member.
 */
const EXT_TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };

export async function uploadMessage(profile, { file, title, speaker, date, description, program = '' }, onProgress) {
  const type = file.type || EXT_TYPES[(file.name.split('.').pop() || '').toLowerCase()] || 'audio/mpeg';
  const durationSec = await mediaDuration(file);
  const up = await uploadToDrive(file, { kind: 'message', name: file.name, mimeType: type, onProgress });
  try {
    const added = await withTimeout(addDoc(collection(db, 'recordings'), {
      category: 'message', meetingId: 'library', program, meetingTitle: (title || file.name.replace(/\.[^.]+$/, '')).slice(0, 200),
      hostName: speaker || '', description: description || '', url: up.url, driveId: up.id, contentType: type,
      posterUrl: null, mediaType: type.startsWith('video') ? 'video' : 'audio', durationSec, size: file.size,
      recordedAt: date ? new Date(date).getTime() : (file.lastModified || Date.now()),
      createdBy: profile.uid, createdAt: serverTimestamp(),
    }), 45000);
    postFeed(profile, { type: 'recordings', title: `New message: ${title || file.name}`, body: speaker ? `By ${speaker}` : '', link: `/recordings?play=${added.id}`, refId: added.id });
  } catch (e) {
    await deleteFromDrive(up.id).catch(() => {});
    throw e;
  }
}

export const updateRecording = (id, data) => updateDoc(doc(db, 'recordings', id), data);

/** Deletes the files first, then the library entry (a missing file is fine). */
export async function deleteRecording(rec) {
  for (const id of [rec.driveId, rec.posterDriveId].filter(Boolean)) await deleteFromDrive(id);
  // Older recordings saved in Firebase Storage.
  for (const p of [rec.storagePath, rec.posterPath].filter(Boolean)) {
    try { await deleteObject(ref(storage, p)); }
    catch (e) { if (e.code !== 'storage/object-not-found') console.warn('Could not delete old file', p, e); }
  }
  await deleteDoc(doc(db, 'recordings', rec.id));
}
