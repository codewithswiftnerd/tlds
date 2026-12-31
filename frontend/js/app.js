// ════════════════════════════════════════════
// CONFIG — Replace with your real Render URL
// ════════════════════════════════════════════
const API = 'https://tlds-backend.onrender.com';
const WSS = 'wss://tlds-backend.onrender.com';
// ════════════════════════════════════════════

// ── Logo (embedded) ──
const LOGO_SRC = ''; // logos set in HTML // Will be set below
const LOGO_URLS = ['navLogo','heroLogo','authLogo','loginLogo'];

// ── State ──
let STATE = {
  user: null,
  token: null,
  currentMeeting: null,
  socket: null,
  localStream: null,
  peers: {},
  isMuted: false,
  isRecording: false,
  mediaRecorder: null,
  recordedChunks: [],
  isHost: false,
  canvasDebounce: null,
};

// ── Init ──
document.addEventListener('DOMContentLoaded', () => {
  // Try restore session
  const saved = localStorage.getItem('tlds_session');
  if (saved) {
    try {
      const s = JSON.parse(saved);
      STATE.user = s.user;
      STATE.token = s.token;
      updateNavForUser();
      showPage('page-dashboard');
      loadDashboard();
    } catch(e) { localStorage.removeItem('tlds_session'); }
  }

  // logos in HTML directly
  loadPublicMeetings();
});

// ── Navigation ──
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}

function updateNavForUser() {
  if (!STATE.user) return;
  document.getElementById('navGuest').classList.add('hidden');
  document.getElementById('navUser').classList.remove('hidden');
  document.getElementById('navUserName').textContent = STATE.user.name.split(' ')[0];
  document.getElementById('navAvatar').textContent = STATE.user.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
}

function logout() {
  STATE.user = null; STATE.token = null;
  localStorage.removeItem('tlds_session');
  document.getElementById('navGuest').classList.remove('hidden');
  document.getElementById('navUser').classList.add('hidden');
  showPage('page-landing');
  showToast('Signed out successfully.');
}

function showToast(msg, d=3000) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), d);
}

function now() { return new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}); }

function avatarColor(name) {
  const c = ['#1a6b3a','#2e7d52','#1b5e20','#2a7547','#4a7c59','#3d7d55'];
  let h = 0; for (let x of name) h += x.charCodeAt(0);
  return c[h % c.length];
}

function initials(name) { return name.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2); }

// ── Auth ──
async function handleRegister() {
  const first = document.getElementById('reg-first').value.trim();
  const last  = document.getElementById('reg-last').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const pass  = document.getElementById('reg-pass').value;
  const pass2 = document.getElementById('reg-pass2').value;
  const phone = document.getElementById('reg-phone').value.trim();
  const loc   = document.getElementById('reg-location').value.trim();

  // Clear errors
  ['err-reg-email','err-reg-pass','err-reg-pass2'].forEach(id => document.getElementById(id).style.display='none');

  let ok = true;
  if (!email.includes('@')) { document.getElementById('err-reg-email').style.display='block'; ok=false; }
  if (pass.length < 8) { document.getElementById('err-reg-pass').style.display='block'; ok=false; }
  if (pass !== pass2) { document.getElementById('err-reg-pass2').style.display='block'; ok=false; }
  if (!first || !last) { showToast('Please enter your full name.'); return; }
  if (!ok) return;

  try {
    const res = await fetch(API+'/api/auth/register', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ name: first+' '+last, email, password: pass, phone, location: loc })
    });
    const data = await res.json();
    if (data.user && data.token) {
      STATE.user = data.user; STATE.token = data.token;
      localStorage.setItem('tlds_session', JSON.stringify({user:data.user, token:data.token}));
      updateNavForUser();
      showToast('Welcome to TLDS, '+first+'! 🙏');
      showPage('page-dashboard');
      loadDashboard();
    } else {
      showToast(data.error || 'Registration failed. Try again.');
    }
  } catch(e) { showToast('Could not reach server. Check connection.'); }
}

async function handleLogin() {
  const email = document.getElementById('login-email').value.trim();
  const pass  = document.getElementById('login-pass').value;
  document.getElementById('err-login').style.display = 'none';
  try {
    const res = await fetch(API+'/api/auth/login', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ email, password: pass })
    });
    const data = await res.json();
    if (data.user && data.token) {
      STATE.user = data.user; STATE.token = data.token;
      localStorage.setItem('tlds_session', JSON.stringify({user:data.user, token:data.token}));
      updateNavForUser();
      showToast('Welcome back, '+data.user.name.split(' ')[0]+'!');
      showPage('page-dashboard');
      loadDashboard();
    } else {
      document.getElementById('err-login').style.display = 'block';
    }
  } catch(e) { showToast('Could not reach server.'); }
}

function showForgot() { ("Password reset — enter your email and we\'ll send a reset link."); }

// ── Dashboard ──
async function loadDashboard() {
  if (!STATE.user) return;
  // Show host controls if admin or host
  if (STATE.user.role === 'admin' || STATE.user.role === 'host') {
    document.getElementById('hostControls').classList.remove('hidden');
  }
  loadMeetings('dashMeetingList');
  loadRecentRecordings();
}

async function loadPublicMeetings() { loadMeetings('publicMeetingList'); }

