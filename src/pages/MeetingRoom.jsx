import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Circle, Crown, Download, NotebookPen, Pencil, PictureInPicture2, UserPlus, Users, WifiOff, X } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { usePip } from '../hooks/usePip';
import { meetingLabel, meetingLink, renameMeeting } from '../services/meetings';
import { useAuth } from '../context/AuthContext';
import { useMeetingRoom } from '../hooks/useMeetingRoom';
import { useMusic } from '../hooks/useMusic';
import MusicPanel from '../components/meetings/MusicPanel';
import { PageLoader, Spinner } from '../components/common/States';
import PreJoin from '../components/meetings/PreJoin';
import VideoStage from '../components/meetings/VideoStage';
import ControlBar from '../components/meetings/ControlBar';
import AudioSinks from '../components/meetings/AudioSinks';
import Reactions from '../components/meetings/Reactions';
import { ChatPanel, InfoPanel, NotesPanel, PeoplePanel, SettingsPanel } from '../components/meetings/Panels';
import { fmtDuration, toDate } from '../utils/format';

function Message({ title, text, children }) {
  return (
    <div className="room-message"><h1 className="serif">{title}</h1><p className="muted">{text}</p>{children}</div>
  );
}

function Timer({ since }) {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  return <span className="mono">{fmtDuration((Date.now() - since) / 1000)}</span>;
}

function UploadBar({ room, light }) {
  if (!room.upload) return null;
  return (
    <div className={`upload-bar ${light ? 'light' : ''}`} role="status">
      {room.upload.error
        ? <>{room.upload.error} <button onClick={room.retryUpload}>Retry</button> <button onClick={room.saveUploadToDevice}><Download size={13} /> Save to device</button></>
        : <>Uploading recording… {room.upload.progress}% Keep this page open.<i style={{ width: `${room.upload.progress}%` }} /></>}
    </div>
  );
}

