/**
 * TLDS LIVE — Google Drive storage
 * ---------------------------------
 * Saves meeting recordings, background music, testimony audio/video, meeting flyers and announcement files into a
 * Google Drive folder, instead of Firebase Storage (which needs the paid Blaze plan).
 *
 * How it works
 *  1. The app asks this script to "start" an upload. The script checks the person's Firebase login and role,
 *     then opens a Google Drive "resumable upload" for the file.
 *  2. The app sends the file in pieces (2 MB each). The script passes each piece on to Drive.
 *  3. When the last piece arrives, the file is shared as "anyone with the link can view" and its ID is returned.
 *  4. The app saves the Drive link in Firestore, like before.
 *
 * Setup (see DRIVE-SETUP.md for the full steps):
 *  Project Settings -> Script properties:
 *    FIREBASE_API_KEY     = the VITE_FIREBASE_API_KEY value from the app's .env
 *    FIREBASE_PROJECT_ID  = the VITE_FIREBASE_PROJECT_ID value from the app's .env
 *    DRIVE_FOLDER_ID      = the ID of the Drive folder files go into (from the folder's link)
 *  Deploy -> New deployment -> Web app, Execute as: Me, Who has access: Anyone.
 */

// Limits per kind of file. Roles: 'admin', 'host', 'member'.
var KINDS = {
  recording:    { folder: 'Recordings',   maxBytes: 2 * 1024 * 1024 * 1024, types: /^(audio|video)\/|^image\/jpeg$/ },
  music:        { folder: 'Music',        maxBytes: 50 * 1024 * 1024,       types: /^audio\// },
  testimony:    { folder: 'Testimonies',  maxBytes: 200 * 1024 * 1024,      types: /^(audio|video)\// },
  announcement: { folder: 'Announcements', maxBytes: 25 * 1024 * 1024,      types: /.*/ },
  meeting:      { folder: 'Meeting flyers', maxBytes: 25 * 1024 * 1024,     types: /^image\// },
  message:      { folder: 'Messages',      maxBytes: 2 * 1024 * 1024 * 1024, types: /^(audio|video)\/|^application\/octet-stream$/ },
};
var CHUNK_BYTES = 2 * 1024 * 1024; // the app sends 2 MB pieces (a multiple of 256 KB)

function doGet() {
  var c = config_();
  return json_({ ok: true, service: 'TLDS Drive storage', ready: !!(c.apiKey && c.projectId && c.folderId) });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    switch (req.action) {
      case 'start':  return json_(start_(req));
      case 'chunk':  return json_(chunk_(req));
      case 'status': return json_(status_(req));
      case 'delete': return json_(remove_(req));
      case 'email':  return json_(email_(req));
      default: throw fail_('bad-request', 'Unknown action.');
    }
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ ok: false, code: 'drive/' + (err.code || 'error'), error: err.message || String(err) });
  }
}

/* ---------------------------------------------------------------- uploads */

function start_(req) {
  var kind = KINDS[req.kind];
  if (!kind) throw fail_('bad-request', 'Unknown file type.');
  var size = Number(req.size), mime = String(req.mimeType || 'application/octet-stream');
  if (!(size > 0)) throw fail_('bad-request', 'The file is empty.');
  if (size > kind.maxBytes) throw fail_('too-large', 'That file is too large (limit ' + Math.round(kind.maxBytes / 1048576) + ' MB).');
  if (!kind.types.test(mime)) throw fail_('bad-type', 'That kind of file is not allowed here.');

  var user = user_(req.idToken);
  if (!allowed_(user, req.kind, req.meetingId, req.idToken)) throw fail_('forbidden', 'Your account is not allowed to upload this.');

  var meta = {
    name: String(req.name || 'file').slice(0, 200),
    mimeType: mime,
    parents: [subfolder_(kind.folder)],
    appProperties: { app: 'tlds', kind: req.kind, uploadedBy: user.uid },
  };
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    payload: JSON.stringify(meta),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) },
    muteHttpExceptions: true,
  });
  var h = res.getAllHeaders();
  var location = h.Location || h.location;
  if (res.getResponseCode() !== 200 || !location) throw driveError_(res);

  var uploadId = Utilities.getUuid();
  CacheService.getScriptCache().put('up_' + uploadId, JSON.stringify({ location: location, size: size, uid: user.uid }), 21600);
  return { ok: true, uploadId: uploadId, chunkSize: CHUNK_BYTES };
}

function chunk_(req) {
  var s = session_(req.uploadId);
  var bytes = Utilities.base64Decode(String(req.data || ''));
  var offset = Number(req.offset);
  if (!bytes.length || !(offset >= 0)) throw fail_('bad-request', 'Bad upload piece.');
  var end = offset + bytes.length - 1;
  var res = UrlFetchApp.fetch(s.location, {
    method: 'put',
    contentType: 'application/octet-stream',
    payload: bytes,
    headers: { 'Content-Range': 'bytes ' + offset + '-' + end + '/' + s.size },
    followRedirects: false,
    muteHttpExceptions: true,
  });
  return afterPut_(req.uploadId, res);
}

