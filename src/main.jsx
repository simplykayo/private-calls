import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Peer from 'peerjs';
import './styles.css';

const FILTERS = [
  { name: 'Original', css: 'none' },
  { name: 'Warm film', css: 'sepia(.22) saturate(1.18) contrast(1.05)' },
  { name: 'Soft glow', css: 'brightness(1.12) contrast(.9) saturate(1.08)' },
  { name: 'Rose', css: 'sepia(.12) saturate(1.28) hue-rotate(320deg)' },
  { name: 'Cool tone', css: 'saturate(1.12) hue-rotate(12deg) contrast(1.06)' },
  { name: 'Noir', css: 'grayscale(1) contrast(1.18)' },
  { name: 'Fade', css: 'contrast(.86) brightness(1.12) saturate(.72)' },
  { name: 'Golden', css: 'sepia(.3) saturate(1.35) brightness(1.05)' },
  { name: 'Dream', css: 'brightness(1.1) saturate(.82) hue-rotate(325deg)' },
  { name: 'Vivid', css: 'saturate(1.65) contrast(1.12)' },
  { name: 'Midnight', css: 'brightness(.78) contrast(1.22) saturate(1.12)' },
  { name: 'Invert', css: 'invert(1) hue-rotate(180deg)' },
];
const makeCode = () => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);

