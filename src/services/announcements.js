import { addDoc, collection, deleteDoc, doc, orderBy, query, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { deleteFromDrive, uploadToDrive } from './driveStorage';
import { db, storage } from './firebase';
import { toDate } from '../utils/format';
import { postFeed } from './feed';

export const CATEGORIES = ['General', 'Meetings', 'Teaching', 'Prayer', 'Events', 'Urgent'];
export const announcementsQuery = () => query(collection(db, 'announcements'), orderBy('createdAt', 'desc'));

/** Members only see announcements whose publish time has passed; pinned first. */
export function visibleAnnouncements(list, isAdmin) {
  const now = Date.now();
  return list
    .filter((a) => isAdmin || !a.publishAt || toDate(a.publishAt).getTime() <= now)
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
}

/** Images get a direct image link (shown in the post); other files open in Google Drive's viewer. */
async function upload(file) {
  const isImage = file.type.startsWith('image/');
  const up = await uploadToDrive(file, { kind: 'announcement', name: file.name, mimeType: file.type || 'application/octet-stream', link: isImage ? 'image' : 'view' });
  return { name: file.name, url: up.url, path: `drive:${up.id}`, driveId: up.id, type: file.type };
}

/** Removes a stored file: Drive files ("drive:<id>") or older Firebase Storage paths. */
function removeFile(path) {
  if (!path) return Promise.resolve();
  if (path.startsWith('drive:')) return deleteFromDrive(path.slice(6)).catch((e) => console.warn('Could not delete the Drive file', e));
  return deleteObject(ref(storage, path)).catch(() => {});
}

export async function saveAnnouncement(profile, existing, { title, body, category, pinned, publishAt, image, removeImage = false, files }) {
  const imageObj = image ? await upload(image) : removeImage ? null : existing?.image || null;
  // The old picture was replaced or removed: delete its file once the save has worked.
  const oldImage = existing?.image?.path && (image || removeImage) ? existing.image.path : null;
  const newFiles = await Promise.all((files || []).map(upload));
  const data = {
    title, body, category, pinned,
    publishAt: publishAt ? Timestamp.fromDate(publishAt) : null,
    image: imageObj, attachments: [...(existing?.attachments || []), ...newFiles],
  };
  if (existing) {
    await updateDoc(doc(db, 'announcements', existing.id), { ...data, updatedAt: serverTimestamp() });
    if (oldImage) removeFile(oldImage);
    return null;
  }
  const ref = await addDoc(collection(db, 'announcements'), { ...data, authorId: profile.uid, authorName: profile.name, createdAt: serverTimestamp() });
  postFeed(profile, { type: 'announcements', title: title, body, link: '/announcements', refId: ref.id, visibleAt: publishAt && publishAt.getTime() > Date.now() ? publishAt : null });
  return ref;
}

export async function removeAttachment(a, path) {
  await updateDoc(doc(db, 'announcements', a.id), { attachments: a.attachments.filter((f) => f.path !== path) });
  await removeFile(path);
}

export async function deleteAnnouncement(a) {
  const paths = [a.image?.path, ...(a.attachments || []).map((f) => f.path)].filter(Boolean);
  await Promise.all(paths.map(removeFile));
  await deleteDoc(doc(db, 'announcements', a.id));
}