async function loadMeetings(containerId) {
  try {
    const res = await fetch(API+'/api/meetings');
    const data = await res.json();
    const meetings = data.meetings || [];
    const container = document.getElementById(containerId);
    if (!meetings.length) {
      container.innerHTML = '<div style="font-size:.85rem;color:var(--muted);padding:20px;text-align:center;background:#fff;border-radius:12px;border:1.5px dashed var(--border)">No meetings scheduled yet. Check back soon! 🙏</div>';
      return;
    }
    container.innerHTML = meetings.map(m => {
      const isLive = m.status === 'live';
      const isEnded = m.status === 'ended';
      const dt = new Date(m.scheduledAt);
      const dateStr = dt.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
      const timeStr = dt.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
      return `
        <div class="meeting-card" onclick="joinMeeting('${m._id}','${escJS(m.title)}',${isLive})">
          <div class="meeting-card-icon ${isLive?'live':''}">${isLive?'🔴':isEnded?'✅':'📅'}</div>
          <div class="meeting-card-info">
            <div class="meeting-card-title">${escHTML(m.title)}</div>
            <div class="meeting-card-meta">${dateStr} at ${timeStr}${m.description?' — '+escHTML(m.description):''}</div>
          </div>
          <span class="meeting-card-badge ${isLive?'badge-live':isEnded?'badge-ended':'badge-upcoming'}">
            ${isLive?'LIVE':isEnded?'Ended':'Upcoming'}
          </span>
        </div>`;
    }).join('');
  } catch(e) {
    document.getElementById(containerId).innerHTML =
      '<div style="font-size:.85rem;color:var(--muted);padding:20px;text-align:center">Could not load meetings.</div>';
  }
}

// ── Schedule Meeting ──
function openScheduleModal() { document.getElementById('scheduleModal').classList.add('open'); }
function closeScheduleModal() { document.getElementById('scheduleModal').classList.remove('open'); }

async function scheduleMeeting() {
  const title    = document.getElementById('sched-title').value.trim();
  const desc     = document.getElementById('sched-desc').value.trim();
  const date     = document.getElementById('sched-date').value;
  const time     = document.getElementById('sched-time').value;
  const duration = document.getElementById('sched-duration').value.trim();
  if (!title || !date || !time) { showToast('Please fill in title, date and time.'); return; }
  const scheduledAt = new Date(date+'T'+time).toISOString();
  try {
    const res = await fetch(API+'/api/meetings', {
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+STATE.token},
      body: JSON.stringify({ title, description: desc, scheduledAt, duration })
    });
    const data = await res.json();
    if (data.meeting) {
      showToast('Meeting scheduled! Email reminders will be sent to all members. 🙏');
      closeScheduleModal();
      loadMeetings('dashMeetingList');
    } else { showToast(data.error || 'Could not schedule meeting.'); }
  } catch(e) { showToast('Could not reach server.'); }
}

// ── Join Meeting ──
async function joinMeeting(meetingId, title, isLive) {
  if (!STATE.user) { showToast('Please sign in to join a meeting.'); showPage('page-login'); return; }
  if (!isLive) { ("This meeting is not live yet. You\'ll get an email when it starts!"); return; }
  STATE.currentMeeting = { id: meetingId, title };
  STATE.isHost = STATE.user.role === 'admin' || STATE.user.role === 'host';
  document.getElementById('meetingRoomTitle').textContent = title;
  document.getElementById('recordBtn').style.display = STATE.isHost ? 'flex' : 'none';
  showPage('page-room');
  await initRoom(meetingId);
}

// ── ROOM: Audio + WebSocket ──
async function initRoom(meetingId) {
  // Get microphone
  try {
    STATE.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    updateMicBtn(false);
  } catch(e) {
    showToast('Microphone access denied. You can still listen and chat.');
    updateMicBtn(true);
  }

  // Connect WebSocket
  connectRoomSocket(meetingId);
  loadRoomChat(meetingId);
  initMusicPlayer();
  toggleMusicPanel();
  initBackgroundMode(); // open by default
}

function connectRoomSocket(meetingId) {
  try {
    STATE.socket = new WebSocket(`${WSS}/room/${meetingId}?token=${STATE.token}`);
    STATE.socket.onopen = () => {
      STATE.socket.send(JSON.stringify({
        type: 'join',
        payload: { userId: STATE.user.id, name: STATE.user.name, role: STATE.user.role }
      }));
    };
    STATE.socket.onmessage = (evt) => {
      try {
        const { type, payload } = JSON.parse(evt.data);
        if (type === 'participants') { renderParticipants(payload.participants); syncPeersWithParticipants(payload.participants); }
        else if (type === 'canvas') applyCanvasUpdate(payload.content);
        else if (type === 'chat') appendChatMsg(payload);
        else if (type === 'muted') handleForceMute(payload.userId);
        else if (type === 'music') handleMusicBroadcast(payload);
        else if (type === 'webrtc-offer') handleRtcOffer(payload.fromUserId, payload.sdp);
        else if (type === 'webrtc-answer') handleRtcAnswer(payload.fromUserId, payload.sdp);
        else if (type === 'webrtc-ice') handleRtcIce(payload.fromUserId, payload.candidate);
      } catch(e) {}
    };
    STATE.socket.onclose = () => {
      if (STATE.currentMeeting) setTimeout(() => connectRoomSocket(meetingId), 3000);
    };
  } catch(e) { console.warn('WS error', e); }
}

// ── WebRTC (mesh audio) ──
// Uses the existing signaling WebSocket to exchange SDP/ICE with every other
// participant, so microphones are actually connected peer-to-peer.
const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

function sendSignal(type, payload) {
  if (STATE.socket && STATE.socket.readyState === 1) {
    STATE.socket.send(JSON.stringify({ type, payload }));
  }
}

function getOrCreatePeer(peerId) {
  if (STATE.peers[peerId]) return STATE.peers[peerId];
  const pc = new RTCPeerConnection(RTC_CONFIG);
  if (STATE.localStream) {
    STATE.localStream.getTracks().forEach(t => pc.addTrack(t, STATE.localStream));
  }
  pc.onicecandidate = (e) => {
    if (e.candidate) sendSignal('webrtc-ice', { targetUserId: peerId, candidate: e.candidate });
  };
  pc.ontrack = (e) => attachRemoteAudio(peerId, e.streams[0]);
  STATE.peers[peerId] = pc;
  return pc;
}

