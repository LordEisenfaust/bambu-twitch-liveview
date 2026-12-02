---
version: 1
slug: "src-pages-scene-html"
primary_target: "src/pages/scene.html"
related_targets: []
---

# Scene

Mode: Experience (the camera, the print itself, leads; the sidebar recedes).
Scope: the Scene page (`src/pages/scene.html`), one Printer at a fixed 1920×1080 in an OBS Browser Source. Control Page out of scope.
Audience and job: German-speaking Twitch viewers, often on a phone, dropping in mid-print; they need what is printing, how far, when it finishes, and how to get the Design.
Constraints: layout "A, Sidebar" is fixed (camera 1340px left, 580px column: progress, Slideshow, QR). All on-stream copy German. Style is fixed, not themeable (issue #7). Avoid: gamer RGB overlay, admin dashboard, anything competing with the camera, a Bambu Studio / Handy look.
Craft bar: Apple Live Activities (big tabular numbers, soft dark platters, instant legibility).

## Direction contract

THESIS: The category standard, played straight: a calm dark stream overlay whose sidebar reads like a Live Activity, so the camera stays the show. Refuses neon glows, gradient bars, dashboards and glass for its own sake.
OWN-WORLD: Near-black column, three soft graphite platters with large radii; white Geist with tabular figures; one blue accent for live progress only; state colours (yellow paused, red failed, green done, grey offline) always paired with a drawn icon and a German word.
STORY: A viewer sees the print, reads percent and "Fertig um" in one glance, learns what the Design is and who made it, and scans the QR to get it.
FIRST VIEWPORT: Camera 1340×1080 edge to edge left. Right column top: state + Printer name, percent at ~128px, solid bar, "Fertig um" time large beside the remaining time, then Schicht, Düse, Bett. Middle: Slideshow platter (images full-bleed). Bottom: QR tile with "Zum Design" and short URL; the QR is the primary action.
FORM: canon (the standing exit), chosen by the user over the rolled Vitrine and the Abfahrtstafel pick; seed:249d92da035c59de.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
