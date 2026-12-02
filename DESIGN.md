---
name: bambu-twitch-liveview Scene
description: A calm dark stream overlay whose sidebar reads like a Live Activity, so the camera stays the show.
colors:
  column: "#08080a"
  platter: "#18181c"
  platter-raised: "#232329"
  track: "#2e2e35"
  text: "#f5f5f7"
  muted: "#a1a1aa"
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
rounded:
  pill: "99px"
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
---

# Design System: bambu-twitch-liveview Scene

## Overview

**Creative North Star: "The Live Activity Sidebar"**

The Scene is the category standard played straight: a near-black column on the right of a 1920×1080 stream, holding three soft graphite platters, beside a camera that runs edge to edge on the left. Everything in the column behaves like a system Live Activity: one big number, one solid bar, a few labelled facts, all in white Geist with tabular figures. The camera is the show; the column is a quiet instrument next to it.

Density is low and sizes are broadcast sizes. Every glyph is set to survive a stream encoder, a downscale and a phone screen, so the smallest on-stream text is 19px and the hero numeral is 136px. Colour is almost absent: greys carry structure, one blue carries live progress, and four state colours appear only when the Printer's state changes, always paired with a drawn icon and a German word.

The system refuses neon glows, gradient bars, dashboard chrome and frosted glass. It is fixed, not themeable.

**Key Characteristics:**
- Fixed 1920×1080 canvas; camera 1340px wide, column 580px.
- Three platters (progress, Slideshow, QR) at 32px radius on a near-black column.
- White Geist with tabular figures; units set smaller and muted beside their numbers.
- One accent (blue) for live progress; state colours only for state, never decoration.
- State cards float over the camera's lower-left corner so the print stays visible.
- All on-stream copy is German.

## Colors

A graphite-and-white palette with a single blue voice and four reserved state colours.

### Primary
- **Live Blue** (`live`): the progress bar fill, the "Druckt" status icon. It means "printing right now" and nothing else.

### State
- **Pause Amber** (`paused`): Pausiert. Fills the bar and status icon in the progress platter, and the round state-card icon.
- **Signal Red** (`failed`): Druck fehlgeschlagen.
- **Done Green** (`done`): Fertig.
- **Offline Grey** (`offline`): Offline, Verbindet …, and the idle state (Bereit / Gerade kein Druck). Same value as Muted Grey, kept as its own semantic token.
- **State Ink** (`on-state`): the glyph colour inside a filled state-card icon, on any state colour.

### Neutral
- **Column Black** (`column`): the right column and the page background; also the "Drucker wurde entfernt" takeover.
- **Graphite Platter** (`platter`): the three panels and the Slideshow's slide ground.
- **Raised Graphite** (`platter-raised`): tiles inside a platter (stat icons).
- **Track Grey** (`track`): the empty bar track and the hairline above the facts row.
- **Paper White** (`text`): all primary numbers and words.
- **Muted Grey** (`muted`): keys, units, Printer name, secondary lines.
- **Faint Grey** (`faint`): the camera-not-connected placeholder only.
- **QR White** (`qr-white`): the QR tile ground; pure white is required for scanning.

### Named Rules
**The One Voice Rule.** Live Blue appears only on live progress (bar fill and the printing status icon). It never colours a heading, link, border or decoration.

**The Colour Comes With A Word Rule.** A state colour is never shown alone: it always sits next to a drawn icon and a German state word ("Druckt", "Pausiert", "Fehlgeschlagen", "Fertig", "Bereit", "Offline"). Colour-blind viewers read the word.

**The Bar Takes The State Rule.** The progress bar fill and the status icon read their colour from one `--status` variable, so in a paused or failed state the bar turns that state's colour instead of staying blue.

## Typography

**Display Font:** Geist (variable 100–900, self-hosted woff2, latin + latin-ext), with system-ui, sans-serif fallback
**Body Font:** Geist, same file

**Character:** One family, tight negative tracking on large numerals, tabular figures everywhere so changing numbers never jitter. Weight steps are 500 (labels, units, secondary), 600 (numbers), 700 (headings).

### Hierarchy
- **Display** (600, 136px, line-height 1, -0.04em): the percent numeral. The "%" sits beside it at 60px, weight 500, muted.
- **Finish** (600, 60px, -0.02em): the "Fertig um" clock time; deliberately larger than "Noch".
- **Headline** (700, 56px, -0.03em): the state-card title. One line, never wraps. The empty-progress title is the same voice at 48px.
- **Title** (700, 40px, -0.02em, at most two lines): the Slideshow title slide; the QR platter's "Zum Design" is 38px in the same voice.
- **Value** (600, 40px, -0.02em): "Noch" remaining time, Slideshow stat numbers.
- **Fact** (600, 30px): Schicht, Düse, Bett values. The Print Job name is 32px at this weight.
- **Body** (500, 26–28px, muted): state-card line, designer line.
- **Label** (500, 22px): status word and Printer name in the progress head, short URL, slide source.
- **Key** (500, 19px, muted): the label above each value ("Fertig um", "Noch", "Schicht", "Düse", "Bett"). Sentence case, never uppercase, never tracked out.

### Named Rules
**The Muted Unit Rule.** Units (%, h, min, / total layers) are set at 0.62em of their number, weight 500, muted, letter-spacing 0. The number carries the weight; the unit recedes.

**The Tabular Rule.** `font-variant-numeric: tabular-nums` is set on the body; every figure on the Scene is tabular.

**The Floor Rule.** Nothing on stream is smaller than 19px.