export default function MeetingRoom() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, profile, canHost, isAdmin } = useAuth();
  const room = useMeetingRoom(id, user, profile);
  const music = useMusic({ meetingId: id, uid: user.uid, enabled: room.phase === 'joined', serverNow: room.serverNow, activeUid: room.activeUid, canModerate: room.canModerate });
  const [panel, setPanel] = useState(null);
  const toast = useToast();
  const pip = usePip(room);
  const [view, setView] = useState('grid');
  const seen = useRef(0);
  const joinedAt = useRef(Date.now());
  const autoSpot = useRef(false);

  useEffect(() => { if (room.phase === 'joined') joinedAt.current = Date.now(); }, [room.phase]);
  // Big meetings: switch to speaker view once, so the speaker is always visible.
  useEffect(() => { if (room.participants.length > 12 && !autoSpot.current) { autoSpot.current = true; setView('spotlight'); } }, [room.participants.length]);
  useEffect(() => { if (panel === 'chat') seen.current = room.messages.length; }, [panel, room.messages.length]);
  const unreadChat = panel === 'chat' ? 0 : Math.max(0, room.messages.filter((m) => m.senderId !== user.uid).length - seen.current);
  // Send the meeting music to the chosen speaker too.
  useEffect(() => { const a = music.audioProps.ref.current; if (a?.setSinkId && room.prefs.speakerId !== undefined) a.setSinkId(room.prefs.speakerId || '').catch(() => {}); }, [room.prefs.speakerId, music.state?.url, music.audioProps.ref]);
  // "Projector": when someone puts up new notes (a scripture, a point), show it on everyone's screen.
  const [notesNew, setNotesNew] = useState(false);
  const notesText = useRef(null);
  useEffect(() => {
    const t = room.notes.text || '';
    if (notesText.current === null) { notesText.current = t; return; }
    if (t !== notesText.current && t.trim() && room.notes.updatedBy !== user.uid && panel !== 'notes') setNotesNew(true);
    notesText.current = t;
  }, [room.notes.text, room.notes.updatedBy, user.uid, panel]);
  useEffect(() => { if (panel === 'notes') setNotesNew(false); }, [panel]);
  // Record the meeting music too: hand the music player to this device's recorder while it records.
  useEffect(() => { room.setRecordingMusic(room.recording.active ? music.audioProps.ref.current : null); }, [room.recording.active, music.state?.url]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { room.setRecordingMusicLevel(music.state?.playing ? (music.ducked ? 0.25 : 0.8) : 0); }, [music.state?.playing, music.ducked]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { document.title = room.meeting?.title ? `${meetingLabel(room.meeting)} · TLDS LIVE` : 'TLDS LIVE'; return () => { document.title = 'TLDS LIVE'; }; }, [room.meeting?.title]);

  const { meeting, phase } = room;
  if (meeting === undefined) return <PageLoader />;
  if (meeting === null) return <Message title="Meeting not found" text="This meeting link is no longer valid. It may have been cancelled."><button className="btn primary" onClick={() => nav('/meetings')}>Back to meetings</button></Message>;
  if (phase === 'removed') return <Message title="You were removed" text="The host removed you from this meeting."><UploadBar room={room} light /><button className="btn primary" onClick={() => nav('/')}>Go home</button></Message>;
  if (phase === 'replaced') return <Message title="Joined elsewhere" text="You joined this meeting from another device or tab."><UploadBar room={room} light /><button className="btn primary" onClick={() => nav('/meetings')}>Back to meetings</button></Message>;
  if (phase === 'dropped') return <Message title="Connection lost" text="We could not reconnect you. Check your internet connection, then rejoin."><UploadBar room={room} light /><div className="row gap"><button className="btn primary" onClick={room.rejoinNow}>Rejoin</button><button className="btn-dark" onClick={() => nav('/meetings')}>Back to meetings</button></div></Message>;
  if (phase === 'left') {
    return (
      <Message title={meeting.status === 'ended' ? 'The meeting has ended' : 'You left the meeting'} text={room.upload && !room.upload.error ? 'Your recording is uploading. Keep this page open until it finishes.' : 'Thanks for joining. God bless you.'}>
        <UploadBar room={room} light />
        <div className="row gap"><button className="btn primary" onClick={() => nav('/')}>Go home</button>{meeting.status === 'live' && <button className="btn-dark" onClick={() => window.location.reload()}>Rejoin</button>}</div>
      </Message>
    );
  }
  if (phase !== 'joined' && phase !== 'rejoining') return <PreJoin room={room} profile={profile} canHost={canHost} />;

  const startedAt = toDate(meeting.startedAt)?.getTime() || joinedAt.current;
  const close = () => setPanel(null);
  const showRec = room.recording.active || (meeting.recording && room.recorderPresent);
  const invite = async () => {
    const link = meetingLink(id);
    const text = `Join "${room.meeting?.title || 'our meeting'}" live on TLDS LIVE`;
    try {
      if (navigator.share) { await navigator.share({ title: room.meeting?.title || 'TLDS LIVE meeting', text, url: link }); return; }
    } catch (e) { if (e?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${text}: ${link}`); toast('Meeting link copied. Paste it into WhatsApp or Telegram.', 'success'); }
    catch { window.prompt('Copy this meeting link:', link); }
  };
  const setMessageTitle = async () => {
    const cur = meeting.program && meeting.title === meeting.program ? '' : meeting.title || '';
    const t = window.prompt(meeting.program ? `Message title for this ${meeting.program}` : 'Meeting title', cur);
    if (t === null) return;
    try { await renameMeeting(id, { program: meeting.program || '', title: t.trim().slice(0, 150) }); toast('Title saved. The recording will use it.', 'success'); }
    catch { toast('Could not save the title.', 'error'); }
  };
  const firstLine = (room.notes.text || '').split('\n').map((l) => l.trim()).filter(Boolean).pop() || '';
  const minimize = async () => {
    if (pip.active) { await pip.exit(); return; }
    if (!pip.supported) { toast('This browser cannot show a floating window. You can still switch apps: the meeting sound keeps playing.', 'info'); return; }
    try { await pip.enter(); toast('Meeting minimized. Switch to any app: you will still hear everything.', 'success'); }
    catch { toast('Could not open the floating window. You can still switch apps: the meeting sound keeps playing.', 'info'); }
  };

  return (
    <div className="room">
      <header className="room-head">
        <span className="room-brand">TLDS LIVE</span>
        {meeting.program && meeting.title !== meeting.program && <span className="room-program">{meeting.program}</span>}
        <h1>{meeting.title}</h1>
        {room.isHost && <button className="head-btn icon" onClick={setMessageTitle} aria-label={meeting.program ? 'Set the message title' : 'Rename the meeting'} title={meeting.program ? 'Set the message title' : 'Rename'}><Pencil size={15} /></button>}
        <span className="live-pill"><span />LIVE</span>
        <Timer since={startedAt} />
        {showRec && (
          <span className="rec-pill" title={room.recording.active ? 'You are recording this meeting' : `${room.recordingByName || 'A moderator'} is recording`}>
            <Circle size={10} fill="currentColor" /> REC{room.recording.active ? <> <Timer since={room.recording.startedAt} /></> : ''}
          </span>
        )}
        {(room.quality === 'poor' || room.quality === 'lost') && <span className="weak-pill" title="Your connection is weak"><WifiOff size={13} /> Weak network</span>}
        {music.state?.url && (room.canModerate || isAdmin
          ? <button className="music-chip" onClick={() => setPanel('music')} aria-label="Open music panel">&#9835; {music.state.title}{music.state.playing ? '' : ' (paused)'}</button>
          : <span className="music-chip">&#9835; {music.state.title}{music.state.playing ? '' : ' (paused)'}</span>)}
        <span className="grow" />
        <button className="head-btn" onClick={invite} aria-label="Invite people: share the meeting link" title="Invite"><UserPlus size={17} /><span>Invite</span></button>
        <button className="head-btn" onClick={minimize} aria-label={pip.active ? 'Return to the full meeting' : 'Minimize: keep the meeting in a small floating window'} title="Minimize" aria-pressed={pip.active}><PictureInPicture2 size={17} /><span>{pip.active ? 'Restore' : 'Minimize'}</span></button>
        <button className="count" onClick={() => setPanel(panel === 'people' ? null : 'people')} aria-label={`${room.participants.length} participants`}><Users size={16} /> {room.participants.length}</button>
      </header>

      {phase === 'rejoining' && <div className="upload-bar warn" role="status"><Spinner label="Reconnecting" /> Connection dropped. Reconnecting you automatically…</div>}
      {phase === 'joined' && room.link === 'reconnecting' && <div className="upload-bar warn" role="status">Connection unstable, reconnecting…</div>}
      {room.canClaimHost && <div className="upload-bar" role="status"><Crown size={13} /> The host has left. <button onClick={() => room.host.claim().catch(() => {})}>Become host</button></div>}
      <UploadBar room={room} />
      {notesNew && firstLine && (
        <div className="notes-flash" role="status">
          <NotebookPen size={16} />
          <button className="notes-flash-text" onClick={() => setPanel('notes')}><small>Shared notes</small><span>{firstLine.length > 140 ? `${firstLine.slice(0, 139)}…` : firstLine}</span></button>
          <button className="icon-btn dark sm" onClick={() => setNotesNew(false)} aria-label="Hide"><X size={15} /></button>
        </div>
      )}

      <div className={`stage ${panel ? 'with-panel' : ''}`}>
        <VideoStage participants={room.participants} remote={room.remote} localVideo={room.localVideo} uid={user.uid} activeUid={room.activeUid} view={view} onTargets={room.setVideoTargets} dataSaver={!!room.prefs.dataSaver} />
        <Reactions items={room.reactions} />
        {panel === 'chat' && <ChatPanel room={room} uid={user.uid} onClose={close} />}
        {panel === 'people' && <PeoplePanel room={room} uid={user.uid} onClose={close} />}
        {panel === 'info' && <InfoPanel room={room} uid={user.uid} onClose={close} />}
        {panel === 'settings' && <SettingsPanel room={room} onClose={close} />}
        {panel === 'music' && (room.canModerate || isAdmin) && <MusicPanel music={music} canModerate={room.canModerate} canAdd={canHost} isAdmin={isAdmin} profile={profile} onClose={close} />}
        {panel === 'notes' && <NotesPanel room={room} uid={user.uid} onClose={close} canEdit={room.canEditNotes} />}
      </div>

      <ControlBar room={room} panel={panel} setPanel={setPanel} view={view} setView={setView} unreadChat={unreadChat} canMusic={room.canModerate || isAdmin} />
      <AudioSinks remote={room.remoteAudio} sinkId={room.prefs.speakerId} />
      <audio {...music.audioProps} />
      {music.blocked && <button className="audio-banner" style={{ top: 'calc(104px + var(--safe-t))' }} onClick={music.unblock}>Tap to hear the music</button>}
    </div>
  );
}
