// The Spools on a Printer: the one place that reads the `ams` and `vt_tray`
// parts of the Printer's report, both to keep them whole across delta reports
// and to turn them into the Scene's Spool Panel.
import type { PrinterStatus } from "./printer-connection.ts";

/** One Spool: its colour as `#rrggbb` and its material, such as "PLA Matte"; both null for a Spool the Printer knows nothing about. */
export interface Spool {
  color: string | null;
  material: string | null;
}

/** One AMS: its name ("A" to "D") and its slots in order, null for an empty one. */
export interface AmsView {
  name: string;
  slots: (Spool | null)[];
  /** Index into `slots` of the Loaded Spool when it sits in this AMS, else null. */
  loadedSlot: number | null;
}

/**
 * What the Spool Panel shows. When the external spool is the Loaded Spool,
 * `external` is it and `ams` is empty; otherwise `external` is null.
 */
export interface SpoolPanel {
  ams: AmsView[];
  external: Spool | null;
  /** The Loaded Spool; null when nothing is fed in. */
  loaded: Spool | null;
}

/** `tray_now` of the external spool, and of "nothing loaded". */
const EXTERNAL = 254;
const NONE = 255;
/** AMS HT units have ids from 128 and one slot; their `tray_now` is their id. */
const HT_FIRST_ID = 128;

type Obj = Record<string, unknown>;

/**
 * Merges one report into the Printer's status. The Printer sends deltas, and
 * an `ams` delta may carry only some units or some slots of a unit, so units
 * and slots are merged by their id; a slot sent with nothing but its id has
 * been emptied.
 */
export function mergeReport(status: PrinterStatus, report: PrinterStatus): PrinterStatus {
  const merged = { ...status, ...report };
  if (isObj(report.ams) && isObj(status.ams)) merged.ams = mergeAms(status.ams, report.ams);
  if (isObj(report.vt_tray) && isObj(status.vt_tray)) merged.vt_tray = { ...status.vt_tray, ...report.vt_tray };
  return merged;
}

function mergeAms(old: Obj, delta: Obj): Obj {
  const merged = { ...old, ...delta };
  if (Array.isArray(delta.ams) && Array.isArray(old.ams)) {
    merged.ams = mergeById(old.ams, delta.ams, (unit, d) => {
      const u = { ...unit, ...d };
      if (Array.isArray(d.tray) && Array.isArray(unit.tray)) {
        u.tray = mergeById(unit.tray, d.tray, (tray, t) => (Object.keys(t).length === 1 ? t : { ...tray, ...t }));
      }
      return u;
    });
  }
  return merged;
}

function mergeById(old: unknown[], delta: unknown[], merge: (old: Obj, delta: Obj) => Obj): Obj[] {
  const result = old.filter(isObj);
  for (const d of delta.filter(isObj)) {
    const i = result.findIndex((o) => String(o.id) === String(d.id));
    if (i === -1) result.push(d);
    else result[i] = merge(result[i]!, d);
  }
  return result.sort((a, b) => Number(a.id) - Number(b.id));
}

/** The Spool Panel from the Printer's status; null when the Printer reports no AMS and its external spool isn't loaded. */
export function spoolPanelOf(status: PrinterStatus): SpoolPanel | null {
  const ams = isObj(status.ams) ? status.ams : {};
  const trayNow = int(ams.tray_now) ?? NONE;

  if (trayNow === EXTERNAL) {
    const external = isObj(status.vt_tray) ? spoolOf(status.vt_tray) : { color: null, material: null };
    return { ams: [], external, loaded: external };
  }

  const unitsPresent = hexBits(ams.ams_exist_bits);
  const slotsFilled = hexBits(ams.tray_exist_bits);
  const units = (Array.isArray(ams.ams) ? ams.ams : [])
    .filter(isObj)
    .filter((unit) => unitsPresent === null || hasBit(unitsPresent, Number(unit.id)));
  if (units.length === 0) return null;

  let loaded: Spool | null = null;
  const views = units.map((unit): AmsView => {
    const id = Number(unit.id);
    const isHt = id >= HT_FIRST_ID;
    const trays = Array.isArray(unit.tray) ? unit.tray.filter(isObj) : [];
    const slotCount = isHt ? 1 : 4;
    let loadedSlot: number | null = null;
    const slots = Array.from({ length: slotCount }, (_, slot) => {
      const tray = trays.find((t) => Number(t.id) === slot);
      const trayIndex = isHt ? id : id * 4 + slot;
      const spool = tray && hasSpool(tray, slotsFilled, trayIndex) ? spoolOf(tray) : null;
      if (spool && trayIndex === trayNow) {
        loadedSlot = slot;
        loaded = spool;
      }
      return spool;
    });
    return { name: unitName(id), slots, loadedSlot };
  });
  return { ams: views, external: null, loaded };
}

/** A slot holds a Spool when the AMS says so (`tray_exist_bits`); without that, when it has a material. */
function hasSpool(tray: Obj, slotsFilled: bigint | null, trayIndex: number): boolean {
  if (slotsFilled !== null && trayIndex < HT_FIRST_ID) return hasBit(slotsFilled, trayIndex);
  return str(tray.tray_type) !== null;
}

function spoolOf(tray: Obj): Spool {
  const type = str(tray.tray_type);
  const color = type === null ? null : colorOf(tray.tray_color);
  return { color, material: type === null ? null : (str(tray.tray_sub_brands) ?? type) };
}

/** `RRGGBBAA` → `#rrggbb`; the alpha is dropped. */
function colorOf(value: unknown): string | null {
  const hex = str(value);
  return hex && /^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex) ? `#${hex.slice(0, 6).toLowerCase()}` : null;
}

function unitName(id: number): string {
  const index = id >= HT_FIRST_ID ? id - HT_FIRST_ID : id;
  return `${id >= HT_FIRST_ID ? "HT-" : ""}${String.fromCharCode(65 + index)}`;
}

function hexBits(value: unknown): bigint | null {
  const hex = str(value);
  if (hex === null || !/^[0-9a-f]+$/i.test(hex)) return null;
  return BigInt(`0x${hex}`);
}

function hasBit(bits: bigint, index: number): boolean {
  return Number.isInteger(index) && index >= 0 && ((bits >> BigInt(index)) & 1n) === 1n;
}

function int(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  return Number.isInteger(n) ? n : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isObj(value: unknown): value is Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
