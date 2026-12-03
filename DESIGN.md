---
name: bambu-twitch-liveview
description: A calm dark stream overlay whose sidebar reads like a Live Activity, and a streamer-only Control Page built from the same graphite at UI scale.
colors:
  column: "#08080a"
  platter: "#18181c"
  platter-raised: "#232329"
  raised-hover: "#2c2c33"
  track: "#2e2e35"
  field: "#0f0f12"
  field-border-hover: "#3d3d46"
  text: "#f5f5f7"
  text-hover: "#d4d4da"
  muted: "#a1a1aa"
  placeholder: "#8b8b95"
  faint: "#6e6e78"
  live: "#4c9bff"
  paused: "#ffcc4d"
  failed: "#ff5f57"
  done: "#3ddc84"
  offline: "#a1a1aa"
  on-state: "#0b0b0d"
  qr-white: "#ffffff"
typography:
  display:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "136px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.04em"
    fontFeature: "tnum"
  finish:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "60px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "56px"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  value:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  fact:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: 1.1
    fontFeature: "tnum"
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 500
    lineHeight: 1.2
  label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.2
  key:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 500
    lineHeight: 1.2
  ui-heading:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    letterSpacing: "-0.01em"
  ui-title:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 700
    letterSpacing: "-0.01em"
  ui-body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.45
    fontFeature: "tnum"
  ui-button:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.2
  ui-small:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.45
  ui-key:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.45
rounded:
  pill: "99px"
  control: "10px"
  ui-platter: "18px"
  stat-icon: "20px"
  qr: "22px"
  platter: "32px"
  card: "36px"
  round: "50%"
spacing:
  column-gap: "16px"
  inner-gap: "20px"
  column-pad: "24px"
  platter-pad: "30px"
  ui-page-pad: "12px"
  ui-gap: "12px"
  ui-group: "14px"
  ui-platter-pad: "16px"
components:
  platter:
    backgroundColor: "{colors.platter}"
    rounded: "{rounded.platter}"
    padding: "26px 30px 30px"
  progress-bar:
    backgroundColor: "{colors.track}"
    rounded: "{rounded.pill}"
    height: "14px"
  progress-bar-fill-live:
    backgroundColor: "{colors.live}"
    rounded: "{rounded.pill}"
  state-icon-paused:
    backgroundColor: "{colors.paused}"
    textColor: "{colors.on-state}"
    rounded: "{rounded.round}"
    size: "88px"
  state-card:
    textColor: "{colors.text}"
    rounded: "{rounded.card}"
    padding: "28px 40px 30px 28px"
  stat-icon:
    backgroundColor: "{colors.platter-raised}"
    textColor: "{colors.muted}"
    rounded: "{rounded.stat-icon}"
    size: "64px"
  qr-tile:
    backgroundColor: "{colors.qr-white}"
    rounded: "{rounded.qr}"
    padding: "14px"
    size: "236px"
  ui-platter:
    backgroundColor: "{colors.platter}"
    rounded: "{rounded.ui-platter}"
    padding: "16px"
  ui-progress-bar:
    backgroundColor: "{colors.track}"
    rounded: "{rounded.pill}"
    height: "6px"
  button-primary:
    backgroundColor: "{colors.text}"
    textColor: "{colors.column}"
    typography: "{typography.ui-button}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
  button-primary-hover:
    backgroundColor: "{colors.text-hover}"
    textColor: "{colors.column}"
  button-secondary:
    backgroundColor: "{colors.platter-raised}"
    textColor: "{colors.text}"
    typography: "{typography.ui-button}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
  button-secondary-hover:
    backgroundColor: "{colors.raised-hover}"
    textColor: "{colors.text}"
  button-danger:
    backgroundColor: "{colors.platter-raised}"
    textColor: "{colors.failed}"
    typography: "{typography.ui-button}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
  input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.text}"
    typography: "{typography.ui-body}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
  scene-url-tile:
    backgroundColor: "{colors.platter-raised}"
    textColor: "{colors.text}"
    typography: "{typography.ui-body}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