function attachRemoteAudio(peerId, stream) {
  let el = document.getElementById('remoteAudio-' + peerId);
  if (!el) {
    el = document.createElement('audio');
    el.id = 'remoteAudio-' + peerId;
    el.autoplay = true;
    el.playsInline = true;
    document.getElementById('remoteAudioContainer').appendChild(el);
  }
  el.srcObject = stream;
}

function removePeer(peerId) {
  const pc = STATE.peers[peerId];
  if (pc) { pc.close(); delete STATE.peers[peerId]; }
  const el = document.getElementById('remoteAudio-' + peerId);
  if (el) el.remove();
}

async function initiateCallTo(peerId) {
  const pc = getOrCreatePeer(peerId);
  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    sendSignal('webrtc-offer', { targetUserId: peerId, sdp: offer });
  } catch(e) { console.warn('offer failed', e); }
}

async function handleRtcOffer(fromUserId, sdp) {
  const pc = getOrCreatePeer(fromUserId);
  try {
    await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    sendSignal('webrtc-answer', { targetUserId: fromUserId, sdp: answer });
  } catch(e) { console.warn('answer failed', e); }
}

async function handleRtcAnswer(fromUserId, sdp) {
  const pc = STATE.peers[fromUserId];
  if (pc) { try { await pc.setRemoteDescription(new RTCSessionDescription(sdp)); } catch(e) {} }
}

async function handleRtcIce(fromUserId, candidate) {
  const pc = STATE.peers[fromUserId];
  if (pc && candidate) { try { await pc.addIceCandidate(candidate); } catch(e) {} }
}

// Keeps peer connections in sync with the live participant list: connects to
// anyone new (lower userId initiates, to avoid both sides offering at once)
// and tears down connections for anyone who left.
function syncPeersWithParticipants(participants) {
  if (!STATE.user) return;
  const myId = STATE.user.id;
  const currentIds = new Set(participants.map(p => p.userId).filter(id => id !== myId));
  Object.keys(STATE.peers).forEach(id => { if (!currentIds.has(id)) removePeer(id); });
  currentIds.forEach(id => {
    if (!STATE.peers[id]) {
      if (String(myId) < String(id)) initiateCallTo(id);
      else getOrCreatePeer(id);
    }
  });
}

function closeAllPeers() {
  Object.keys(STATE.peers).forEach(removePeer);
}

// ── Participants ──
function renderParticipants(participants) {
  const list = document.getElementById('participantsList');
  const count = document.getElementById('participantCount');
  count.textContent = participants.length + ' PARTICIPANT' + (participants.length !== 1 ? 'S' : '');
  list.innerHTML = participants.map(p => {
    const isMe = p.userId === STATE.user.id;
    const isHost = p.role === 'admin' || p.role === 'host';
    return `
      <div class="participant-row" id="pr-${p.userId}">
        <div class="participant-avatar ${p.speaking?'speaking':''}" style="background:${avatarColor(p.name)}">
          ${initials(p.name)}
          <div class="speaking-ring"></div>
        </div>
        <div class="participant-info">
          <div class="participant-name">${escHTML(p.name)}${isMe?' (you)':''}</div>
          ${isHost?'<div class="participant-role">Host</div>':''}
        </div>
        <div class="participant-controls">
          <div class="mic-btn ${p.muted?'muted':'unmuted'}" title="${p.muted?'Muted':'Speaking'}">
            ${p.muted?'🔇':'🎙️'}
          </div>
          ${(STATE.isHost && !isMe)?`<button class="host-mute-btn" onclick="hostMute('${p.userId}')" title="Mute this participant">🔇</button>`:''}
        </div>
      </div>`;
  }).join('');
}

function toggleMic() {
  if (!STATE.localStream) return;
  STATE.isMuted = !STATE.isMuted;
  STATE.localStream.getAudioTracks().forEach(t => t.enabled = !STATE.isMuted);
  updateMicBtn(STATE.isMuted);
  if (STATE.socket && STATE.socket.readyState === 1) {
    STATE.socket.send(JSON.stringify({ type: 'mute_self', payload: { muted: STATE.isMuted } }));
  }
}

function updateMicBtn(muted) {
  updateMiniBar();
  const btn = document.getElementById('micBtn');
  const lbl = document.getElementById('micLabel');
  btn.className = 'ctrl-btn ' + (muted ? 'mic-off' : 'mic-on');
  btn.querySelector('span:first-child').textContent = muted ? '🔇' : '🎙️';
  lbl.textContent = muted ? 'Unmute' : 'Mute';
}

async function hostMute(userId) {
  if (!STATE.isHost) return;
  try {
    await fetch(API+'/api/meetings/'+STATE.currentMeeting.id+'/mute', {
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+STATE.token},
      body: JSON.stringify({ userId })
    });
  } catch(e) {}
}

function handleForceMute(userId) {
  if (userId === STATE.user.id) {
    STATE.isMuted = true;
    if (STATE.localStream) STATE.localStream.getAudioTracks().forEach(t => t.enabled = false);
    updateMicBtn(true);
    showToast('The host muted your microphone.');
  }
}

// ── Canvas ──
function execCmd(cmd) { document.execCommand(cmd, false, null); document.getElementById('canvasEditor').focus(); }

function insertImage() { document.getElementById('imgInput').click(); }

function handleImageUpload(evt) {
  const file = evt.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    document.execCommand('insertImage', false, e.target.result);
    onCanvasInput();
  };
  reader.readAsDataURL(file);
}

