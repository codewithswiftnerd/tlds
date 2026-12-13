// Phone push for TLDS LIVE without the Firebase Blaze plan.
// Netlify Functions sign in to Google as the Firebase service account (no packages needed), read the members'
// device tokens from Firestore, and send notifications through Firebase Cloud Messaging (free on every plan).
//
// Netlify environment variables (Site configuration -> Environment variables):
//   FIREBASE_CLIENT_EMAIL  - "client_email" from the service-account JSON file
//   FIREBASE_PRIVATE_KEY   - "private_key" from the same file (the whole -----BEGIN PRIVATE KEY----- ... block)
// The project ID is read from VITE_FIREBASE_PROJECT_ID (already set) or from the key file's email.
const crypto = require("crypto");

const b64u = (x) => Buffer.from(x).toString("base64url");
const SITE = () => (process.env.URL || "https://tldschool.netlify.app").replace(/\/$/, "");

function account() {
  const email = (process.env.FIREBASE_CLIENT_EMAIL || "").trim();
  let key = process.env.FIREBASE_PRIVATE_KEY || "";
  key = key.replace(/\\n/g, "\n").replace(/^"|"$/g, "").trim();
  if (!email || !key.includes("PRIVATE KEY")) {
    const e = new Error("Push is not set up: add FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in Netlify.");
    e.code = "push/not-configured"; throw e;
  }
  const project = (process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || email.split("@")[1]?.split(".")[0] || "").trim();
  return { email, key, project };
}

let cached = { token: null, exp: 0 };
async function accessToken() {
  if (cached.token && cached.exp > Date.now() + 60_000) return cached.token;
  const { email, key } = account();
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64u(JSON.stringify({
    iss: email, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
    scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging",
  }));
  const sig = crypto.createSign("RSA-SHA256").update(`${head}.${body}`).sign(key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${body}.${sig}` }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google sign-in for push failed: ${j.error_description || j.error || res.status}`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return cached.token;
}

// ── Firestore REST as the service account (security rules do not apply) ──
const base = () => `https://firestore.googleapis.com/v1/projects/${account().project}/databases/(default)/documents`;
function dec(v) {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(dec);
  if ("mapValue" in v) return decFields(v.mapValue.fields || {});
  return undefined;
}
const decFields = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, dec(v)]));
const enc = (v) => (v === null ? { nullValue: null } : typeof v === "boolean" ? { booleanValue: v } : v instanceof Date ? { timestampValue: v.toISOString() } : typeof v === "number" ? { integerValue: String(Math.round(v)) } : { stringValue: String(v) });