/** Where did the upload get to? (used after a dropped connection) */
function status_(req) {
  var s = session_(req.uploadId);
  var res = UrlFetchApp.fetch(s.location, {
    method: 'put',
    payload: '',
    headers: { 'Content-Range': 'bytes */' + s.size },
    followRedirects: false,
    muteHttpExceptions: true,
  });
  return afterPut_(req.uploadId, res);
}

function afterPut_(uploadId, res) {
  var code = res.getResponseCode();
  if (code === 308) {
    var h = res.getAllHeaders();
    var range = h.Range || h.range; // "bytes=0-1234"
    var next = range ? Number(String(range).split('-')[1]) + 1 : 0;
    return { ok: true, done: false, next: next };
  }
  if (code === 200 || code === 201) {
    var id = JSON.parse(res.getContentText()).id;
    DriveApp.getFileById(id).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    CacheService.getScriptCache().remove('up_' + uploadId);
    return { ok: true, done: true, id: id };
  }
  if (code === 404 || code === 410) throw fail_('expired', 'The upload expired. Please try again.');
  throw driveError_(res);
}

function session_(uploadId) {
  var raw = uploadId && CacheService.getScriptCache().get('up_' + uploadId);
  if (!raw) throw fail_('expired', 'The upload expired. Please try again.');
  return JSON.parse(raw);
}

/* ---------------------------------------------------------------- delete */

function remove_(req) {
  var user = user_(req.idToken);
  var id = String(req.fileId || '');
  if (!/^[\w-]{10,}$/.test(id)) throw fail_('bad-request', 'Bad file ID.');
  var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '?fields=appProperties', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() === 404) return { ok: true, gone: true };
  if (res.getResponseCode() !== 200) throw driveError_(res);
  var props = JSON.parse(res.getContentText()).appProperties || {};
  if (props.app !== 'tlds') throw fail_('forbidden', 'That file does not belong to the app.');
  if (!(user.role === 'admin' || props.uploadedBy === user.uid)) throw fail_('forbidden', 'Only the uploader or an admin can delete this file.');
  var del = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id, {
    method: 'delete', headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true,
  });
  if (del.getResponseCode() !== 204 && del.getResponseCode() !== 404) throw driveError_(del);
  return { ok: true };
}

/* ---------------------------------------------------------------- email */

/**
 * Sends one email to many members (in BCC batches), from the Gmail account that runs this script.
 * Called only by the TLDS Netlify function, which proves itself with the shared secret.
 * Script property: EMAIL_SECRET (the same text as EMAIL_RELAY_SECRET on Netlify).
 * Free Gmail can send to about 100 people a day; Google Workspace accounts about 1,500.
 */
function email_(req) {
  var secret = PropertiesService.getScriptProperties().getProperty('EMAIL_SECRET');
  if (!secret || String(req.secret || '') !== secret) throw fail_('forbidden', 'Not allowed.');
  var seen = {};
  var to = (req.to || []).map(function (e) { return String(e).trim().toLowerCase(); })
    .filter(function (e) { if (seen[e] || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return false; seen[e] = true; return true; });
  var me = Session.getEffectiveUser().getEmail();
  var left = MailApp.getRemainingDailyQuota();
  var batch = 45, sent = 0;
  for (var i = 0; i < to.length; i += batch) {
    var chunk = to.slice(i, i + batch);
    if (left < chunk.length + 1) chunk = chunk.slice(0, Math.max(0, left - 1));
    if (!chunk.length) break;
    MailApp.sendEmail({ to: me, bcc: chunk.join(','), subject: String(req.subject || 'TLDS LIVE').slice(0, 200), htmlBody: String(req.html || ''), body: String(req.text || ''), name: 'TLDS LIVE' });
    sent += chunk.length; left -= chunk.length + 1;
  }
  return { ok: true, sent: sent, skipped: to.length - sent, quotaLeft: Math.max(0, left) };
}

/* ---------------------------------------------------------------- who is asking */

/** Checks the Firebase login token and reads the member's role from Firestore. */
function user_(idToken) {
  if (!idToken) throw fail_('unauthenticated', 'Please sign in again.');
  var cache = CacheService.getScriptCache();
  var key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken));
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  var c = config_();
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + c.apiKey, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw fail_('unauthenticated', 'Your login has expired. Please sign in again.');
  var uid = JSON.parse(res.getContentText()).users[0].localId;

  var profile = firestoreDoc_('users/' + uid, idToken);
  if (!profile) throw fail_('forbidden', 'No member profile found for this account.');
  if (profile.disabled) throw fail_('forbidden', 'This account has been disabled.');
  var user = { uid: uid, role: profile.role || 'member' };
  cache.put(key, JSON.stringify(user), 600);
  return user;
}

