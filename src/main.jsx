import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Peer from 'peerjs';
import './styles.css';

const FILTERS = [
  { name: 'Natural', css: 'none' }, { name: 'Cherry gloss', css: 'saturate(1.28) contrast(1.06) sepia(.08) hue-rotate(328deg)' },
  { name: 'Rosé film', css: 'sepia(.2) saturate(1.2) contrast(1.04)' }, { name: 'Soft focus', css: 'brightness(1.1) contrast(.91) saturate(.9)' },
  { name: 'Golden hour', css: 'sepia(.28) saturate(1.32) brightness(1.06)' }, { name: 'Cool morning', css: 'saturate(1.1) hue-rotate(12deg) contrast(1.05)' },
  { name: 'Monochrome', css: 'grayscale(1) contrast(1.15)' }, { name: 'Fade', css: 'contrast(.86) brightness(1.12) saturate(.72)' },
  { name: 'Vivid', css: 'saturate(1.6) contrast(1.1)' }, { name: 'Midnight', css: 'brightness(.78) contrast(1.2) saturate(1.12)' },
  { name: 'Dream', css: 'brightness(1.1) saturate(.82) hue-rotate(325deg)' }, { name: 'Negative', css: 'invert(1) hue-rotate(180deg)' },
];
const makeCode = () => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
const PEER_OPTIONS = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' }
    ]
  }
};
const readPrefs = () => { try { return JSON.parse(localStorage.getItem('gather-preferences') || '{}'); } catch { return {}; } };