---

# Design System: bambu-twitch-liveview

## Overview

**Creative North Star: "The Live Activity Sidebar"**

The Scene is the category standard played straight: a near-black column on the right of a 1920×1080 stream, holding three soft graphite platters, beside a camera that runs edge to edge on the left. Everything in the column behaves like a system Live Activity: one big number, one solid bar, a few labelled facts, all in white Geist with tabular figures. The camera is the show; the column is a quiet instrument next to it.

The system runs at two scales from one palette, one family and one icon sprite. Broadcast scale is the Scene: every glyph survives a stream encoder, a downscale and a phone screen, so the smallest on-stream text is 19px and the hero numeral is 136px. UI scale is the Control Page, which only the streamer sees, in a browser or a narrow OBS dock: the same Column Black page and Graphite Platters, shrunk to 12–20px type, 18px platters and 10px controls. Colour is almost absent at both scales: greys carry structure, one blue carries live progress, and four state colours appear only for state, always paired with a drawn icon and a word in the chosen Language.

The system refuses neon glows, gradient bars, dashboard chrome and frosted glass. It is dark only and fixed, not themeable.

**Key Characteristics:**
- Two scales, one system: broadcast (Scene, fixed 1920×1080) and UI (Control Page, 350px dock up to a 620px column).
- Graphite platters on Column Black, separated by lightness, never by shadow or border.
- White Geist with tabular figures everywhere; units set smaller and muted beside their numbers.
- One accent (blue) for live progress; state colours only for state, never decoration.
- Actions are Paper White or Raised Graphite, never blue.
- All copy, on stream and off, is in the chosen Language (German on the owner's channel); domain names stay as the product uses them in that Language (Scene, Design-Seite, Drucker in German).

## Colors

A graphite-and-white palette with a single blue voice and four reserved state colours.

### Primary
- **Live Blue** (`live`): the progress bar fill on both pages and the Scene's "Druckt" status icon. It means "printing right now" and nothing else.

### State
- **Pause Amber** (`paused`): Pausiert. Fills the bar and status icon in the progress platter, and the round state-card icon.
- **Signal Red** (`failed`): Druck fehlgeschlagen on the Scene. On the Control Page: error lines (with the alert icon), the danger button's text, and the camera relay's "Nicht verfügbar". Never a connection that is merely pending or unreachable.
- **Done Green** (`done`): Fertig on the Scene; the Control Page's "Verbunden" dot.
- **Offline Grey** (`offline`): Offline, Verbindet …, Nicht erreichbar, the relay's "Startet …", and the idle state (Bereit / Gerade kein Druck). Same value as Muted Grey, kept as its own semantic token.
- **State Ink** (`on-state`): the glyph colour inside a filled state-card icon, on any state colour.

### Neutral
- **Column Black** (`column`): the Scene's column and both pages' background; also the "Drucker wurde entfernt" takeover and the primary button's text.
- **Field Black** (`field`): input grounds on the Control Page, a step darker than the platter so a field reads as a hole in it.
- **Graphite Platter** (`platter`): the Scene's three panels and the Slideshow's slide ground; every section on the Control Page.
- **Raised Graphite** (`platter-raised`): tiles inside a platter: stat icons, the Scene-URL tile, secondary and danger buttons. **Raised Hover** (`raised-hover`) is its hover step.
- **Track Grey** (`track`): the empty bar track, the 2px hairline above the Scene's facts row, the 1px group rules and input borders on the Control Page. **Track Hover** (`field-border-hover`) is the input border on hover.
- **Paper White** (`text`): all primary numbers and words; the primary button ground. **Pressed White** (`text-hover`) is that button on hover.
- **Muted Grey** (`muted`): keys, units, Printer name, secondary lines, field labels, read-only values.
- **Placeholder Grey** (`placeholder`): input placeholders only, lighter than Faint so they stay legible in a dock.
- **Faint Grey** (`faint`): the camera-not-connected placeholder and the resting underline of a Control Page link.
- **QR White** (`qr-white`): the QR tile ground; pure white is required for scanning.

### Named Rules
**The One Voice Rule.** Live Blue appears only on live progress (bar fill and the printing status icon). It never colours a heading, link, border, button or decoration. Primary actions are Paper White for this reason.

**The Colour Comes With A Word Rule.** A state colour is never shown alone: it always sits next to a drawn icon and a word in the chosen Language (in German: "Druckt", "Pausiert", "Fehlgeschlagen", "Fertig", "Bereit", "Offline", "Verbunden", "Nicht verfügbar"). Colour-blind viewers read the word.

**The Bar Takes The State Rule.** The progress bar fill and the status icon read their colour from one `--status` variable, so in a paused or failed state the bar turns that state's colour instead of staying blue.

**The Red Means Broken Rule.** Red marks something that is wrong and needs the streamer: an error line, a destructive action, a missing camera relay. Waiting, connecting and unreachable are grey.

## Typography

**Display Font:** Geist (variable 100–900, self-hosted woff2, latin + latin-ext, SIL OFL 1.1), with system-ui, sans-serif fallback
**Body Font:** Geist, same files

**Character:** One family, tight negative tracking on large numerals, tabular figures everywhere so changing numbers never jitter. Weight steps are 500 (labels, units, secondary, body), 600 (numbers, buttons, emphasis), 700 (headings), at both scales.

### Hierarchy: broadcast scale (Scene)
- **Display** (600, 136px, line-height 1, -0.04em): the percent numeral. The "%" sits beside it at 60px, weight 500, muted.
- **Finish** (600, 60px, -0.02em): the "Fertig um" clock time; deliberately larger than "Noch".
- **Headline** (700, 56px, -0.03em): the state-card title. One line, never wraps. The empty-progress title is the same voice at 48px.
- **Title** (700, 40px, -0.02em, at most two lines): the Slideshow title slide; the QR platter's "Zum Design" is 38px in the same voice.
- **Value** (600, 40px, -0.02em): "Noch" remaining time, Slideshow stat numbers.
- **Fact** (600, 30px): Schicht, Düse, Bett values. The Print Job name is 32px at this weight.
- **Body** (500, 24–28px, muted): state-card line, designer line, empty-progress explanation.
- **Label** (500, 22px): status word and Printer name in the progress head, short URL, slide source.
- **Key** (500, 19px, muted): the label above each value ("Fertig um", "Noch", "Schicht", "Düse", "Bett"). Sentence case, never uppercase, never tracked out.

### Hierarchy: UI scale (Control Page)
- **UI Heading** (700, 20px, -0.01em): the page title, once.
- **UI Title** (700, 17px, -0.01em): section titles: Printer name, Kamera-Relay, Drucker hinzufügen.
- **UI Body** (500, 14px, line-height 1.45): page default and input text. Buttons are the same size at 600.
- **UI Small** (500, 13px): connection status, meta line, job line, field labels (muted), hints, errors, group titles (at 600, Paper White).
- **UI Key** (500, 12px, muted): the key above an attached link ("Auf der Scene", "Für den nächsten Druck") and the aside after a group title.

### Named Rules
**The Muted Unit Rule.** Units (%, h, min, / total layers) are set at 0.62em of their number, weight 500, muted, letter-spacing 0. The number carries the weight; the unit recedes. On the Control Page the number is bold Paper White and the unit and key words stay muted at the same size.

**The Tabular Rule.** `font-variant-numeric: tabular-nums` is set on the body of both pages; every figure is tabular.

**The Floor Rule.** Nothing on stream is smaller than 19px. The Control Page, off stream, floors at 12px.

## Layout

**Scene.** A fixed 1920×1080 stage, no responsive behaviour. Camera at left 0, 1340×1080, video `object-fit: cover`. Column at left 1340, 580×1080, padded 24px, a vertical flex stack with 16px gaps: progress platter (content height), middle platter (flex 1, takes the remainder), QR platter (content height, hidden without a Design Page and for a Link-only Design Page, whose Slideshow carries the QR code).

Inside the progress platter: head row (status left, Printer name right, ellipsised), percent, bar, then a two-column "when" grid (Fertig um / Noch, 20px gap, bottom-aligned) and a three-column facts grid (1.3fr 1fr 1fr, 20px gap) under a 2px Track Grey hairline. Vertical rhythm inside the platter runs at 18–26px steps.

State cards sit at 40px from the camera's left and bottom edges, max 780px wide, so they never cover the column or the centre of the print. The Spool Panel shares that corner: it sits there alone while a Print Job runs, stacks 16px above the Printer idle card between Print Jobs, and is hidden behind every other card.

When there are no Print Job numbers, the progress platter hides percent, bar, when and facts and shows a two-line explanation (title + muted line) instead of dashes.

**Control Page.** One fluid column: 12px page padding, max 620px centred, sections stacked at 12px. It must work in an OBS dock about 350px wide, so nothing sets a fixed width; URLs (Design Page link, Scene-URL) break only after a slash (`<wbr>` after each "/", `overflow-wrap: break-word`), other long values break anywhere (`overflow-wrap: anywhere` on the body), head rows and action rows wrap. Each Printer section reads top to bottom in the order the streamer uses it: head (name left, connection right), meta line, job line and bar, then groups for Design-Seite, Scene-URL and the actions. Groups are divided by a 1px Track Grey rule with 14px above and below; the action row sits under its own rule at 16px. Fields stack full width with 10px between them; button rows wrap at 8px gaps.

## Elevation & Depth

Flat and tonal at both scales. Platters separate from the column by lightness alone (Column Black to Graphite Platter to Raised Graphite); fields sink one step below the platter (Field Black). The lifted elements are the Scene's state card and Spool Panel, which float over live video and needs to separate from any image behind it.

### Shadow Vocabulary
- **Card float** (`box-shadow: 0 20px 60px rgba(0, 0, 0, .5)`): the state card and Spool Panel over the camera only.

### Named Rules
**The Flat Column Rule.** Nothing in the Scene's column and nothing on the Control Page casts a shadow. Depth there is tonal.

## Shapes

Large continuous radii in a nested scale, inner always smaller than outer. Broadcast: state card 36px, platters 32px, QR tile 22px, stat-icon tiles 20px. UI: platters 18px, inputs, buttons and the Scene-URL tile 10px. Bars and bar fills are fully pill-shaped (99px) at both scales; the state icon is a full circle. Containers carry no borders. The only rules are track-coloured: the 2px divider above the Scene's facts row, and the Control Page's 1px group rules and 1px input outline.

### Icons
Drawn inline SVG symbols in a per-page sprite on a 24×24 viewBox: 2px round-capped, round-joined strokes in `currentColor`, sized by `font-size` (1em box). Scene: `i-pause`, `i-x`, `i-check`, `i-printer`, `i-offline`, `i-camera-off`, `i-heart`, `i-download`, `i-make`; the pause symbol is two filled rounded bars. Control Page: `i-dot` (a filled 5-radius circle, the connected marker), `i-sync`, `i-offline`, `i-alert`, `i-camera-off`, at 15px beside 13px text. Shared symbols are drawn identically on both pages. No icon fonts, no emoji, no text glyphs as icons.

## Components

### Platter
- **Character:** a quiet graphite slab, the unit of both pages.
- **Corner Style:** 32px on the Scene, 18px on the Control Page.
- **Background:** Graphite Platter.
- **Shadow Strategy:** none (The Flat Column Rule).
- **Internal Padding:** Scene 26px 30px 30px for progress, 28px 30px 30px for the Print Job panel, 20px for the QR platter; Control Page 16px.

### Progress Bar
- Scene: 14px tall; Control Page: 6px tall. Track Grey pill; fill is a pill in the current `--status` colour (Live Blue while printing). Width animates over 0.8s on the expo ease-out. Solid colour only.

### Status Head
- Scene: icon (24px) in the state colour plus the state word in Paper White, 22px/500; Printer name right-aligned in Muted Grey, ellipsised.
- Control Page: section title left, connection right as a 15px icon in its state colour plus a 13px Paper White word. Verbunden is a Done Green dot; Verbindet … (sync icon) and Nicht erreichbar (offline icon) are Offline Grey. The camera relay section appears only when the relay is not running: "Startet …" in grey, "Nicht verfügbar" with the camera-off icon in Signal Red.

### State Card
- **Character:** a compact Live Activity banner over the camera's lower-left corner.
- **Shape:** 36px radius, background `rgba(18, 18, 22, .94)`, card-float shadow.
- **Anatomy:** 88px circle filled with the state colour, holding a 44px icon in State Ink; title in Headline type; optional muted 26px line clamped to two lines. When the line is empty the icon centres on the title.
- **Motion:** enters over 0.6s on the expo ease-out from 16px lower, 0.97 scale and 10px blur; replays only when the card's state changes, never on a progress tick.
- **States:** Pausiert, Druck fehlgeschlagen, Fertig!, Gerade kein Druck, Drucker offline.

### Spool Panel
- **Character:** which filament is printing and what else is loaded, as a small banner over the camera's lower-left corner.
- **Shape:** 32px radius, the state card's background and card-float shadow; padded 22px 30px 22px 26px; enters like the state card.
- **Anatomy:** one AMS at a time as a row of 64px circles 22px apart, filled with the Spool's colour (2px inner white hairline at 20% so dark Spools stay visible). The Loaded Spool gets a 4px Paper White ring 5px out. An empty slot is a 3px dashed Track Grey ring; a Spool the Printer knows nothing about is a Track Grey circle with a muted "?". On the right, "Eingelegt" in Key type over the Loaded Spool's material at 30px/600, max 300px wide; left out when nothing is loaded. With the external spool loaded only that one circle shows.
- **Several AMS:** a muted 19px "AMS A" above the row and slideshow dots on the right (10px, Track Grey, the shown one Paper White); the AMS crossfade every 6 s over 0.9s on their own timer. The "Eingelegt" side stays put. With one AMS, no head row.
- **Colour:** the Spools are the only free colours in the system; they are data, not decoration.

### Slideshow
- Fills the middle platter. Slides cross-fade over 0.9s; each shows 6 s, the QR slide 10 s. A Link-only Design Page's Slideshow is the QR slide, then the Plate preview slide (looks exactly like the Plate preview alone: contained, padded 28px 30px 30px, no scale). Image slides cover the platter and settle from 1.06 to 1.0 scale over 7s linear. Title slide: Title type, "von {designer}" at 26px/500, "auf MakerWorld" muted 22px. Stats slide: three stat tiles (64px Raised Graphite tile, 20px radius, 32px muted icon; Value number; 20px muted label: Likes, Downloads, Mal gedruckt).

### QR Tile
- **Character:** the one thing viewers can act on.
- 236px white tile, 22px radius, 14px quiet zone, next to "Zum Design" (38px/700), "Mit dem Handy scannen" (21px muted) and the short URL (22px/500 Paper White, max two lines, breaks only after a slash, language segment and slug removed).
- **QR slide** (Link-only Design Page): the same tile, title, hint and short URL stacked and centred in the middle platter; the tile grows to what the platter's height leaves (up to 400px, 26px radius, 18px quiet zone).

### Camera Placeholder
- Under the video: a 64px camera-off icon at 1.5px stroke over "Kamera nicht verbunden", 28px/500 in Faint Grey, centred.

### Buttons (Control Page)
- **Shape:** gently rounded (10px), no border, 8px 14px padding, 14px/600, icon gap 6px.
- **Primary:** Paper White ground, Column Black text: one per form (Drucker hinzufügen, Anhängen / Ersetzen, Speichern). Hover: Pressed White.
- **Secondary:** Raised Graphite ground, Paper White text (Kopieren, Bearbeiten, Abbrechen, Link entfernen). Hover: Raised Hover.
- **Danger:** Raised Graphite ground, Signal Red text (Drucker entfernen). Hover: a 16% red wash (`rgba(255, 95, 87, .16)`).
- **Compact:** inside an attached-link row, 6px 10px at 13px.
- **Focus:** 2px Paper White outline at 2px offset (`:focus-visible`), also on links.
- **Disabled:** 50% opacity with a progress cursor while its request runs, so a double click cannot send twice.
- **Transition:** background-color and opacity over 0.15s ease.

### Inputs / Fields (Control Page)
- **Style:** Field Black ground, 1px Track Grey border, 10px radius, 8px 10px padding, 14px/500 tabular Paper White text; the muted 13px label sits above with 4px gap.
- **Placeholder:** Placeholder Grey.
- **Hover:** border to Track Hover. **Focus:** border to Paper White, no glow, no outline.
- **Read-only:** text in Muted Grey.
- **Error:** a 13px Signal Red line under the form, shown only when it has text.

### Language Menu (Control Page)
- A native select at the right of the page head (the page title left; the row wraps in a narrow dock), styled like a field at 13px: Field Black, 1px Track Grey border, 10px radius, 6px 28px 6px 10px padding, a drawn Muted Grey chevron instead of the system arrow. Hover and focus as Inputs.
- Each Language is listed in its own name ("English", "Deutsch"); an incomplete one adds how much is translated ("Français · 65 %"), which disappears at 100%.

### Scene-URL Tile (Control Page)
- The URL the streamer pastes into OBS, as a Raised Graphite tile (10px radius, 8px 10px, 14px Paper White, selects all on click, focusable), with a secondary "Kopieren" button (min 92px) beside it. The button confirms with "Kopiert", or "Markiert" when the clipboard is blocked and the text is selected instead, then returns after 1.5s.

### Inline Confirm (Control Page)
- Removing a Printer asks in place, not in a native dialog (a dock may not show one): the action row swaps to a 13px Paper White question ("Wirklich entfernen? Die Scene-URL funktioniert dann nicht mehr.") over the danger button and a secondary "Abbrechen".

### Links (Control Page)
- Paper White, underlined with a Faint Grey line at 3px offset; the line turns Paper White on hover. Never blue.

## Do's and Don'ts

### Do:
- **Do** keep Live Blue for live progress only (The One Voice Rule); primary buttons are Paper White on Column Black.
- **Do** pair every state colour with a drawn icon and a word.
- **Do** keep red for errors, destructive actions and an unavailable camera relay; connecting and unreachable are grey.
- **Do** set units at 0.62em, weight 500, muted, beside their number on the Scene.
- **Do** keep every figure tabular and every word in the chosen Language, sentence case.
- **Do** nest radii: card 36px > platter 32px > QR 22px > tile 20px on the Scene; platter 18px > control 10px on the Control Page.
- **Do** use the expo ease-out (`cubic-bezier(.16, 1, .3, 1)`) for entrances and value changes; UI state changes take 0.15s ease.
- **Do** say why in words when numbers are missing, instead of showing dashes.
- **Do** confirm destructive actions inline on the Control Page; never rely on a native dialog.
- **Do** let every Control Page row wrap so it works in a 350px dock.

### Don't:
- **Don't** use gradient fills on bars or platters; the bar is one solid colour.
- **Don't** add neon glows, coloured shadows or RGB accents.
- **Don't** use frosted `backdrop-filter` glass on platters or cards.
- **Don't** put shadows or borders on platters, on the Scene or the Control Page.
- **Don't** use uppercase or letter-spaced labels; keys are sentence case.
- **Don't** set anything on stream below 19px, or anything on the Control Page below 12px.
- **Don't** cover the column or the centre of the camera with a state card.
- **Don't** colour a button, link or focus ring blue.
