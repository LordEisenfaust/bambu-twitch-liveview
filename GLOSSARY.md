# Bambu Twitch Liveview

Shows what a 3D printer is printing, live, as a streamable view for Twitch: camera, progress, and the online page of the thing being printed.

## Language

### Streaming

**Scene**:
The composed screen showing one Printer's camera, Print Job progress and Slideshow, which the streaming software picks up and sends to Twitch.
_Avoid_: Overlay, layout, view

**Slideshow**:
The rotating panel in the Scene that cycles a Design Page's slides: for a fetched one its images, title and designer, then its QR code and the Plate preview; for a Link-only one only its QR code and the Plate preview.
_Avoid_: Diashow, carousel, gallery

**Plate preview**:
The slicer's rendered image of what is on the plate being printed in the current Print Job, shown as a slide of the Slideshow, and alone when no Design Page is attached.
_Avoid_: Thumbnail, cover, plate image

**Spool Panel**:
The panel floating on the Scene's camera that shows a Printer's Spools, its Loaded Spool marked, cycling through its AMS when it has more than one; hidden while the state card shows.
_Avoid_: Slideshow, AMS view, filament bar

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

**Shown Print Job**:
The Print Job a Printer's Scene shows: the current one, or on the Done! and Printer idle cards the last finished one; its name, Design Page and Plate preview always come from this one Print Job, never a mix.
_Avoid_: Displayed job, active job

**AMS**:
A unit attached to a Printer that holds up to four Spools and feeds the chosen one to the Printer; a Printer can have several, named A, B, C and D.
_Avoid_: Feeder, filament system

**Spool**:
One roll of filament on a Printer, in a slot of its AMS or on its external holder, with a colour and a material such as "PLA Matte".
_Avoid_: Colour, tray, slot, filament

**Loaded Spool**:
The Spool the Printer is feeding into its nozzle right now; it changes during a multi-colour Print Job.
_Avoid_: Active spool, current colour, current filament

### Designs

**Design**:
The 3D object being printed, as created by its designer.
_Avoid_: Model, 3D model, thing, part

**Design Page**:
A Design's public listing on a site such as MakerWorld, Printables or Thingiverse, with its own URL and images.
_Avoid_: Model page, model link, listing

**Link-only Design Page**:
A Design Page the app knows only the link of, because its site isn't fetched from or the fetch failed; the Scene shows its QR code but none of its images or its title.
_Avoid_: Unfetched page, page with no data, plain link
