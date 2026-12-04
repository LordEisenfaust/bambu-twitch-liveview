// Reading the Scene's middle panel in tests: the Slideshow's slides, and the
// Shown Print Job's Plate preview wherever the middle panel shows it.

/** The Slideshow's slides; null when the middle panel shows something else. */
export function slides(state: any): any[] | null {
  return state.middlePanel.type === "slideshow" ? state.middlePanel.slides : null;
}

/** URL of the Plate preview the middle panel shows, alone or as a slide; null when it shows none. */
export function platePreview(state: any): string | null {
  const panel = state.middlePanel;
  if (panel.type === "plate-preview") return panel.url;
  if (panel.type === "slideshow") return panel.slides.find((slide: { type: string }) => slide.type === "plate-preview")?.url ?? null;
  return null;
}
