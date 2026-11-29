# Design system

## Product identity

Chérie is a private video-room product, not a messaging application. Its visual identity is warm, intimate, editorial, and a little playful. The interface deliberately avoids a chat sidebar, message composer, contact list, and generic conferencing dashboard.

## Cherry theme

Cherry is a full composition and typography direction, not a palette swap.

- **Composition:** asymmetric editorial landing page, large expressive headline, decorative circular fruit-inspired mark, offset paper room panel, compact room utility labels. The call view uses a framed video stage, a quieter room identity header, and a dedicated control/filter area.
- **Typography:** DM Sans for functional interface text, Playfair Display for expressive headlines and section titles, DM Mono for codes and small utility labels.
- **Palette:** pale blush paper `#f8eeee`, warm cream surface `#fffaf7`, deep cherry ink `#4a2029`, muted rose text `#94777b`, cherry accent `#b83b52`, burgundy `#9d3048`, soft rose stage `#f1dfe0`.
- **Components:** cherry-mark wordmark, cream surfaces with thin rose borders, restrained offset shadow on the room panel, burgundy primary controls, pill-like switch toggles, rose filter selection states.
- **Interaction:** settings opens as a right-side drawer; room creation/joining remain the two primary home actions; call controls are direct and labelled.

## Minimal theme

The Minimal theme retains the quieter neutral direction: Manrope/DM Sans-style functional hierarchy, warm grey canvas, ink text, olive accent, restrained dividers, and conventional room panel layout. It remains selectable in Settings.

## Settings architecture

Preferences are persisted in local storage under `gather-preferences`. Current controls cover:
- Theme: Cherry or Minimal.
- Microphone input selection.
- Echo cancellation, noise suppression, and automatic gain control.
- Speaker output selection when browser support is available, plus a test tone.
- Camera input selection and capture quality preference.
- Mirrored self-preview.
- Reset preferences.

Device labels and capabilities are browser-dependent. Audio/video preferences are passed to the MediaDevices API. Speaker routing uses `setSinkId` where available.

## Responsive behaviour

The home composition becomes a single-column layout on narrow screens. The call stage stacks video tiles vertically, call controls wrap, and the settings drawer fills the viewport on mobile. All controls retain visible focus states and accessible labels.

## Known design/product gaps

The current settings picker offers two themes. The wider project goal of approximately eight to ten genuinely different theme systems remains future work; themes should each receive their own layout, typography, component treatment, and interaction identity rather than superficial colour variants. The filter UI currently applies CSS presentation rather than processing the outbound camera track.