function App() {
  const saved = useRef(readPrefs()).current;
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [theme, setTheme] = useState(saved.theme || 'cherry');
  const [mirrorSelf, setMirrorSelf] = useState(saved.mirrorSelf !== false);
  const [videoQuality, setVideoQuality] = useState(saved.videoQuality || '720p');
  const [echoCancellation, setEchoCancellation] = useState(saved.echoCancellation !== false);
  const [noiseSuppression, setNoiseSuppression] = useState(saved.noiseSuppression !== false);
  const [autoGain, setAutoGain] = useState(saved.autoGain !== false);
  const [devices, setDevices] = useState({ audioinput: [], audiooutput: [], videoinput: [] });
  const [audioInput, setAudioInput] = useState(saved.audioInput || '');
  const [audioOutput, setAudioOutput] = useState(saved.audioOutput || '');
  const [cameraInput, setCameraInput] = useState(saved.cameraInput || '');
  const [deviceMessage, setDeviceMessage] = useState('');
  const localVideo = useRef(null);
  const localStream = useRef(null);
  const peerRef = useRef(null);
  const callsRef = useRef(new Map());
  const remoteStreams = useRef(new Map());
  const audioContextRef = useRef(null);

  useEffect(() => {
    const prefs = { theme, mirrorSelf, videoQuality, echoCancellation, noiseSuppression, autoGain, audioInput, audioOutput, cameraInput };
    localStorage.setItem('gather-preferences', JSON.stringify(prefs));
    document.documentElement.dataset.theme = theme;
  }, [theme, mirrorSelf, videoQuality, echoCancellation, noiseSuppression, autoGain, audioInput, audioOutput, cameraInput]);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const grouped = { audioinput: [], audiooutput: [], videoinput: [] };
      list.forEach(d => { if (grouped[d.kind]) grouped[d.kind].push({ deviceId: d.deviceId, label: d.label || (d.kind === 'audioinput' ? 'Microphone' : d.kind === 'audiooutput' ? 'Speaker' : 'Camera') + ' ' + (grouped[d.kind].length + 1) }); });
      setDevices(grouped);
      setAudioInput(current => current || grouped.audioinput[0]?.deviceId || '');
      setAudioOutput(current => current || grouped.audiooutput[0]?.deviceId || '');
      setCameraInput(current => current || grouped.videoinput[0]?.deviceId || '');
    } catch { setDeviceMessage('Could not list devices in this browser.'); }
  }, []);

  useEffect(() => {
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
  }, [refreshDevices]);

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
    window.history.replaceState({}, '', window.location.pathname);
  }, [stopMedia]);

  const mediaConstraints = useCallback((includeAudio = true) => {
    const sizes = { '480p': [640, 480], '720p': [1280, 720], '1080p': [1920, 1080] };
    const [width, height] = sizes[videoQuality] || sizes['720p'];
    return {
      audio: includeAudio ? {
        ...(audioInput ? { deviceId: { exact: audioInput } } : {}),
        echoCancellation, noiseSuppression, autoGainControl: autoGain
      } : false,
      video: {
        ...(cameraInput ? { deviceId: { exact: cameraInput } } : facing === 'environment' ? { facingMode: 'environment' } : { facingMode: 'user' }),
        width: { ideal: width }, height: { ideal: height }
      }
    };
  }, [audioInput, cameraInput, echoCancellation, noiseSuppression, autoGain, videoQuality, facing]);

  const startMedia = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia(mediaConstraints(true));
    localStream.current = stream;
    if (localVideo.current) localVideo.current.srcObject = stream;
    await refreshDevices();
    return stream;
  }, [mediaConstraints, refreshDevices]);

  const attachRemote = useCallback((peerId, stream) => {
    remoteStreams.current.set(peerId, stream);
    setParticipants([...remoteStreams.current.keys()]);
  }, []);

  const hostIncoming = useCallback((peer, stream) => {
    peer.on('call', incoming => {
      callsRef.current.set(incoming.peer, incoming);
      incoming.on('stream', remote => {
        attachRemote(incoming.peer, remote);
        for (const [id] of remoteStreams.current) {
          if (id !== incoming.peer) {
            const relay = peer.call(id, remote, { metadata: { participantId: incoming.peer } });
            if (relay) callsRef.current.set(id + ':' + incoming.peer, relay);
          }
        }
        for (const [id, existingStream] of remoteStreams.current) {
          if (id !== incoming.peer) {
            const relay = peer.call(incoming.peer, existingStream, { metadata: { participantId: id } });
            if (relay) callsRef.current.set(incoming.peer + ':' + id, relay);
          }
        }
      });
      incoming.on('close', () => { remoteStreams.current.delete(incoming.peer); setParticipants([...remoteStreams.current.keys()]); });
      incoming.on('error', () => setStatus('The other camera connection encountered an error. Please rejoin with a new room.'));
      incoming.answer(stream);
    });
  }, [attachRemote]);

  const createRoom = async (attempt = 0) => {
    if (attempt >= 8) { setStatus('Could not reserve a room code. Please try again.'); return; }
    setStatus('Starting your camera…');
    try {
      const stream = localStream.current || await startMedia();
      const peer = new Peer(makeCode(), PEER_OPTIONS);
      peerRef.current = peer;
      peer.on('open', id => {
        setRoomCode(id); setScreen('call'); setStatus('');
        window.history.replaceState({}, '', '?room=' + id);
        hostIncoming(peer, stream);
      });
      peer.on('error', error => {
        if (error.type === 'unavailable-id') { peer.destroy(); peerRef.current = null; createRoom(attempt + 1); }
        else setStatus('Connection issue. Check your network and try again.');
      });
    } catch (error) {
      setStatus(error.name === 'NotAllowedError' ? 'Allow camera and microphone access to start a room.' : 'Could not start your camera. Check your device and permissions.');
    }
  };

  const joinRoom = async (code = joinCode) => {
    const clean = code.replace(/\D/g, '');
    if (!/^\d{6}$/.test(clean)) { setStatus('Enter a valid six-digit room code.'); return; }
    setStatus('Joining room…');
    try {
      const stream = await startMedia();
      const peer = new Peer(undefined, PEER_OPTIONS);
      peerRef.current = peer;
      peer.on('call', incoming => {
        incoming.on('stream', remote => attachRemote(incoming.metadata?.participantId || incoming.peer, remote));
        incoming.on('error', () => setStatus('A participant video connection encountered an error.'));
        incoming.answer(stream);
      });
      peer.on('open', () => {
        const call = peer.call(clean, stream);
        if (!call) { setStatus('Room not found. Check the code and try again.'); return; }
        callsRef.current.set(clean, call);
        call.on('stream', remote => attachRemote(clean, remote));
        call.on('close', () => setStatus('The room host has ended the call.'));
        call.on('error', () => setStatus('Could not connect to that room.'));
        setRoomCode(clean); setScreen('call'); setStatus('');
        window.history.replaceState({}, '', '?room=' + clean);
      });
      peer.on('error', error => setStatus(error.type === 'peer-unavailable' ? 'Room not found. Check the code and try again.' : 'Could not connect. Please try again.'));
    } catch (error) {
      setStatus(error.name === 'NotAllowedError' ? 'Allow camera and microphone access to join.' : 'Could not start your camera. Check your device and permissions.');
    }
  };

  useEffect(() => {
    if (screen === 'call' && localVideo.current && localStream.current) localVideo.current.srcObject = localStream.current;
  }, [screen]);
  useEffect(() => () => { callsRef.current.forEach(call => call.close()); peerRef.current?.destroy(); stopMedia(); }, [stopMedia]);

  const toggleTrack = kind => {
    const track = localStream.current?.getTracks().find(t => t.kind === kind);
    if (!track) return;
    track.enabled = !track.enabled;
    if (kind === 'audio') setMuted(!track.enabled); else setCameraOff(!track.enabled);
  };

  const replaceDevice = async kind => {
    if (!localStream.current) { setDeviceMessage('Device preference saved. It will be used the next time you join.'); return; }
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia(mediaConstraints(true));
      const nextTrack = kind === 'audio' ? nextStream.getAudioTracks()[0] : nextStream.getVideoTracks()[0];
      const oldTrack = localStream.current.getTracks().find(t => t.kind === kind);
      for (const call of callsRef.current.values()) {
        const sender = call.peerConnection?.getSenders().find(s => s.track?.kind === kind);
        if (sender && nextTrack) await sender.replaceTrack(nextTrack);
      }
      if (oldTrack) { localStream.current.removeTrack(oldTrack); oldTrack.stop(); }
      if (nextTrack) { nextTrack.enabled = kind === 'audio' ? !muted : !cameraOff; localStream.current.addTrack(nextTrack); }
      nextStream.getTracks().filter(t => t !== nextTrack).forEach(t => t.stop());
      if (localVideo.current) localVideo.current.srcObject = localStream.current;
      setDeviceMessage(kind === 'audio' ? 'Microphone changed.' : 'Camera changed.');
    } catch { setDeviceMessage('Could not switch device. Check its permission and availability.'); }
  };

  useEffect(() => { if (screen === 'call' && localStream.current && audioInput) replaceDevice('audio'); }, [audioInput, screen]);
  useEffect(() => { if (screen === 'call' && localStream.current && cameraInput) replaceDevice('video'); }, [cameraInput, screen]);
  useEffect(() => { if (screen === 'call' && localStream.current) replaceDevice('audio'); }, [echoCancellation, noiseSuppression, autoGain]);

  const switchCamera = async () => {
    const next = facing === 'user' ? 'environment' : 'user';
    setCameraInput('');
    setFacing(next);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next }, audio: false });
      const track = stream.getVideoTracks()[0];
      const old = localStream.current.getVideoTracks()[0];
      for (const call of callsRef.current.values()) {
        const sender = call.peerConnection?.getSenders().find(s => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(track);
      }
      localStream.current.removeTrack(old); localStream.current.addTrack(track); old?.stop();
      if (localVideo.current) localVideo.current.srcObject = localStream.current;
    } catch { setStatus('Camera switching is not available on this device.'); }
  };

  const resetSettings = () => { setTheme('cherry'); setMirrorSelf(true); setVideoQuality('720p'); setEchoCancellation(true); setNoiseSuppression(true); setAutoGain(true); setAudioInput(''); setAudioOutput(''); setCameraInput(''); setDeviceMessage('Preferences restored to their defaults.'); };

  const copy = async value => {
    try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { setStatus('Clipboard access is unavailable.'); }
  };

  const testSpeaker = async () => {
    let context;
    try {
      context = new AudioContext(audioOutput && typeof AudioContext.prototype.setSinkId === 'function' ? { sinkId: audioOutput } : undefined);
      audioContextRef.current?.close();
      audioContextRef.current = context;
      await context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 660;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.42);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.45);
      setDeviceMessage('Playing a short tone through the selected output.');
    } catch { setDeviceMessage('Speaker test is unavailable in this browser.'); }
  };

  const inviteUrl = roomCode ? window.location.origin + window.location.pathname + '?room=' + roomCode : '';
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('room');
    if (code && /^\d{6}$/.test(code)) setJoinCode(code);
  }, []);

  const activeFilter = FILTERS[filter];
  const videoStyle = { filter: activeFilter.css, opacity: intensity / 100, transform: mirrorSelf && facing === 'user' ? 'scaleX(-1)' : 'none' };

  return <main className={'app-shell theme-' + theme}>
    <header className="topbar">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); if (screen === 'call') endRoom(); else setScreen('home'); }}><span className="brand-mark">M</span><span>Morrow<span className="brand-dot">.</span></span></a>
      <span className="top-note">PRIVATE VIDEO ROOMS <span className="top-note-dot">•</span> NO CHAT</span>
      <div className="top-actions"><button className="quiet-button" onClick={() => setScreen('home')}>Home</button><button className="settings-trigger" aria-label="Open settings" title="Settings" onClick={() => { setSettingsOpen(true); refreshDevices(); }}>⚙</button></div>
    </header>

    {screen === 'home' ? <section className="home">
      <div className="intro">
        <span className="eyebrow"><i/> {theme === 'noir' ? 'SIGNAL OPEN · PEOPLE CONNECTED' : theme === 'sunroom' ? 'A BRIGHTER WAY TO CATCH UP' : 'A little space to catch up'}</span>
        <h1>{theme === 'cherry' ? <>Meet me<br/><em>under the cherry tree.</em></> : theme === 'minimal' ? <>Good calls.<br/><em>No noise.</em></> : theme === 'noir' ? <>The room is<br/><em>yours.</em></> : <>Make room<br/><em>for good days.</em></>}</h1>
        <p>{theme === 'cherry' ? 'A room for your favourite people. Just faces, voices, and time together.' : theme === 'minimal' ? 'Make a room, share a code, and see each other. That’s it.' : theme === 'noir' ? 'A direct line to your people. No feed, no chatter, just the signal.' : 'Bring your favourite faces together for a little sunshine, wherever you are.'}</p>
        <div className="intro-stamp"><span>✳</span><span>JUST YOU<br/>AND YOUR PEOPLE</span></div>
      </div>
      <div className="room-panel">
        <div className="room-panel-top"><span>YOUR LITTLE CORNER</span><span>01 — 02</span></div>
        <div className="room-action create">
          <div className="action-index">01 / HOST</div><h2>Open a room</h2><p>Make a private space and invite your people in.</p>
          <button className="primary-button" onClick={createRoom}>Create a room <span>↗</span></button>
        </div>
        <div className="panel-rule"/>
        <div className="room-action join">
          <div className="action-index">02 / JOIN</div><h2>Have a room code?</h2><p>Enter the six digits your friend shared with you.</p>
          <div className="join-row"><input aria-label="Six-digit room code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000 000" value={joinCode} onChange={e => setJoinCode(e.target.value.replace(/\D/g, '').slice(0,6))} onKeyDown={e => e.key === 'Enter' && joinRoom()}/><button className="dark-button" onClick={() => joinRoom()}>Join room <span>→</span></button></div>
        </div>
        <div className="room-panel-foot"><span>✿ A PRIVATE PLACE</span><span>UP TO 6 PEOPLE</span></div>
      </div>
      {status && <p className="status-message" role="status">{status}</p>}
      <div className="home-foot"><span>VIDEO ONLY. NO CHAT.</span><span>MADE FOR THE PEOPLE YOU KNOW.</span></div>
    </section> : <section className="call-layout">
      <div className="call-heading"><div><span className="eyebrow"><i/> ROOM IN SESSION</span><h1>You're in the room.</h1><p className="call-subtitle">Take your time. You're right where you need to be.</p></div>
        <div className="room-code"><span>ROOM CODE</span><strong>{roomCode.slice(0,3)} {roomCode.slice(3)}</strong><button onClick={() => copy(inviteUrl)}>{copied ? 'Copied ✓' : 'Copy invite ↗'}</button></div>
      </div>
      <div className="stage">
        <div className="video-tile local-tile"><video ref={localVideo} autoPlay muted playsInline style={videoStyle}/><span className="tile-label">You {muted ? '· muted' : ''}</span><span className="video-corner">✳</span></div>
        {[...remoteStreams.current.entries()].map(([id, stream]) => <RemoteTile key={id} id={id} stream={stream} filter={activeFilter.css} outputDeviceId={audioOutput}/>)}
        {participants.length === 0 && <div className="waiting-tile"><div className="waiting-art">✿</div><h2>Saving you a seat.</h2><p>Share the room code and your people can join.</p><strong>{roomCode.slice(0,3)} {roomCode.slice(3)}</strong><button onClick={() => copy(inviteUrl)}>{copied ? 'Copied!' : 'Copy invite link ↗'}</button></div>}
      </div>
      <div className="call-bottom">
        <div className="controls">
          <button className={muted ? 'control active' : 'control'} onClick={() => toggleTrack('audio')} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}><span>{muted ? '◌' : '♫'}</span>{muted ? 'Mic off' : 'Mic on'}</button>
          <button className={cameraOff ? 'control active' : 'control'} onClick={() => toggleTrack('video')} aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}><span>{cameraOff ? '◉' : '▣'}</span>{cameraOff ? 'Camera off' : 'Camera on'}</button>
          <button className="control" onClick={switchCamera}><span>↻</span>Flip camera</button>
          <button className="control" onClick={() => setSettingsOpen(true)}><span>⚙</span>Audio & video</button>
          <button className="end-button" onClick={endRoom}>Leave call</button>
        </div>
        <div className="filter-panel"><div className="filter-head"><span>CAMERA LOOKS</span><span>{activeFilter.name.toUpperCase()}</span></div>
          <div className="filter-list">{FILTERS.map((item, index) => <button key={item.name} className={filter === index ? 'filter-chip selected' : 'filter-chip'} onClick={() => setFilter(index)}>{item.name}</button>)}</div>
          <label className="intensity">Filter strength <input type="range" min="0" max="100" value={intensity} onChange={e => setIntensity(Number(e.target.value))}/><span>{intensity}%</span></label>
        </div>
      </div>
      {status && <p className="status-message" role="status">{status}</p>}
    </section>}
    <footer className="footer"><span>MORROW / PRIVATE ROOMS</span><span>Your camera and microphone stay in your browser until you join a call.</span><span>© 2026</span></footer>

    {settingsOpen && <div className="settings-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setSettingsOpen(false); }}>
      <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="settings-header"><div><span className="eyebrow">MAKE IT YOURS</span><h2 id="settings-title">Settings <span>✳</span></h2></div><button className="close-settings" aria-label="Close settings" onClick={() => setSettingsOpen(false)}>×</button></div>
        <div className="settings-content">
          <section className="settings-section"><div className="settings-section-title"><span>01</span><div><h3>Appearance</h3><p>Choose the atmosphere of your room.</p></div></div>
            <div className="theme-options">
              <button className={theme === 'cherry' ? 'theme-option chosen cherry-option' : 'theme-option cherry-option'} onClick={() => setTheme('cherry')}><span className="theme-swatch cherry-swatch">✿</span><span><b>Cherry</b><small>Romantic, editorial, warm</small></span><i>{theme === 'cherry' ? '✓' : ''}</i></button>
              <button className={theme === 'minimal' ? 'theme-option chosen minimal-option' : 'theme-option minimal-option'} onClick={() => setTheme('minimal')}><span className="theme-swatch minimal-swatch">M.</span><span><b>Minimal</b><small>Quiet, clean, understated</small></span><i>{theme === 'minimal' ? '✓' : ''}</i></button>
              <button className={theme === 'noir' ? 'theme-option chosen noir-option' : 'theme-option noir-option'} onClick={() => setTheme('noir')}><span className="theme-swatch noir-swatch">N°</span><span><b>Noir Signal</b><small>Dark, technical, broadcast-led</small></span><i>{theme === 'noir' ? '✓' : ''}</i></button>
              <button className={theme === 'sunroom' ? 'theme-option chosen sunroom-option' : 'theme-option sunroom-option'} onClick={() => setTheme('sunroom')}><span className="theme-swatch sunroom-swatch">☼</span><span><b>Sunday Studio</b><small>Sunny, playful, print-inspired</small></span><i>{theme === 'sunroom' ? '✓' : ''}</i></button>
            </div>
          </section>
          <section className="settings-section"><div className="settings-section-title"><span>02</span><div><h3>Microphone</h3><p>Choose how your voice is captured.</p></div></div>
            <label className="setting-field"><span>Input device</span><select value={audioInput} onChange={e => setAudioInput(e.target.value)}><option value="">System default</option>{devices.audioinput.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select></label>
            <div className="toggle-row"><div><b>Echo cancellation</b><small>Reduce sound from your speakers entering the mic.</small></div><button className={echoCancellation ? 'switch on' : 'switch'} role="switch" aria-checked={echoCancellation} onClick={() => setEchoCancellation(v => !v)}><i/></button></div>
            <div className="toggle-row"><div><b>Noise suppression</b><small>Reduce steady background noise.</small></div><button className={noiseSuppression ? 'switch on' : 'switch'} role="switch" aria-checked={noiseSuppression} onClick={() => setNoiseSuppression(v => !v)}><i/></button></div>
            <div className="toggle-row"><div><b>Automatic mic level</b><small>Let your browser adjust microphone gain.</small></div><button className={autoGain ? 'switch on' : 'switch'} role="switch" aria-checked={autoGain} onClick={() => setAutoGain(v => !v)}><i/></button></div>
          </section>
          <section className="settings-section"><div className="settings-section-title"><span>03</span><div><h3>Speaker</h3><p>Choose where you hear everyone.</p></div></div>
            <label className="setting-field"><span>Output device</span><select value={audioOutput} onChange={e => setAudioOutput(e.target.value)}><option value="">System default</option>{devices.audiooutput.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select></label>
            <button className="test-button" onClick={testSpeaker}>Play speaker test <span>↗</span></button>
            <p className="compat-note">Changing output devices requires browser support for audio output selection. Some browsers only allow the system default.</p>
          </section>
          <section className="settings-section"><div className="settings-section-title"><span>04</span><div><h3>Camera</h3><p>Fine-tune your picture before and during a call.</p></div></div>
            <label className="setting-field"><span>Camera device</span><select value={cameraInput} onChange={e => setCameraInput(e.target.value)}><option value="">System default</option>{devices.videoinput.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select></label>
            <label className="setting-field"><span>Video quality</span><select value={videoQuality} onChange={e => setVideoQuality(e.target.value)}><option value="480p">Standard · 480p</option><option value="720p">High · 720p</option><option value="1080p">Full HD · 1080p</option></select></label>
            <div className="toggle-row"><div><b>Mirror my preview</b><small>Show your self-view like a mirror. Others see the normal view.</small></div><button className={mirrorSelf ? 'switch on' : 'switch'} role="switch" aria-checked={mirrorSelf} onClick={() => setMirrorSelf(v => !v)}><i/></button></div>
          </section>
          <section className="settings-section last-settings"><div className="settings-section-title"><span>05</span><div><h3>About & privacy</h3><p>Simple by design. No chat, recording, or account.</p></div></div><div className="privacy-note"><span>♡</span><p>Camera and microphone access is only requested when you create or join a room. Room codes are identifiers, not passwords. Share them privately.</p></div><button className="reset-button" onClick={resetSettings}>Reset preferences to default</button></section>
          {deviceMessage && <p className="device-message" role="status">{deviceMessage}</p>}
        </div>
        <div className="settings-footer"><span>YOUR PREFERENCES SAVE ON THIS DEVICE</span><button onClick={() => setSettingsOpen(false)}>Done</button></div>
      </section>
    </div>}
  </main>;
}

function RemoteTile({ id, stream, filter, outputDeviceId }) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [videoTrackPresent, setVideoTrackPresent] = useState(stream.getVideoTracks().some(track => track.readyState === 'live'));
  useEffect(() => {
    const videoTracks = stream.getVideoTracks();
    setVideoTrackPresent(videoTracks.some(track => track.readyState === 'live'));
    const handleTrackChange = () => {
      setVideoTrackPresent(stream.getVideoTracks().some(track => track.readyState === 'live'));
      videoRef.current?.play().catch(() => {});
    };
    videoTracks.forEach(track => {
      track.addEventListener('unmute', handleTrackChange);
      track.addEventListener('ended', handleTrackChange);
    });
    stream.addEventListener('addtrack', handleTrackChange);
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {});
    }
    if (audioRef.current) {
      audioRef.current.srcObject = stream;
      if (outputDeviceId && typeof audioRef.current.setSinkId === 'function') {
        audioRef.current.setSinkId(outputDeviceId).catch(() => {});
      }
      audioRef.current.play().then(() => setAudioBlocked(false)).catch(() => setAudioBlocked(true));
    }
    return () => {
      videoTracks.forEach(track => {
        track.removeEventListener('unmute', handleTrackChange);
        track.removeEventListener('ended', handleTrackChange);
      });
      stream.removeEventListener('addtrack', handleTrackChange);
    };
  }, [stream, outputDeviceId]);
  const enableAudio = () => audioRef.current?.play().then(() => setAudioBlocked(false)).catch(() => setAudioBlocked(true));
  return <div className="video-tile remote-tile">
    <video ref={videoRef} autoPlay muted playsInline onLoadedData={() => setVideoReady(true)} onPlaying={() => setVideoReady(true)} style={{filter}}/>
    <audio ref={audioRef} autoPlay/>
    {!videoTrackPresent && <span className="remote-video-state">Waiting for their camera track…</span>}
    {videoTrackPresent && !videoReady && <span className="remote-video-state">Receiving video…</span>}
    {audioBlocked && <button className="remote-audio-enable" onClick={enableAudio}>Enable sound</button>}
    <span className="tile-label">Guest</span><span className="video-corner">✿</span>
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
