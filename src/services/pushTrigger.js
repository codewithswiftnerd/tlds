import { auth } from './firebase';

/**
 * Asks the TLDS Netlify function to send the phone push for something just posted.
 * Best effort: if it fails, the 5-minute catch-up job sends it instead, and the in-app notification shows anyway.
 */
export async function triggerPush(payload) {
  try {
    const u = auth.currentUser;
    if (!u) return;
    const token = await u.getIdToken();
    await fetch('/api/notify', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  } catch { /* offline or push not set up: ignore */ }
}
