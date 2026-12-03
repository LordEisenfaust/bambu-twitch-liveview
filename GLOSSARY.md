# Bambu Twitch Liveview

Shows what a 3D printer is printing, live, as a streamable view for Twitch: camera, progress, and the online page of the thing being printed.

## Language

### Streaming

**Scene**:
The composed screen showing one Printer's camera, Print Job progress and Slideshow, which the streaming software picks up and sends to Twitch.
_Avoid_: Overlay, layout, view

**Slideshow**:
The rotating panel in the Scene that cycles through the current Design Page's images, title, designer and stats.
_Avoid_: Diashow, carousel, gallery

**Plate preview**:
The slicer's rendered image of what is on the plate being printed in the current Print Job, shown in the Scene when there is no Slideshow.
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