## Layout

A fixed 1920×1080 stage, no responsive behaviour. Camera at left 0, 1340×1080, video `object-fit: cover`. Column at left 1340, 580×1080, padded 24px, a vertical flex stack with 16px gaps: progress platter (content height), middle platter (flex 1, takes the remainder), QR platter (content height, hidden without a Design Page).

Inside the progress platter: head row (status left, Printer name right, ellipsised), percent, bar, then a two-column "when" grid (Fertig um / Noch, 20px gap, bottom-aligned) and a three-column facts grid (1.3fr 1fr 1fr, 20px gap) under a 2px Track Grey hairline. Vertical rhythm inside the platter runs at 18–26px steps.

State cards sit at 40px from the camera's left and bottom edges, max 780px wide, so they never cover the column or the centre of the print.

When there are no Print Job numbers, the progress platter hides percent, bar, when and facts and shows a two-line explanation (title + muted line) instead of dashes.

## Elevation & Depth

Flat and tonal. Platters separate from the column by lightness alone (Column Black to Graphite Platter to Raised Graphite); no borders, no shadows. The one lifted element is the state card, which floats over live video and needs to separate from any image behind it.

### Shadow Vocabulary
- **Card float** (`box-shadow: 0 20px 60px rgba(0, 0, 0, .5)`): state cards over the camera only.

### Named Rules
**The Flat Column Rule.** Nothing in the column casts a shadow. Depth there is tonal.

## Shapes

Large continuous radii in a nested scale: state card 36px, platters 32px, QR tile 22px, stat-icon tiles 20px, bar and bar fill fully pill-shaped (99px), state icon a full circle. Inner radii are always smaller than the radius of the platter that holds them. No hairline borders on containers; the only rule line is the 2px track-coloured divider above the facts row.

### Icons
Drawn inline SVG symbols in one sprite (`i-pause`, `i-x`, `i-check`, `i-printer`, `i-offline`, `i-camera-off`, `i-heart`, `i-download`, `i-make`) on a 24×24 viewBox: 2px round-capped, round-joined strokes in `currentColor`, sized by `font-size` (1em box). The pause symbol is two filled rounded bars. No icon fonts, no emoji, no text glyphs as icons.

## Components

### Platter
- **Character:** a quiet graphite slab, the unit of the column.
- **Corner Style:** 32px.
- **Background:** Graphite Platter.
- **Shadow Strategy:** none (The Flat Column Rule).
- **Internal Padding:** 26px 30px 30px for progress; 28px 30px 30px for the Print Job panel; 20px for the QR platter.

### Progress Bar
- 14px tall, Track Grey pill; fill is a pill in the current `--status` colour (Live Blue while printing). Width animates over 0.8s on the expo ease-out. Solid colour only.

### Status Head
- Icon (24px) in the state colour plus the German state word in Paper White, 22px/500; Printer name right-aligned in Muted Grey, ellipsised.

### State Card
- **Character:** a compact Live Activity banner over the camera's lower-left corner.
- **Shape:** 36px radius, background `rgba(18, 18, 22, .94)`, card-float shadow.
- **Anatomy:** 88px circle filled with the state colour, holding a 44px icon in State Ink; title in Headline type; optional muted 26px line clamped to two lines. When the line is empty the icon centres on the title.
- **Motion:** enters over 0.6s on the expo ease-out from 16px lower, 0.97 scale and 10px blur; replays only when the card's state changes, never on a progress tick.
- **States:** Pausiert, Druck fehlgeschlagen, Fertig!, Gerade kein Druck, Drucker offline.

### Slideshow
- Fills the middle platter. Slides cross-fade over 0.9s every 6 s. Image slides cover the platter and settle from 1.06 to 1.0 scale over 7s linear. Title slide: Title type, "von {designer}" at 28px/500, "auf MakerWorld" muted 22px. Stats slide: three stat tiles (64px Raised Graphite tile, 20px radius, 32px muted icon; Value number; 20px muted label: Likes, Downloads, Mal gedruckt).

### QR Tile
- **Character:** the one thing viewers can act on.
- 236px white tile, 22px radius, 14px quiet zone, next to "Zum Design" (38px/700), "Mit dem Handy scannen" (21px muted) and the short URL (22px/500 Paper White, max two lines, breaks only after a slash, language segment and slug removed).

### Camera Placeholder
- Under the video: a 64px camera-off icon at 1.5px stroke over "Kamera nicht verbunden", 28px/500 in Faint Grey, centred.

## Do's and Don'ts

### Do:
- **Do** keep Live Blue for live progress only (The One Voice Rule).
- **Do** pair every state colour with a drawn icon and a German word.
- **Do** set units at 0.62em, weight 500, muted, beside their number.
- **Do** keep every figure tabular and every on-stream word German, sentence case.
- **Do** nest radii: card 36px > platter 32px > QR 22px > tile 20px.
- **Do** use the expo ease-out (`cubic-bezier(.16, 1, .3, 1)`) for entrances and value changes.
- **Do** say why in words when numbers are missing, instead of showing dashes.

### Don't:
- **Don't** use gradient fills on bars or platters; the bar is one solid colour.
- **Don't** add neon glows, coloured shadows or RGB accents.
- **Don't** use frosted `backdrop-filter` glass on platters or cards.
- **Don't** put shadows or borders on platters in the column.
- **Don't** use uppercase or letter-spaced labels; keys are sentence case at 19px.
- **Don't** set anything on stream below 19px.
- **Don't** cover the column or the centre of the camera with a state card.
