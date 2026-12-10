import { useCallback, useEffect, useRef, useState } from 'react';
import { initials } from '../utils/format';

/**
 * "Minimize" the meeting into a small floating window (picture-in-picture) so members can use other apps and
 * still see who is speaking. The meeting audio keeps playing from this page as usual.
 *
 * The floating window shows a small live canvas: the presenter's screen or the active speaker's camera when
 * there is one, otherwise a name card with a speaking indicator. Pages that play audio are not slowed down by
 * the browser when in the background, so the picture keeps updating.
 */
const W = 640, H = 360;

export function usePip(room) {
  const supported = typeof document !== 'undefined' && !!document.pictureInPictureEnabled
    && typeof HTMLCanvasElement !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
  const [active, setActive] = useState(false);
  const roomRef = useRef(room);
  roomRef.current = room;
  const s = useRef({ video: null, canvas: null, timer: null, srcVideos: new Map() });

  const sourceVideo = (stream) => {
    const map = s.current.srcVideos;
    let v = map.get(stream.id);
    if (!v) {
      v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.autoplay = true; v.srcObject = stream;
      v.play().catch(() => {});
      map.set(stream.id, v);
    }
    return v;
  };

  const draw = () => {
    const c = s.current.canvas, r = roomRef.current;
    if (!c) return;
    const g = c.getContext('2d');
    const me = r.me?.id;
    const list = r.participants || [];
    const presenter = list.find((p) => p.sharing && p.id !== me);
    const focusId = presenter?.id || (r.activeUid && r.activeUid !== me ? r.activeUid : null)
      || list.find((p) => p.isHost && p.id !== me)?.id || list.find((p) => p.id !== me)?.id || me;
    const person = list.find((p) => p.id === focusId);
    const stream = focusId && focusId !== me ? r.remote?.[focusId] : null;

    g.fillStyle = '#0B2B1D'; g.fillRect(0, 0, W, H);
    let drewVideo = false;
    if (stream && stream.getVideoTracks().some((t) => t.readyState === 'live')) {
      const v = sourceVideo(stream);
      if (v.videoWidth) {
        const cover = Math.max(W / v.videoWidth, H / v.videoHeight), contain = Math.min(W / v.videoWidth, H / v.videoHeight);
        const sc = presenter ? contain : cover; // show a whole shared screen; fill the frame with a camera
        const w = v.videoWidth * sc, h = v.videoHeight * sc;
        g.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
        drewVideo = true;
      }
    }
    const name = person?.name || 'TLDS LIVE';
    const speaking = r.activeUid && r.activeUid === focusId;
    if (!drewVideo) {
      g.beginPath(); g.arc(W / 2, H / 2 - 30, 70, 0, Math.PI * 2);
      g.fillStyle = '#145C3A'; g.fill();
      if (speaking) { g.lineWidth = 8; g.strokeStyle = '#2FBF7A'; g.stroke(); }
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '700 56px Inter, system-ui, sans-serif'; g.fillText(initials(name), W / 2, H / 2 - 28);
      g.font = '600 30px Inter, system-ui, sans-serif'; g.fillText(name.slice(0, 32), W / 2, H / 2 + 80);
      g.font = '500 20px Inter, system-ui, sans-serif'; g.fillStyle = '#9db3a5';
      g.fillText(speaking ? 'Speaking' : (r.meeting?.title || '').slice(0, 44), W / 2, H / 2 + 118);
    } else {
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(12, H - 52, Math.min(W - 24, 30 + name.length * 14), 40);
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = '600 22px Inter, system-ui, sans-serif';
      g.fillText(`${speaking ? '● ' : ''}${name}${presenter ? ' (presenting)' : ''}`.slice(0, 40), 26, H - 32);
    }
    g.fillStyle = '#E5484D'; g.beginPath(); g.arc(28, 28, 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = '700 18px Inter, system-ui, sans-serif'; g.fillText('LIVE', 44, 29);
  };

  const cleanup = useCallback(() => {
    const st = s.current;
    clearInterval(st.timer); st.timer = null;
    st.srcVideos.forEach((v) => { v.srcObject = null; });
    st.srcVideos.clear();
    st.video?.remove(); st.video = null; st.canvas = null;
    setActive(false);
  }, []);

  const enter = useCallback(async () => {
    if (!supported) throw new Error('unsupported');
    if (document.pictureInPictureElement) return;
    const st = s.current;
    st.canvas = document.createElement('canvas');
    st.canvas.width = W; st.canvas.height = H;
    draw();
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.autoplay = true;
    v.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none;bottom:0;left:0';
    v.srcObject = st.canvas.captureStream(12);
    document.body.appendChild(v);
    st.video = v;
    st.timer = setInterval(draw, 90);
    v.addEventListener('leavepictureinpicture', cleanup, { once: true });
    try {
      await v.play();
      await v.requestPictureInPicture();
      setActive(true);
    } catch (e) { cleanup(); throw e; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, cleanup]);

  const exit = useCallback(async () => {
    if (document.pictureInPictureElement) await document.exitPictureInPicture().catch(() => {});
    cleanup();
  }, [cleanup]);

  // Browsers that support it open the floating window by themselves when the member switches apps.
  useEffect(() => {
    if (!supported || room.phase !== 'joined' || !('mediaSession' in navigator)) return undefined;
    try { navigator.mediaSession.setActionHandler('enterpictureinpicture', () => { enter().catch(() => {}); }); } catch { /* not supported */ }
    return () => { try { navigator.mediaSession.setActionHandler('enterpictureinpicture', null); } catch { /* ignore */ } };
  }, [supported, room.phase, enter]);

  // Leaving the meeting closes the window.
  useEffect(() => { if (room.phase !== 'joined' && active) exit(); }, [room.phase, active, exit]);
  useEffect(() => () => { if (document.pictureInPictureElement === s.current.video) document.exitPictureInPicture().catch(() => {}); cleanup(); }, [cleanup]);

  return { supported, active, enter, exit };
}
