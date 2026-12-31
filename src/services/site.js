import { useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';

/**
 * One small public document (settings/site) that admins edit from the Admin page:
 * meeting programs, the WhatsApp and Telegram links, standing notes helpers and the About page text.
 */
export const TAGLINE = "Experiencing the life of God's presence and bringing healing to the nations.";

export const DEFAULT_PROGRAMS = [
  { name: 'Royal Feast', when: 'Every Sunday' },
  { name: 'Healing the Nations', when: 'Last Sunday of the month' },
  { name: 'Prayer Meeting', when: 'Midweek, online' },
];

export const DEFAULT_ABOUT = {
  intro: TAGLINE,
  sections: [
    { title: 'Tree of Life Discipleship School', body: '' },
    { title: 'Kingdom Trust Foundation', body: '' },
  ],
};

export const DEFAULT_SITE = { programs: DEFAULT_PROGRAMS, whatsappUrl: '', telegramUrl: '', notesHelpers: [], about: DEFAULT_ABOUT };

const ref = () => doc(db, 'settings', 'site');
let cache = null;
const listeners = new Set();
let unsub = null;

function merge(d = {}) {
  return {
    ...DEFAULT_SITE, ...d,
    programs: Array.isArray(d.programs) && d.programs.length ? d.programs : DEFAULT_PROGRAMS,
    notesHelpers: Array.isArray(d.notesHelpers) ? d.notesHelpers : [],
    about: { ...DEFAULT_ABOUT, ...(d.about || {}), sections: Array.isArray(d.about?.sections) ? d.about.sections : DEFAULT_ABOUT.sections },
  };
}

function subscribe(fn) {
  listeners.add(fn);
  if (!unsub) {
    unsub = onSnapshot(ref(), (s) => { cache = merge(s.exists() ? s.data() : {}); listeners.forEach((l) => l(cache)); },
      () => { cache = cache || merge(); listeners.forEach((l) => l(cache)); });
  }
  return () => {
    listeners.delete(fn);
    if (!listeners.size && unsub) { unsub(); unsub = null; }
  };
}

/** Live site settings, with sensible defaults until the admin saves anything. */
export function useSite() {
  const [site, setSite] = useState(cache || merge());
  useEffect(() => subscribe(setSite), []);
  return site;
}

/** Latest known settings, for code outside React (for example when a meeting starts). */
export const currentSite = () => cache || merge();

export const saveSite = (profile, patch) => setDoc(ref(), { ...patch, updatedBy: profile.uid, updatedAt: serverTimestamp() }, { merge: true });

/** Accepts a pasted invite link, or text that contains one; returns '' when it is not a proper https link. */
export function cleanLink(v = '') {
  const m = String(v).match(/https?:\/\/\S+/);
  if (!m) return '';
  return m[0].replace(/^http:/, 'https:').replace(/[),.]+$/, '');
}
