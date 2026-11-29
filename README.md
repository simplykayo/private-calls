# Morrow — Private Video Rooms

Morrow is a room-based video calling app with four distinct visual identities. Create a six-digit room, share an invite link, and talk face to face. There is no messaging interface. Create a six-digit room, share an invite link, and talk face to face. There is no messaging interface.

## Features

- Create a randomly generated six-digit PeerJS room identifier, retrying when a code is already reserved.
- Join with a six-digit code or invite URL containing `?room=123456`.
- Responsive room lobby and live-call layout.
- Camera and microphone permissions, local preview, mute, camera toggle, camera switching, and leave-call controls.
- Camera look presets with a strength control.
- Settings drawer with four independently art-directed themes: Cherry, Minimal, Noir Signal, and Sunday Studio.
- Device selection for microphone input, speaker output (where supported by the browser), and camera input.
- Microphone processing preferences: echo cancellation, noise suppression, and automatic gain control.
- Speaker tone test, camera quality preference, mirrored self-preview, and reset-to-default settings.
- Preferences persist in local storage on the current device.

## Development

Requires Node.js 18+.

```bash
npm install
npm run dev
```

Build with `npm run build`; preview with `npm run preview`.

## Audio and video settings

Device lists are populated by the browser's MediaDevices API. Device names may remain hidden until the user grants camera or microphone permission. Selecting another input while in a call requests the new device and replaces the corresponding outgoing media track. Microphone processing options are passed to `getUserMedia`; browser and hardware support varies.

Speaker selection uses `HTMLMediaElement.setSinkId` for remote video elements where available. The speaker test uses Web Audio output routing when the browser supports it. Otherwise, the browser or operating system default output is used.

Video quality is a capture preference for the next media request; changing it during an active call does not currently renegotiate the video resolution. Camera switching depends on device/browser support.

## Video transport and privacy

Calls use PeerJS and WebRTC. Media is exchanged peer-to-peer where network conditions permit. PeerJS's public signalling service is used to establish connections; restrictive networks may require a TURN relay. Camera and microphone access requires HTTPS (or localhost).

Room codes are temporary room identifiers, not authentication or passwords. Anyone who obtains an active code may attempt to join. Share links privately. This app has not undergone an independent security audit and should not be used for sensitive or confidential conversations.

Camera and microphone tracks are stopped when the user leaves the call or closes the page. The app has no chat, account system, recording feature, or server-side media storage.

## Deployment

Import the repository into Cloudflare Pages (or another static Vite host), set the build command to `npm run build`, and the output directory to `dist`. Use HTTPS for camera and microphone access.

## Current limitations

- Room signalling relies on PeerJS's public cloud service. A production deployment should operate a controlled signalling service and TURN relay.
- Six-digit identifiers are convenient room codes, not secure access control. Add host approval and rate limiting before treating rooms as private.
- CSS camera looks currently affect local/remote element rendering, not a processed outbound camera track. A dedicated media-processing pipeline is needed to guarantee each participant receives the sender's chosen look.
- Group video relay is bandwidth-intensive and requires real multi-device testing.
- Cross-browser and multi-network call testing is still required.