async function fs(path, opts = {}) {
  const res = await fetch(`${base()}${path}`, { ...opts, headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json", ...(opts.headers || {}) } });
  if (res.status === 404) return null;
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Firestore ${res.status}: ${j.error?.message || ""}`.slice(0, 200));
  return j;
}
async function getDoc(path) { const j = await fs(`/${path}`); return j ? decFields(j.fields || {}) : null; }
async function setFields(path, data) {
  const mask = Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
  return fs(`/${path}?${mask}`, { method: "PATCH", body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])) }) });
}
async function query(structuredQuery) {
  const res = await fs(":runQuery", { method: "POST", body: JSON.stringify({ structuredQuery }) });
  return (res || []).filter((r) => r.document).map((r) => ({ id: r.document.name.split("/").pop(), ...decFields(r.document.fields || {}) }));
}
async function listUsers() {
  const out = [];
  let pageToken = "";
  do {
    const j = await fs(`/users?pageSize=300&mask.fieldPaths=fcmTokens&mask.fieldPaths=notifPrefs&mask.fieldPaths=disabled&mask.fieldPaths=email&mask.fieldPaths=name${pageToken ? `&pageToken=${pageToken}` : ""}`);
    for (const d of j?.documents || []) out.push({ id: d.name.split("/").pop(), ...decFields(d.fields || {}) });
    pageToken = j?.nextPageToken || "";
  } while (pageToken);
  return out;
}
async function removeTokens(uid, tokens) {
  if (!tokens.length) return;
  await fs(":commit", { method: "POST", body: JSON.stringify({ writes: [{ transform: { document: `${base().replace("https://firestore.googleapis.com/v1/", "")}/users/${uid}`, fieldTransforms: [{ fieldPath: "fcmTokens", removeAllFromArray: { values: tokens.map((t) => ({ stringValue: t })) } }] } }] }) }).catch(() => {});
}

// ── Sending ──
async function sendOne(token, { title, body, link, tag }) {
  const { project } = account();
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: {
      token,
      notification: { title: String(title).slice(0, 120), body: String(body || "").slice(0, 240) },
      data: { link: link || "/" },
      webpush: {
        headers: { Urgency: "high", TTL: "21600" },
        notification: { icon: `${SITE()}/images/favicon-192.png`, badge: `${SITE()}/images/favicon-48.png`, tag: tag || undefined, renotify: !!tag },
        fcm_options: { link: `${SITE()}${link || "/"}` },
      },
    } }),
  });
  if (res.ok) return "ok";
  const j = await res.json().catch(() => ({}));
  const status = j.error?.status || "";
  const detail = JSON.stringify(j.error?.details || "");
  if (res.status === 404 || status === "NOT_FOUND" || /UNREGISTERED/.test(detail) || (res.status === 400 && /registration token/i.test(j.error?.message || ""))) return "dead";
  console.warn("push failed", res.status, j.error?.message);
  return "fail";
}

/**
 * Sends one notification to members' devices.
 * to: list of uids (personal) or null (everyone). type: preference key (meetings, announcements...).
 */
async function pushToMembers({ to = null, type, title, body, link, tag, exclude = [] }) {
  const users = (await listUsers()).filter((u) => u.disabled !== true && !exclude.includes(u.id) && (!to || to.includes(u.id))
    && (!type || type === "personal" || (u.notifPrefs || {})[type] !== false));
  const jobs = [];
  for (const u of users) for (const t of new Set(u.fcmTokens || [])) jobs.push({ uid: u.id, token: t });
  const dead = new Map();
  let sent = 0;
  for (let i = 0; i < jobs.length; i += 40) {
    const batch = jobs.slice(i, i + 40);
    const results = await Promise.all(batch.map((j) => sendOne(j.token, { title, body, link, tag }).catch(() => "fail")));
    results.forEach((r, k) => {
      if (r === "ok") sent += 1;
      if (r === "dead") { const { uid, token } = batch[k]; dead.set(uid, [...(dead.get(uid) || []), token]); }
    });
  }
  await Promise.all([...dead].map(([uid, tokens]) => removeTokens(uid, tokens)));
  return { devices: jobs.length, sent, removed: [...dead.values()].flat().length };
}

// ── Email (through the TLDS Google Apps Script, sent from that Google account's Gmail) ──
// Netlify variables: EMAIL_RELAY_URL (the script's Web app URL) and EMAIL_RELAY_SECRET (same text as the
// script property EMAIL_SECRET). Members can turn these emails off in Notifications.
const esc = (t) => String(t || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
async function emailMembers({ subject, heading, body, link, button = "Open TLDS LIVE", exclude = [] }) {
  const url = (process.env.EMAIL_RELAY_URL || "").trim(), secret = (process.env.EMAIL_RELAY_SECRET || "").trim();
  if (!url || !secret) return { email: "not set up" };
  const to = (await listUsers())
    .filter((u) => u.disabled !== true && !exclude.includes(u.id) && (u.notifPrefs || {}).meetingEmails !== false && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u.email || ""))
    .map((u) => u.email.trim());
  if (!to.length) return { email: 0 };
  const href = `${SITE()}${link || "/"}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1b2a22">
    <p style="font-size:13px;color:#2f7d55;font-weight:bold;margin:0 0 8px">TLDS LIVE</p>
    <h2 style="margin:0 0 10px;font-size:20px">${esc(heading || subject)}</h2>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.5">${esc(body)}</p>
    <p><a href="${href}" style="background:#145C3A;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold;display:inline-block">${esc(button)}</a></p>
    <p style="font-size:12px;color:#6b7c72;margin-top:24px">You get this because you are a member of TLDS LIVE. To stop these emails, open the app → Notifications and untick "Email me when a meeting starts".</p></div>`;
  const res = await fetch(url, {
    method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "email", secret, to, subject, html, text: `${heading || subject}\n\n${body}\n\n${href}` }),
  });
  const j = await res.json().catch(() => ({}));
  if (!j.ok) console.warn("email relay failed", res.status, j.error);
  return { email: j.sent ?? 0, emailSkipped: j.skipped ?? 0, emailError: j.ok ? undefined : j.error || `status ${res.status}` };
}

/** Sends the push for one community feed item, once. Marks it with pushedAt so it never goes out twice. */
async function pushFeedItem(id, item) {
  const f = item || await getDoc(`feed/${id}`);
  if (!f || f.pushedAt) return { skipped: "already sent or missing" };
  const visible = f.visibleAt ? Date.parse(f.visibleAt) : 0;
  if (visible > Date.now() + 60_000) return { skipped: "scheduled for later" };
  await setFields(`feed/${id}`, { pushedAt: new Date() });
  const result = await pushToMembers({ type: f.type, title: f.title, body: f.body, link: f.link, tag: id, exclude: [f.createdBy] });
  // A meeting has started: email members too.
  let mail = {};
  if (f.type === "meetings" && /^Live now/i.test(f.title || "")) {
    mail = await emailMembers({
      subject: f.title, heading: f.title.replace(/^Live now:\s*/i, "") + " has started",
      body: `${f.body || "A meeting"} is live now on TLDS LIVE. Tap the button to join.`, link: f.link, button: "Join the meeting", exclude: [f.createdBy],
    }).catch((e) => ({ emailError: e.message }));
  }
  return { ...result, ...mail, feed: id };
}

module.exports = { account, accessToken, getDoc, setFields, query, listUsers, pushToMembers, pushFeedItem, emailMembers };
