# Gather — Private Calls

A minimal, room-based video calling app. Create a six-digit room, share its invite link, and join a live call. There is no messaging interface.

## Current implementation

- Create a room with a randomly generated six-digit PeerJS identifier. If the identifier is already taken, the app retries with another code.
- Join by entering a six-digit code or opening an invite URL containing `?room=123456`.
- Browser camera and microphone permissions, local preview, mute, camera toggle, mobile camera switching, and leave-call controls.
- A collection of CSS camera looks with an intensity control.
- Responsive layout for mobile and desktop.
- Group video relay through the room host (up to six participants is the intended usage; actual capacity depends on host bandwidth and network conditions).

## Development

Requires Node.js 18+.

```bash
npm install
npm run dev
```

Build with `npm run build`; preview with `npm run preview`.

## Video transport and privacy

Calls use PeerJS and WebRTC. Media is exchanged peer-to-peer where network conditions permit. PeerJS's public signalling service is used to establish connections; restrictive networks may require a TURN service for reliable connectivity. Camera and microphone access requires HTTPS (or localhost).

Room codes are temporary room identifiers, not authentication or passwords. Anyone who obtains an active code may attempt to join. Share links privately. Do not use this prototype for sensitive or confidential conversations. It has not undergone an independent security audit.

Camera and microphone tracks are stopped when the user leaves the call or closes the page. This app does not include a chat, account system, recording feature, or server-side media storage.

## Deployment

Import the repository into Cloudflare Pages (or another static Vite host), set the build command to `npm run build`, and the output directory to `dist`. Use HTTPS for camera and microphone access.

## Known limitations

- Room signalling currently relies on PeerJS's public cloud service. A production deployment should operate a controlled signalling service and TURN relay.
- Six-digit identifiers are convenient room codes, not secure access control. Add host approval and rate limiting before treating rooms as private.
- Camera looks are currently CSS-based preview treatments; applying the exact selected treatment to the transmitted camera track and synchronising it for every participant remains follow-up work.
- Cross-browser and multi-network call testing is still required.