function App() {
  const [screen, setScreen] = useState('home');
  const [roomCode, setRoomCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [filter, setFilter] = useState(0);
  const [intensity, setIntensity] = useState(100);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [facing, setFacing] = useState('user');
  const [status, setStatus] = useState('');
  const [participants, setParticipants] = useState([]);
  const [copied, setCopied] = useState(false);
  const localVideo = useRef(null);
  const localStream = useRef(null);
  const peerRef = useRef(null);
  const callsRef = useRef(new Map());
  const remoteStreams = useRef(new Map());
  const remoteEls = useRef(new Map());
  const isHost = useRef(false);
  const roomCodeRef = useRef('');

  const stopMedia = useCallback(() => {
    localStream.current?.getTracks().forEach(track => track.stop());
    localStream.current = null;
  }, []);

  const endRoom = useCallback(() => {
    callsRef.current.forEach(call => call.close());
    callsRef.current.clear();
    peerRef.current?.destroy();
    peerRef.current = null;
    remoteStreams.current.clear();
    setParticipants([]);
    stopMedia();
    setScreen('home');
    setStatus('');
    setRoomCode('');
    setCameraOff(false);
    setMuted(false);
  }, [stopMedia]);

  const startMedia = useCallback(async (direction = 'user') => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: { facingMode: direction, width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    localStream.current = stream;
    if (localVideo.current) localVideo.current.srcObject = stream;
    return stream;
  }, []);

  const attachRemote = useCallback((peerId, stream) => {
    remoteStreams.current.set(peerId, stream);
    setParticipants([...remoteStreams.current.keys()]);
    const call = callsRef.current.get(peerId);
    if (call) call.on('close', () => {
      remoteStreams.current.delete(peerId);
      callsRef.current.delete(peerId);
      setParticipants([...remoteStreams.current.keys()]);
    });
  }, []);

  const hostIncoming = useCallback((peer, stream) => {
    peer.on('call', incoming => {
      incoming.answer(stream);
      callsRef.current.set(incoming.peer, incoming);
      incoming.on('stream', remote => {
        attachRemote(incoming.peer, remote);
        // Send this participant's stream to everyone already in the room.
        for (const [id] of remoteStreams.current) {
          if (id !== incoming.peer) {
            const relay = peer.call(id, remote, { metadata: { participantId: incoming.peer } });
            if (relay) callsRef.current.set(id + ':' + incoming.peer, relay);
          }
        }
        // Send existing participants to the newly joined peer.
        for (const [id, existingStream] of remoteStreams.current) {
          if (id !== incoming.peer) {
            const relay = peer.call(incoming.peer, existingStream, { metadata: { participantId: id } });
            if (relay) callsRef.current.set(incoming.peer + ':' + id, relay);
          }
        }
      });
      incoming.on('close', () => {
        remoteStreams.current.delete(incoming.peer);
        setParticipants([...remoteStreams.current.keys()]);
      });
    });
  }, [attachRemote]);

  const createRoom = async (attempt = 0) => {
    if (attempt >= 8) { setStatus('Could not reserve a room code. Please try again.'); return; }
    setStatus('Starting your camera…');
    try {
      const stream = localStream.current || await startMedia();
      const code = makeCode();
      const peer = new Peer(code, { debug: 1 });
      peerRef.current = peer;
      isHost.current = true;
      peer.on('open', id => {
        roomCodeRef.current = id;
        setRoomCode(id);
        setScreen('call');
        setStatus('');
        hostIncoming(peer, stream);
      });
      peer.on('error', error => {
        if (error.type === 'unavailable-id') {
          peer.destroy();
          peerRef.current = null;
          createRoom(attempt + 1);
        } else {
          setStatus('Connection issue. Check your network and try again.');
        }
      });
    } catch (error) {
      setStatus(error.name === 'NotAllowedError' ? 'Camera and microphone permission is needed to create a room.' : 'Could not start your camera. Check that it is available.');
    }
  };

  const joinRoom = async (code = joinCode) => {
    const clean = code.replace(/\D/g, '');
    if (!/^\d{6}$/.test(clean)) { setStatus('Enter a valid 6-digit room code.'); return; }
    setStatus('Joining room…');
    try {
      const stream = await startMedia();
      const peer = new Peer();
      peerRef.current = peer;
      isHost.current = false;
      peer.on('call', incoming => {
        incoming.answer(stream);
        incoming.on('stream', remote => {
          const participantId = incoming.metadata?.participantId || incoming.peer;
          attachRemote(participantId, remote);
        });
      });
      peer.on('open', () => {
        const call = peer.call(clean, stream);
        if (!call) { setStatus('Room not found. Check the code and try again.'); return; }
        callsRef.current.set(clean, call);
        call.on('stream', remote => attachRemote(clean, remote));
        call.on('close', () => setStatus('The room host has ended the call.'));
        call.on('error', () => setStatus('Could not connect to that room.'));
        setRoomCode(clean);
        setScreen('call');
        setStatus('');
      });
      peer.on('error', error => setStatus(error.type === 'peer-unavailable' ? 'Room not found. Check the code and try again.' : 'Could not connect. Please try again.'));
    } catch (error) {
      setStatus(error.name === 'NotAllowedError' ? 'Camera and microphone permission is needed to join.' : 'Could not start your camera. Check that it is available.');
    }
  };

  useEffect(() => {
    if (screen === 'call' && localVideo.current && localStream.current) {
      localVideo.current.srcObject = localStream.current;
    }
  }, [screen]);

  useEffect(() => () => {
    callsRef.current.forEach(call => call.close());
    peerRef.current?.destroy();
    stopMedia();
  }, [stopMedia]);

  const toggleTrack = (kind) => {
    const track = localStream.current?.getTracks().find(t => t.kind === kind);
    if (!track) return;
    track.enabled = !track.enabled;
    if (kind === 'audio') setMuted(!track.enabled);
    else setCameraOff(!track.enabled);
  };

  const switchCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const next = facing === 'user' ? 'environment' : 'user';
      const replacement = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next }, audio: false });
      const track = replacement.getVideoTracks()[0];
      const old = localStream.current.getVideoTracks()[0];
      for (const call of callsRef.current.values()) {
        const sender = call.peerConnection?.getSenders().find(s => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(track);
      }
      localStream.current.removeTrack(old);
      localStream.current.addTrack(track);
      old?.stop();
      replacement.getAudioTracks().forEach(t => t.stop());
      setFacing(next);
      if (localVideo.current) localVideo.current.srcObject = localStream.current;
    } catch { setStatus('Camera switching is not available on this device.'); }
  };

  const copy = async (value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { setStatus('Clipboard access is unavailable.'); }
  };

  const inviteUrl = roomCode ? window.location.origin + window.location.pathname + '?room=' + roomCode : '';
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('room');
    if (code && /^\d{6}$/.test(code)) setJoinCode(code);
  }, []);

  const videoFilter = FILTERS[filter].css === 'none' ? 'none' : FILTERS[filter].css;
  const videoStyle = { filter: videoFilter, opacity: intensity / 100 };

  return <main className="app-shell">
    <header className="topbar">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); if (screen === 'call') endRoom(); }}><span className="brand-mark">g</span> gather<span className="brand-dot">.</span></a>
      <span className="top-note">PRIVATE VIDEO ROOMS</span>
      <button className="quiet-button" onClick={() => setScreen('home')}>Home</button>
    </header>

    {screen === 'home' ? <section className="home">
      <div className="intro">
        <span className="eyebrow"><i/> A little space to catch up</span>
        <h1>Good calls.<br/><em>No noise.</em></h1>
        <p>Make a room, share a code, and see each other. That's it.</p>
      </div>
      <div className="room-panel">
        <div className="room-action create">
          <div className="action-index">01 / HOST</div>
          <h2>Start a room</h2>
          <p>Get a private six-digit code and invite your people.</p>
          <button className="primary-button" onClick={createRoom}>Create a room <span>↗</span></button>
        </div>
        <div className="panel-rule"/>
        <div className="room-action join">
          <div className="action-index">02 / JOIN</div>
          <h2>Have a code?</h2>
          <p>Enter the six digits your friend shared with you.</p>
          <div className="join-row">
            <input aria-label="Six-digit room code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000 000" value={joinCode} onChange={e => setJoinCode(e.target.value.replace(/\D/g, '').slice(0,6))} onKeyDown={e => e.key === 'Enter' && joinRoom()}/>
            <button className="dark-button" onClick={() => joinRoom()}>Join room <span>→</span></button>
          </div>
        </div>
      </div>
      {status && <p className="status-message" role="status">{status}</p>}
      <div className="home-foot"><span>VIDEO ONLY. NO CHAT.</span><span>BUILT FOR THE PEOPLE YOU KNOW.</span></div>
    </section> : <section className="call-layout">
      <div className="call-heading">
        <div><span className="eyebrow"><i/> ROOM IN SESSION</span><h1>You're in the room.</h1></div>
        <div className="room-code"><span>ROOM CODE</span><strong>{roomCode.slice(0,3)} {roomCode.slice(3)}</strong><button onClick={() => copy(inviteUrl)}>{copied ? 'Copied' : 'Copy invite'}</button></div>
      </div>
      <div className="stage">
        <div className="video-tile local-tile">
          <video ref={localVideo} autoPlay muted playsInline style={videoStyle}/>
          <span className="tile-label">You {muted ? '· muted' : ''}</span>
        </div>
        {[...remoteStreams.current.entries()].map(([id]) => <RemoteTile key={id} id={id} stream={remoteStreams.current.get(id)} filter={FILTERS[filter].css}/>)}
        {participants.length === 0 && <div className="waiting-tile"><div className="waiting-icon">◌</div><h2>Waiting for your people</h2><p>Share your room code to bring everyone in.</p><strong>{roomCode.slice(0,3)} {roomCode.slice(3)}</strong><button onClick={() => copy(inviteUrl)}>{copied ? 'Copied!' : 'Copy invite link'}</button></div>}
      </div>
      <div className="call-bottom">
        <div className="controls">
          <button className={muted ? 'control active' : 'control'} onClick={() => toggleTrack('audio')} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}>{muted ? 'Mic off' : 'Mic on'}</button>
          <button className={cameraOff ? 'control active' : 'control'} onClick={() => toggleTrack('video')} aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}>{cameraOff ? 'Camera off' : 'Camera on'}</button>
          <button className="control" onClick={switchCamera}>Flip camera</button>
          <button className="end-button" onClick={endRoom}>Leave call</button>
        </div>
        <div className="filter-panel">
          <div className="filter-head"><span>CAMERA LOOKS</span><span>{FILTERS[filter].name.toUpperCase()}</span></div>
          <div className="filter-list">{FILTERS.map((item, index) => <button key={item.name} className={filter === index ? 'filter-chip selected' : 'filter-chip'} onClick={() => setFilter(index)}>{item.name}</button>)}</div>
          <label className="intensity">Intensity <input type="range" min="0" max="100" value={intensity} onChange={e => setIntensity(Number(e.target.value))}/><span>{intensity}%</span></label>
        </div>
      </div>
      {status && <p className="status-message" role="status">{status}</p>}
    </section>}
    <footer className="footer"><span>GATHER / 01</span><span>Your camera stays in your browser until you join a call.</span><span>© 2026</span></footer>
  </main>;
}

function RemoteTile({ id, stream, filter }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  return <div className="video-tile remote-tile"><video ref={ref} autoPlay playsInline style={{filter}}/><span className="tile-label">Guest</span></div>;
}

createRoot(document.getElementById('root')).render(<App />);
