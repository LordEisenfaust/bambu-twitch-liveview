# Camera relayed inside the app

The Printer's RTSPS camera stream is relayed by a bundled go2rtc into WebRTC and drawn inside the Scene page, so one OBS Browser Source carries the whole Scene: camera, Print Job progress, Slideshow and QR code. The simpler alternative, an OBS Media Source for the camera with a transparent page layered on top, was rejected because it splits every Scene across two OBS sources that must be laid out and kept in sync by hand per Printer, against the all-in-one goal.
