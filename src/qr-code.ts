// QR codes as the Scene shows them, drawn from the `qrcode` library's modules.
import QRCode from "qrcode";

const cache = new Map<string, string>();

/** A QR code for `text` as a standalone SVG document: one path of dark modules, no quiet zone (the slide provides it). */
export function qrSvg(text: string): string {
  let svg = cache.get(text);
  if (svg) return svg;
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
  let path = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (data[y * size + x]) path += `M${x} ${y}h1v1h-1z`;
  }
  if (cache.size >= 100) cache.clear();
  svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#000" d="${path}"/></svg>`;
  cache.set(text, svg);
  return svg;
}