function onCanvasPaste(evt) {
  // Handle image paste
  const items = evt.clipboardData && evt.clipboardData.items;
  if (items) {
    for (let item of items) {
      if (item.type.indexOf('image') !== -1) {
        evt.preventDefault();
        const blob = item.getAsFile();
        const reader = new FileReader();
        reader.onload = (e) => {
          document.execCommand('insertImage', false, e.target.result);
          onCanvasInput();
        };
        reader.readAsDataURL(blob);
        return;
      }
    }
  }
  setTimeout(onCanvasInput, 50);
}

function onCanvasInput() {
  clearTimeout(STATE.canvasDebounce);
  STATE.canvasDebounce = setTimeout(() => {
    const content = document.getElementById('canvasEditor').innerHTML;
    if (STATE.socket && STATE.socket.readyState === 1) {
      STATE.socket.send(JSON.stringify({ type: 'canvas', payload: { content } }));
    }
    // Also save to backend
    if (STATE.currentMeeting) {
      fetch(API+'/api/meetings/'+STATE.currentMeeting.id+'/canvas', {
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':'Bearer '+STATE.token},
        body: JSON.stringify({ content })
      }).catch(()=>{});
    }
  }, 500);
}

// Whitelist-based sanitizer — strips scripts, event handlers and unsafe URLs
// before any canvas content coming from another participant is rendered.
const CANVAS_ALLOWED_TAGS = new Set(['B','I','U','STRONG','EM','DIV','BR','P','SPAN','IMG','UL','OL','LI','A']);
function sanitizeCanvasHTML(html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const walk = (node) => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === 1) {
        if (!CANVAS_ALLOWED_TAGS.has(child.tagName)) {
          // Unwrap disallowed tags (e.g. script, iframe, style) — drop the tag, keep safe children only for text-ish ones
          child.remove();
          return;
        }
        [...child.attributes].forEach(attr => {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          const isEventHandler = name.startsWith('on');
          const isUnsafeUrl = (name === 'src' || name === 'href') && /^\s*javascript:/i.test(val);
          if (isEventHandler || isUnsafeUrl || (name !== 'src' && name !== 'href' && name !== 'alt')) {
            child.removeAttribute(attr.name);
          }
        });
        walk(child);
      } else if (child.nodeType !== 3) {
        child.remove(); // strip comments etc.
      }
    });
  };
  walk(tmp);
  return tmp.innerHTML;
}

function applyCanvasUpdate(content) {
  const editor = document.getElementById('canvasEditor');
  const safe = sanitizeCanvasHTML(content);
  // Only update if content differs to avoid cursor jump
  if (editor.innerHTML !== safe) editor.innerHTML = safe;
}

// ── Chat ──
async function loadRoomChat(meetingId) {
  try {
    const res = await fetch(API+'/api/meetings/'+meetingId+'/chat',
      { headers: STATE.token ? {'Authorization':'Bearer '+STATE.token} : {} });
    const data = await res.json();
    (data.messages || []).forEach(msg => appendChatMsg(msg, false));
  } catch(e) {}
}

function appendChatMsg(msg, scroll=true) {
  const box = document.getElementById('roomChatMsgs');
  const isHost = msg.role === 'admin' || msg.role === 'host';
  const div = document.createElement('div');
  div.className = 'chat-msg';
  div.innerHTML = `
    <div class="chat-msg-meta">
      <span class="chat-msg-name ${isHost?'host':''}">${escHTML(msg.name)}${isHost?' 👑':''}</span>
      <span class="chat-msg-time">${msg.time||now()}</span>
    </div>
    <div class="chat-msg-text">${escHTML(msg.text)}</div>`;
  box.appendChild(div);
  if (scroll) box.scrollTop = box.scrollHeight;
  const count = document.getElementById('chatMsgCount');
  count.textContent = box.children.length + ' messages';
}

function sendRoomChat() {
  const input = document.getElementById('roomChatInput');
  const text = input.value.trim();
  if (!text || !STATE.user || !STATE.currentMeeting) return;
  input.value = ''; input.style.height = 'auto';
  // The REST call is the single source of truth: the server persists the
  // message and broadcasts it to everyone (sender included) over the
  // WebSocket. Also sending it directly over the socket here would cause
  // every message to appear twice for other participants.
  fetch(API+'/api/meetings/'+STATE.currentMeeting.id+'/chat', {
    method:'POST',
    headers:{'Content-Type':'application/json','Authorization':'Bearer '+STATE.token},
    body: JSON.stringify({ text })
  }).catch(()=>showToast('Could not send — check connection.'));
}

function handleRoomChatKey(e) { if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendRoomChat();} }
function autoResize(el) { el.style.height='auto'; el.style.height=Math.min(el.scrollHeight,70)+'px'; }
function escHTML(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escJS(s) { return String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'\\"').replace(/</g,'\\x3C'); }

// ── Recording ──
function toggleRecord() {
  if (!STATE.isHost) return;
  if (STATE.isRecording) {
    stopRecording();
  } else {
    startRecording();
  }
}

function startRecording() {
  if (!STATE.localStream) { showToast('No microphone stream to record.'); return; }
  try {
    STATE.recordedChunks = [];
    STATE.mediaRecorder = new MediaRecorder(STATE.localStream, { mimeType: 'audio/webm' });
    STATE.mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) STATE.recordedChunks.push(e.data); };
    STATE.mediaRecorder.onstop = uploadRecording;
    STATE.mediaRecorder.start(1000);
    STATE.isRecording = true;
    document.getElementById('recIcon').textContent = '⏹';
    document.getElementById('recLabel').textContent = 'Stop';
    document.getElementById('recordBtn').style.background = '#3d1a1a';
    document.getElementById('recordBtn').style.color = '#e05050';
    showToast('Recording started... ⏺');
  } catch(e) { showToast('Could not start recording: '+e.message); }
}

