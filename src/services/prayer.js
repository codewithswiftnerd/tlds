import { addDoc, collection, deleteDoc, doc, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import { sortedQuery } from '../utils/sortedQuery';

/** Prayer requests are private: only the person who sent one and the site admins can read it. */
const col = () => collection(db, 'prayerRequests');

export const myPrayerQuery = (uid) => sortedQuery(query(col(), where('authorId', '==', uid)), 'createdAt', 'desc');
export const allPrayerQuery = () => sortedQuery(col(), 'createdAt', 'desc');

export const sendPrayerRequest = (profile, { text, contact }) => addDoc(col(), {
  authorId: profile.uid, authorName: profile.name || '', contact: (contact || '').slice(0, 120),
  text: text.slice(0, 4000), status: 'new', createdAt: serverTimestamp(),
});

export const markPrayed = (id, profile, prayed = true) => updateDoc(doc(db, 'prayerRequests', id), {
  status: prayed ? 'prayed' : 'new', handledBy: prayed ? profile.name || '' : '', handledAt: serverTimestamp(),
});

export const deletePrayerRequest = (id) => deleteDoc(doc(db, 'prayerRequests', id));