function allowed_(user, kind, meetingId, idToken) {
  var host = user.role === 'admin' || user.role === 'host';
  if (kind === 'testimony') return true;
  if (kind === 'music' || kind === 'meeting' || kind === 'message') return host;
  if (kind === 'announcement') return user.role === 'admin';
  if (kind === 'recording') {
    if (host) return true;
    if (!meetingId) return false;
    var m = firestoreDoc_('meetings/' + meetingId, idToken);
    return !!m && (m.hostId === user.uid || (m.moderatorUids || []).indexOf(user.uid) >= 0);
  }
  return false;
}

/** Reads one Firestore document as the signed-in member (so the app's security rules still apply). */
function firestoreDoc_(path, idToken) {
  var c = config_();
  var res = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + c.projectId + '/databases/(default)/documents/' + path, {
    headers: { Authorization: 'Bearer ' + idToken }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) return null;
  return plain_({ mapValue: { fields: JSON.parse(res.getContentText()).fields || {} } });
}

function plain_(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(plain_);
  if ('mapValue' in v) {
    var o = {}, f = v.mapValue.fields || {};
    Object.keys(f).forEach(function (k) { o[k] = plain_(f[k]); });
    return o;
  }
  return null;
}

/* ---------------------------------------------------------------- helpers */

function config_() {
  var p = PropertiesService.getScriptProperties();
  var clean = function (v) { return String(v || '').trim(); };
  // Accept either the folder ID or the whole folder link (".../folders/<ID>?usp=sharing").
  var folder = clean(p.getProperty('DRIVE_FOLDER_ID'));
  var m = folder.match(/folders\/([\w-]+)/) || folder.match(/[?&]id=([\w-]+)/);
  if (m) folder = m[1];
  return { apiKey: clean(p.getProperty('FIREBASE_API_KEY')), projectId: clean(p.getProperty('FIREBASE_PROJECT_ID')), folderId: folder };
}

/** "Recordings", "Music"... inside the main folder; created the first time they are needed. */
function subfolder_(name) {
  var c = config_();
  if (!c.apiKey || !c.projectId || !c.folderId) throw fail_('not-configured', 'Drive storage is not set up yet (script properties missing).');
  var cache = CacheService.getScriptCache();
  var hit = cache.get('folder_' + name);
  if (hit) return hit;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var root = DriveApp.getFolderById(c.folderId);
    var it = root.getFoldersByName(name);
    var id = it.hasNext() ? it.next().getId() : root.createFolder(name).getId();
    cache.put('folder_' + name, id, 21600);
    return id;
  } finally { lock.releaseLock(); }
}

function driveError_(res) {
  var text = res.getContentText();
  if (/storageQuotaExceeded|quotaExceeded/i.test(text)) return fail_('full', 'The Google Drive is full. Free up space or use a bigger Drive.');
  if (/userRateLimitExceeded|rateLimitExceeded/i.test(text)) return fail_('busy', 'Google Drive is busy. Please try again in a minute.');
  return fail_('error', 'Google Drive error ' + res.getResponseCode() + ': ' + text.slice(0, 300));
}

function fail_(code, message) { var e = new Error(message); e.code = code; return e; }

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** Run this once from the editor (Run -> authorize) to give the script access to Drive and test the setup. */
function testSetup() {
  var c = config_();
  console.log('Running as: ' + Session.getEffectiveUser().getEmail());
  console.log('API key set: ' + !!c.apiKey + ', project: ' + c.projectId + ', folder ID: ' + c.folderId);
  if (!c.apiKey || !c.projectId || !c.folderId) throw new Error('A script property is missing. Add FIREBASE_API_KEY, FIREBASE_PROJECT_ID and DRIVE_FOLDER_ID.');
  var check = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + c.apiKey, { method: 'post', contentType: 'application/json', payload: '{}', muteHttpExceptions: true });
  if (/API_KEY_INVALID|API key not valid/i.test(check.getContentText())) throw new Error('FIREBASE_API_KEY is wrong. Copy it again from .env (VITE_FIREBASE_API_KEY).');
  var folder;
  try { folder = DriveApp.getFolderById(c.folderId); }
  catch (e) { throw new Error('Cannot open the Drive folder. Check DRIVE_FOLDER_ID, and that the folder belongs to ' + Session.getEffectiveUser().getEmail() + '.'); }
  console.log('Folder name: ' + folder.getName() + ' (owner: ' + (folder.getOwner() ? folder.getOwner().getEmail() : 'shared drive') + ')');
  ['Recordings', 'Messages', 'Music', 'Testimonies', 'Announcements', 'Meeting flyers'].forEach(function (n) { console.log(n + ' folder: ' + subfolder_(n)); });
  console.log('Emails this account can still send today: ' + MailApp.getRemainingDailyQuota() + (PropertiesService.getScriptProperties().getProperty('EMAIL_SECRET') ? '' : ' (add the EMAIL_SECRET property to turn meeting emails on)'));
  console.log('All good. Now deploy as a Web app.');
}