function stopRecording() {
  if (STATE.mediaRecorder) { STATE.mediaRecorder.stop(); }
  STATE.isRecording = false;
  document.getElementById('recIcon').textContent = '⏺';
  document.getElementById('recLabel').textContent = 'Record';
  document.getElementById('recordBtn').style.background = '#1a2e22';
  document.getElementById('recordBtn').style.color = '#c8e6d4';
  showToast('Saving recording...');
}

async function uploadRecording() {
  const blob = new Blob(STATE.recordedChunks, { type: 'audio/webm' });
  const formData = new FormData();
  formData.append('audio', blob, 'recording.webm');
  formData.append('meetingId', STATE.currentMeeting.id);
  formData.append('title', STATE.currentMeeting.title);
  formData.append('recordedAt', new Date().toISOString());
  try {
    const res = await fetch(API+'/api/recordings', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer '+STATE.token },
      body: formData
    });
    const data = await res.json();
    if (data.recording) {
      showToast('Recording saved! Members can download it from the Recordings page. ✅');
    } else {
      showToast('Recording saved locally.');
      downloadBlobLocally(blob);
    }
  } catch(e) {
    showToast('Saved locally (upload failed).');
    downloadBlobLocally(blob);
  }
}

function downloadBlobLocally(blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = (STATE.currentMeeting?.title||'meeting')+'-'+new Date().toISOString().slice(0,10)+'.webm';
  a.click();
  URL.revokeObjectURL(url);
}

// ── Recordings Page ──
async function loadRecentRecordings() {
  try {
    const res = await fetch(API+'/api/recordings?limit=3',
      { headers: {'Authorization':'Bearer '+STATE.token} });
    const data = await res.json();
    renderRecordings(data.recordings||[], 'recentRecordings');
  } catch(e) {}
}

async function loadAllRecordings() {
  try {
    const res = await fetch(API+'/api/recordings',
      { headers: {'Authorization':'Bearer '+STATE.token} });
    const data = await res.json();
    renderRecordings(data.recordings||[], 'recordingsList');
  } catch(e) {}
}

function renderRecordings(recordings, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (!recordings.length) {
    container.innerHTML = '<div style="font-size:.85rem;color:var(--muted);padding:20px;text-align:center;background:#fff;border-radius:12px;border:1.5px dashed var(--border)">No recordings yet. Recordings will appear here after meetings.</div>';
    return;
  }
  container.innerHTML = recordings.map(r => {
    const fullUrl = r.url.startsWith('http') ? r.url : API + r.url;
    return `
    <div class="recording-card">
      <div class="rec-icon">🎙️</div>
      <div class="rec-info">
        <div class="rec-title">${escHTML(r.title)}</div>
        <div class="rec-meta">${new Date(r.recordedAt).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})} · ${r.duration||''}${r.size?' · '+r.size:''}</div>
      </div>
      <div class="rec-actions">
        <button class="rec-btn play" onclick="playRecording('${fullUrl}','${escHTML(r.title)}')">▶ Play</button>
        <a class="rec-btn dl" href="${fullUrl}" download="${r.title}.webm">⬇ Download</a>
      </div>
    </div>`;
  }).join('');
}

function playRecording(url, title) {
  const audio = new Audio(url);
  audio.controls = true;
  showToast('Playing: '+title);
  audio.play().catch(()=>showToast('Could not play recording.'));
}

// ── Leave Room ──
function leaveRoom() {
  if (STATE.isRecording) stopRecording();
  if (MUSIC_STATE.audio) { MUSIC_STATE.audio.pause(); MUSIC_STATE.audio.src = ''; }
  cleanupBackgroundMode();
  closeAllPeers();
  if (STATE.localStream) { STATE.localStream.getTracks().forEach(t => t.stop()); STATE.localStream = null; }
  const meetingId = STATE.currentMeeting && STATE.currentMeeting.id;
  STATE.currentMeeting = null; // stops the auto-reconnect loop in connectRoomSocket
  if (STATE.socket) { STATE.socket.close(); STATE.socket = null; }
  showPage('page-dashboard');
  loadDashboard();
}

