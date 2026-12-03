# Bambu Twitch Liveview

Shows what a 3D printer is printing, live, as a streamable view for Twitch: camera, progress, and the online page of the thing being printed.

## Language

### Streaming

**Scene**:
The composed screen showing one Printer's camera, Print Job progress and Slideshow, which the streaming software picks up and sends to Twitch.
_Avoid_: Overlay, layout, view

**Slideshow**:
The rotating panel in the Scene that cycles slides: for a fetched Design Page its images, title, designer and stats; for a Link-only Design Page its Plate preview and QR code.
_Avoid_: Diashow, carousel, gallery

**Plate preview**:
The slicer's rendered image of what is on the plate being printed in the current Print Job, shown in the Scene's Slideshow for a Link-only Design Page, and alone when no Design Page is attached.
_Avoid_: Thumbnail, cover, plate image

**Control Page**:
The streamer-only page where Printers are set up and a Design Page is attached to a Print Job; never shown on stream.
_Avoid_: Admin, dashboard, settings, dock

**Language**:
The one language, chosen by the streamer, in which both the Control Page and the Scene show their text.
_Avoid_: Locale, translation, UI language

### Printing

**Printer**:
One physical 3D printer the streamer owns, such as "the X1C".
_Avoid_: Machine, device, model

**Printer Type**:
The product a Printer is an instance of, such as X1C, P1S or H2D.
_Avoid_: Printer model, model

**Print Job**:
One run of a print on a Printer, from start to finish, failure or cancellation.
_Avoid_: Print, task, job

### Designs

**Design**:
The 3D object being printed, as created by its designer.
_Avoid_: Model, 3D model, thing, part

**Design Page**:
A Design's public listing on a site such as MakerWorld, Printables or Thingiverse, with its own URL, images and stats.
_Avoid_: Model page, model link, listing

**Link-only Design Page**:
A Design Page the app knows only the link of, because its site isn't fetched from or the fetch failed; the Scene shows its QR code but none of its images or stats.
_Avoid_: Unfetched page, page with no data, plain link