// ── Admin ──
async function loadAdmin() {
  showPage('page-admin');
  try {
    const res = await fetch(API+'/api/admin/stats',
      { headers: {'Authorization':'Bearer '+STATE.token} });
    const data = await res.json();
    document.getElementById('stat-users').textContent = data.users||0;
    document.getElementById('stat-meetings').textContent = data.meetings||0;
    document.getElementById('stat-recordings').textContent = data.recordings||0;
    const users = data.userList || [];
    document.getElementById('adminUsersTable').innerHTML = users.map(u => `
      <tr>
        <td>${escHTML(u.name)}</td>
        <td>${escHTML(u.email)}</td>
        <td>${escHTML(u.location||'—')}</td>
        <td>${new Date(u.createdAt).toLocaleDateString('en-GB')}</td>
        <td>${u.role}</td>
      </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted)">No members yet.</td></tr>';
  } catch(e) {}
}

// ════════════════════════════════════════════
// MUSIC PLAYER
// ════════════════════════════════════════════
let MUSIC_STATE = {
  tracks: [],
  currentIdx: -1,
  audio: null,
  isPlaying: false,
};

async function loadMusicTracks() {
  try {
    const res = await fetch(API+'/api/music', { headers: {'Authorization':'Bearer '+STATE.token} });
    const data = await res.json();
    MUSIC_STATE.tracks = data.tracks || [];
    renderMusicList();
  } catch(e) {}
}

async function initMusicPlayer() {
  // Show upload controls only for host
  if (STATE.isHost) {
    document.querySelectorAll('.music-host-only').forEach(el => el.style.display = 'flex');
  }
  await loadMusicTracks();
  // Create persistent audio element
  MUSIC_STATE.audio = new Audio();
  MUSIC_STATE.audio.volume = 0.5;
  MUSIC_STATE.audio.ontimeupdate = updateMusicProgress;
  MUSIC_STATE.audio.onended = nextTrack;
  MUSIC_STATE.audio.onplay = () => {
    MUSIC_STATE.isPlaying = true;
    document.getElementById('musicPlayBtn').textContent = '⏸';
    updateMusicNowPlaying();
    // Broadcast play command to all participants
    broadcastMusic('play', { idx: MUSIC_STATE.currentIdx, time: MUSIC_STATE.audio.currentTime });
  };
  MUSIC_STATE.audio.onpause = () => {
    MUSIC_STATE.isPlaying = false;
    document.getElementById('musicPlayBtn').textContent = '▶';
    broadcastMusic('pause', {});
  };
}

function toggleMusicPanel() {
  const body = document.getElementById('musicBody');
  const icon = document.getElementById('musicToggleIcon');
  body.classList.toggle('open');
  icon.classList.toggle('open');
}

async function handleMusicUpload(evt) {
  const files = Array.from(evt.target.files);
  for (const file of files) {
    const fd = new FormData();
    fd.append('audio', file);
    fd.append('name', file.name.replace(/\.[^.]+$/, ''));
    try {
      const res = await fetch(API+'/api/music', {
        method: 'POST',
        headers: {'Authorization':'Bearer '+STATE.token},
        body: fd
      });
      const data = await res.json();
      if (data.track) {
        MUSIC_STATE.tracks.push(data.track);
        // Broadcast lightweight metadata only — not the audio itself
        broadcastMusic('track_added', { track: data.track });
        renderMusicList();
        showToast('"' + data.track.name + '" uploaded! 🎵');
      } else {
        showToast(data.error || 'Could not upload track.');
      }
    } catch(e) { showToast('Could not reach server.'); }
  }
  evt.target.value = '';
}

function renderMusicList() {
  const list = document.getElementById('musicList');
  if (!MUSIC_STATE.tracks.length) {
    list.innerHTML = '<div style="font-size:.75rem;color:#3d6b4f;text-align:center;padding:12px">' +
      (STATE.isHost ? 'Upload instrumentals above to get started.' : 'No instrumentals available yet.') +
      '</div>';
    return;
  }
  list.innerHTML = MUSIC_STATE.tracks.map((t, idx) => `
    <div class="music-item ${MUSIC_STATE.currentIdx === idx ? 'playing' : ''}" 
         id="track-${t.id}" onclick="selectTrack(${idx})">
      <span class="music-item-icon">${MUSIC_STATE.currentIdx === idx && MUSIC_STATE.isPlaying ? '🎵' : '🎼'}</span>
      <span class="music-item-name" title="${escHTML(t.name)}">${escHTML(t.name)}</span>
      <span style="font-size:.65rem;color:#3d6b4f;flex-shrink:0">${t.size}</span>
      ${STATE.isHost ? `<button class="music-item-del" onclick="deleteTrack(event,'${t.id}')" title="Remove">✕</button>` : ''}
    </div>`).join('');
}

function selectTrack(idx) {
  if (!STATE.isHost) {
    showToast('Only the host can control the music.');
    return;
  }
  MUSIC_STATE.currentIdx = idx;
  const track = MUSIC_STATE.tracks[idx];
  MUSIC_STATE.audio.src = track.url.startsWith('http') ? track.url : API + track.url;
  MUSIC_STATE.audio.currentTime = 0;
  MUSIC_STATE.audio.play();
  renderMusicList();
  // Also broadcast to participants so they hear it too — URL only, not the audio bytes
  broadcastMusic('select', { idx, url: track.url, name: track.name });
}

function toggleMusicPlay() {
  if (!STATE.isHost) return;
  if (MUSIC_STATE.currentIdx === -1) {
    if (MUSIC_STATE.tracks.length > 0) selectTrack(0);
    else showToast('Upload an instrumental first.');
    return;
  }
  if (MUSIC_STATE.isPlaying) {
    MUSIC_STATE.audio.pause();
  } else {
    MUSIC_STATE.audio.play();
  }
}

function stopMusic() {
  if (!STATE.isHost) return;
  MUSIC_STATE.audio.pause();
  MUSIC_STATE.audio.currentTime = 0;
  MUSIC_STATE.isPlaying = false;
  document.getElementById('musicPlayBtn').textContent = '▶';
  document.getElementById('musicProgressFill').style.width = '0%';
  document.getElementById('musicNowPlaying').textContent = 'Stopped';
  broadcastMusic('stop', {});
  renderMusicList();
}

function nextTrack() {
  if (MUSIC_STATE.tracks.length > 1) {
    const next = (MUSIC_STATE.currentIdx + 1) % MUSIC_STATE.tracks.length;
    selectTrack(next);
  }
}

function setMusicVolume(v) {
  if (MUSIC_STATE.audio) MUSIC_STATE.audio.volume = parseFloat(v);
}

function updateMusicProgress() {
  if (!MUSIC_STATE.audio || !MUSIC_STATE.audio.duration) return;
  const pct = (MUSIC_STATE.audio.currentTime / MUSIC_STATE.audio.duration) * 100;
  document.getElementById('musicProgressFill').style.width = pct + '%';
}

function seekMusic(evt) {
  if (!STATE.isHost || !MUSIC_STATE.audio || !MUSIC_STATE.audio.duration) return;
  const bar = document.getElementById('musicProgress');
  const rect = bar.getBoundingClientRect();
  const pct = (evt.clientX - rect.left) / rect.width;
  MUSIC_STATE.audio.currentTime = pct * MUSIC_STATE.audio.duration;
}

function updateMusicNowPlaying() {
  if (MUSIC_STATE.currentIdx >= 0 && MUSIC_STATE.tracks[MUSIC_STATE.currentIdx]) {
    document.getElementById('musicNowPlaying').textContent =
      '♪ ' + MUSIC_STATE.tracks[MUSIC_STATE.currentIdx].name;
  }
}

async function deleteTrack(evt, trackId) {
  evt.stopPropagation();
  if (!STATE.isHost) return;
  const idx = MUSIC_STATE.tracks.findIndex(t => t.id === trackId);
  if (idx === MUSIC_STATE.currentIdx) stopMusic();
  try {
    await fetch(API+'/api/music/'+trackId, {
      method: 'DELETE',
      headers: {'Authorization':'Bearer '+STATE.token}
    });
  } catch(e) {}
  MUSIC_STATE.tracks.splice(idx, 1);
  if (MUSIC_STATE.currentIdx >= MUSIC_STATE.tracks.length) MUSIC_STATE.currentIdx = -1;
  renderMusicList();
  broadcastMusic('track_deleted', { trackId });
}

function broadcastMusic(action, data) {
  if (STATE.socket && STATE.socket.readyState === 1) {
    STATE.socket.send(JSON.stringify({ type: 'music', payload: { action, ...data } }));
  }
}

function handleMusicBroadcast(payload) {
  // Only non-hosts respond to music commands from host
  if (STATE.isHost) return;
  const { action } = payload;
  if (action === 'track_added') {
    MUSIC_STATE.tracks.push(payload.track);
    renderMusicList();
  } else if (action === 'track_deleted') {
    MUSIC_STATE.tracks = MUSIC_STATE.tracks.filter(t => t.id !== payload.trackId);
    renderMusicList();
  } else if (action === 'select') {
    MUSIC_STATE.currentIdx = payload.idx;
    const url = payload.url.startsWith('http') ? payload.url : API + payload.url;
    // Add to tracks if not present
    if (!MUSIC_STATE.tracks[payload.idx]) {
      MUSIC_STATE.tracks[payload.idx] = { id: 'tr_remote_'+payload.idx, name: payload.name, url: payload.url, size: '' };
    }
    if (!MUSIC_STATE.audio) {
      MUSIC_STATE.audio = new Audio();
      MUSIC_STATE.audio.volume = parseFloat(document.getElementById('musicVol').value);
      MUSIC_STATE.audio.ontimeupdate = updateMusicProgress;
      MUSIC_STATE.audio.onended = nextTrack;
    }
    MUSIC_STATE.audio.src = url;
    MUSIC_STATE.audio.currentTime = payload.time || 0;
    MUSIC_STATE.audio.play().catch(() => {
      showToast('Tap anywhere to enable music playback.');
      document.addEventListener('click', () => MUSIC_STATE.audio.play(), { once: true });
    });
    MUSIC_STATE.isPlaying = true;
    document.getElementById('musicPlayBtn').textContent = '⏸';
    document.getElementById('musicNowPlaying').textContent = '♪ ' + payload.name;
    renderMusicList();
  } else if (action === 'play') {
    if (MUSIC_STATE.audio) {
      MUSIC_STATE.audio.currentTime = payload.time || 0;
      MUSIC_STATE.audio.play().catch(() => {});
      document.getElementById('musicPlayBtn').textContent = '⏸';
    }
  } else if (action === 'pause') {
    if (MUSIC_STATE.audio) {
      MUSIC_STATE.audio.pause();
      document.getElementById('musicPlayBtn').textContent = '▶';
    }
  } else if (action === 'stop') {
    if (MUSIC_STATE.audio) {
      MUSIC_STATE.audio.pause();
      MUSIC_STATE.audio.currentTime = 0;
      document.getElementById('musicPlayBtn').textContent = '▶';
      document.getElementById('musicProgressFill').style.width = '0%';
      document.getElementById('musicNowPlaying').textContent = 'Stopped';
    }
  }
}


// ════════════════════════════════════════════
// BACKGROUND MODE / PICTURE-IN-PICTURE
// ════════════════════════════════════════════
let PIP_STATE = {
  isBackground: false,
  wakeLock: null,
  pipActive: false,
  canvas: null,
  ctx: null,
  animFrame: null,
  notifGranted: false,
};

// Called when entering the meeting room
function initBackgroundMode() {
  // Request wake lock to keep screen on (optional — user can still minimize)
  requestWakeLock();

  // Request notification permission
  if ('Notification' in window && Notification.permission === 'default') {
    document.getElementById('notifBanner').classList.add('show');
  } else if (Notification.permission === 'granted') {
    PIP_STATE.notifGranted = true;
  }

  // Listen for page visibility change (user minimizes browser)
  document.addEventListener('visibilitychange', onVisibilityChange);

  // Set up the hidden canvas → video trick for PiP
  setupPipCanvas();

  // Update mini bar info
  document.getElementById('miniBarTitle').textContent =
    STATE.currentMeeting?.title || 'TLDS LIVE';
}

function setupPipCanvas() {
  PIP_STATE.canvas = document.createElement('canvas');
  PIP_STATE.canvas.width = 320;
  PIP_STATE.canvas.height = 180;
  PIP_STATE.ctx = PIP_STATE.canvas.getContext('2d');

  // Capture canvas as video stream
  const stream = PIP_STATE.canvas.captureStream(10); // 10fps
  const video = document.getElementById('pipVideo');
  video.srcObject = stream;
  video.play().catch(() => {});

  // Draw loop
  drawPipCanvas();
}

function drawPipCanvas() {
  const ctx = PIP_STATE.ctx;
  const canvas = PIP_STATE.canvas;

  // Background
  ctx.fillStyle = '#0f1a14';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Green circle
  ctx.beginPath();
  ctx.arc(160, 70, 36, 0, Math.PI * 2);
  ctx.fillStyle = STATE.isMuted ? '#3d1a1a' : '#1a3d2a';
  ctx.fill();

  // Mic icon text
  ctx.font = '28px serif';
  ctx.textAlign = 'center';
  ctx.fillText(STATE.isMuted ? '🔇' : '🎙️', 160, 82);

  // Meeting name
  ctx.fillStyle = '#4caf7d';
  ctx.font = 'bold 13px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TLDS LIVE', 160, 130);

  // Status
  ctx.fillStyle = '#3d6b4f';
  ctx.font = '11px Inter, sans-serif';
  const meeting = STATE.currentMeeting?.title || 'Meeting in progress';
  const shortTitle = meeting.length > 28 ? meeting.slice(0, 25) + '...' : meeting;
  ctx.fillText(shortTitle, 160, 150);

  // Pulse ring if not muted
  if (!STATE.isMuted) {
    const t = Date.now() / 600;
    const pulse = 0.5 + 0.5 * Math.sin(t);
    ctx.beginPath();
    ctx.arc(160, 70, 40 + pulse * 8, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(76,175,125,${0.3 + 0.3 * pulse})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  PIP_STATE.animFrame = requestAnimationFrame(drawPipCanvas);
}

async function toggleBackgroundMode() {
  const video = document.getElementById('pipVideo');
  const btn = document.getElementById('pipBtn');

  // Try Picture-in-Picture API first (best experience)
  if (document.pictureInPictureEnabled && !PIP_STATE.pipActive) {
    try {
      await video.requestPictureInPicture();
      PIP_STATE.pipActive = true;
      btn.classList.add('active');
      btn.querySelector('span:first-child').textContent = '⛶';
      btn.querySelector('span:last-child').textContent = 'In PiP';

      video.addEventListener('leavepictureinpicture', () => {
        PIP_STATE.pipActive = false;
        btn.classList.remove('active');
        btn.querySelector('span:first-child').textContent = '⛶';
        btn.querySelector('span:last-child').textContent = 'Minimize';
      }, { once: true });

      showToast('Call continues in PiP — you can use other apps 📱');
      return;
    } catch(e) {
      console.warn('PiP failed, falling back:', e);
    }
  } else if (PIP_STATE.pipActive) {
    document.exitPictureInPicture().catch(() => {});
    return;
  }

  // Fallback: show mini floating bar + tell user to minimize
  showMiniBar();
  showToast('Minimize your browser — call keeps running 🎙️');
}

function showMiniBar() {
  document.getElementById('miniBar').classList.add('show');
  document.getElementById('pipBtn').classList.add('active');
  updateMiniBar();
}

function hideMiniBar() {
  document.getElementById('miniBar').classList.remove('show');
  document.getElementById('pipBtn').classList.remove('active');
}

function updateMiniBar() {
  const micBtn = document.getElementById('miniMicBtn');
  micBtn.className = 'mini-mic-btn ' + (STATE.isMuted ? 'off' : 'on');
  micBtn.textContent = STATE.isMuted ? '🔇' : '🎙️';
  document.getElementById('miniBarStatus').textContent =
    STATE.isMuted ? 'Muted' : 'Live — speaking';
}

function onVisibilityChange() {
  if (document.hidden) {
    // User switched away from tab
    PIP_STATE.isBackground = true;
    document.getElementById('bgIndicator').classList.add('show');
    // Audio continues automatically — browser keeps JS running
    // Show notification if we have permission
    if (PIP_STATE.notifGranted) {
      new Notification('TLDS LIVE — Call in progress 🎙️', {
        body: (STATE.currentMeeting?.title || 'Meeting') + ' is still running. Tap to return.',
        icon: '',
        tag: 'tlds-call',
        renotify: false,
        silent: true,
      });
    }
  } else {
    // User returned to tab
    PIP_STATE.isBackground = false;
    document.getElementById('bgIndicator').classList.remove('show');
    hideMiniBar();
  }
}

function returnToCall() {
  window.focus();
  document.getElementById('bgIndicator').classList.remove('show');
}

// Wake Lock API — prevents phone screen from sleeping during call
async function requestWakeLock() {
  if ('wakeLock' in navigator) {
    try {
      PIP_STATE.wakeLock = await navigator.wakeLock.request('screen');
      PIP_STATE.wakeLock.addEventListener('release', () => {
        // Re-request if call still active
        if (STATE.currentMeeting) requestWakeLock();
      });
    } catch(e) { /* Wake lock not available, no problem */ }
  }
}

function releaseWakeLock() {
  if (PIP_STATE.wakeLock) {
    PIP_STATE.wakeLock.release();
    PIP_STATE.wakeLock = null;
  }
}

async function requestNotifPermission() {
  document.getElementById('notifBanner').classList.remove('show');
  const result = await Notification.requestPermission();
  if (result === 'granted') {
    PIP_STATE.notifGranted = true;
    showToast("Notifications enabled ✅ We'll alert you when minimized.");
  }
}

// Clean up when leaving room
function cleanupBackgroundMode() {
  document.removeEventListener('visibilitychange', onVisibilityChange);
  if (PIP_STATE.animFrame) cancelAnimationFrame(PIP_STATE.animFrame);
  if (PIP_STATE.pipActive) document.exitPictureInPicture().catch(() => {});
  releaseWakeLock();
  document.getElementById('bgIndicator').classList.remove('show');
  document.getElementById('miniBar').classList.remove('show');
}

