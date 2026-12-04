// Millimeters for geometry, degrees for editor rotations. Null represents an unknown measurement.
export type V3 = [number, number, number];
export type V2 = [number, number];
export type Evidence = 'unknown' | 'approximate' | 'measured';
export type Kind = 'pipe' | 'connector' | 'cardboard' | 'stick' | 'tape' | 'supplement';
export type Context = 'assembled' | 'transport' | 'setup' | 'removal' | 'stage';
export type Socket = { id: string; direction: V3; mouth: number | null; insertion: number | null; sizes: string[] };
export type Material = {
  id: string; kind: Kind; name: string; total: number; unavailable: number; held: number; consumed: number;
  evidence: Evidence; notes: string;
  size?: string; wall?: string; nominalLength?: number | null; length?: number | null;
  width?: number | null; height?: number | null; thickness?: number | null; mass?: number | null;
  sockets?: Socket[]; body?: V3 | null; joint?: string; unusedSockets?: boolean | null; rotatable?: boolean | null;
  corrugation?: string; form?: string; fixed?: boolean; parentStockId?: string;
};
export type Port = { joint: string; socket: string };
export type Part = {
  id: string; kind: Kind; material: string; at: V3; rotation: V3; end?: V3;
  ports?: [Port | null, Port | null]; outline?: V2[]; thickness?: number | null;
  overlap?: number | null; attachment?: string; locked?: boolean; mass?: number | null;
};
export type Design = { id: string; name: string; parts: Part[]; created: string };
export type Prop = {
  id: string; name: string; width: number | null; height: number | null; depth: number | null;
  clearance: number; mobile: boolean; locked: boolean; reserve: boolean;
  allowVisible: boolean; allowOverhang: boolean; priority: number; start: number | null; finish: number | null;
  notes: string; seams: number[]; forbidden: { min: V3; max: V3 }[];
  outline?: V2[]; image?: string; imageScale?: number; designs: Design[]; active: string;
  verifiedMass?: { kg: number; center: [number|null,number|null,number|null] }; lateralForce?: { newtons: number; height: number | null };
};
export type Rules = {
  boxWidth: number | null; boxLength: number | null; boxHeight: number | null; maxHeight: number | null;
  depthPipe: number | null; propDepth: number | null; minOverlap: number | null; maxExtension: number | null;
  canCut: boolean; canCouple: boolean | null; kerf: number | null; offcut: number | null;
  rotation: boolean; assembledBoxRequired: boolean | null; reuse: boolean; crew: number | null; setupMinutes: number | null; notes: string;
};
export type Placement = { prop: string; x: number; y: number; angle: number; order: number };
export type Task = { id: string; prop: string; title: string; person: string; minutes: number | null; actual: number | null };
export type CutRecord = { id: string; source: string; cuts: number[]; waste: number; status: 'planned' | 'confirmed' };
export type Project = {
  id: string; name: string; demo: boolean; materials: Material[]; props: Prop[]; rules: Rules;
  placements: Partial<Record<Context, Placement[]>>; tasks: Task[]; cuts: CutRecord[];
  snapshots: { date: string; items: Material[] }[];
};
export type Workspace = { version: 1; current: string; projects: Project[] };
export const kinds: Record<Kind, string> = { pipe: 'PVC pipes', connector: 'Connectors', cardboard: 'Cardboard', stick: 'Paint sticks', tape: 'Tape', supplement: 'Supplemental' };
export const prefix: Record<Kind, string> = { pipe: 'P', connector: 'C', cardboard: 'B', stick: 'W', tape: 'T', supplement: 'S' };
export const uid = () => globalThis.crypto.randomUUID();
export const mm = (inches: number) => inches * 25.4;
export const inch = (millimeters: number) => millimeters / 25.4;
export const measure = (value: number | null | undefined) => value == null ? 'Unknown' : `${Number(inch(value).toFixed(2))}″`;

function readNumber(value: string): number {
  const fraction = value.trim().match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (fraction) {
    if (Number(fraction[3]) === 0) throw new Error('A fraction needs a nonzero denominator.');
    return Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3]);
  }
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) throw new Error('Enter a measurement such as 18 in, 1.5 ft, or 1\'6".');
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error('Enter a finite measurement.');
  return parsed;
}

export function parseMeasurement(raw: string): number | null {
  const source = raw.toLowerCase().trim().replace(/[′’]/g, "'").replace(/[″“”]/g, '"');
  if (!source) return null;
  const sign = source.startsWith('-') ? -1 : 1;
  const value = source.replace(/^[-+]/, '').trim();
  const feet = value.match(/^(.+?)\s*(?:'|feet\b|foot\b|ft\b)\s*(.*?)\s*(?:inches\b|inch\b|in\b|")?$/);
  if (feet) return sign * mm(12 * readNumber(feet[1]) + (feet[2] ? readNumber(feet[2]) : 0));
  const metric = value.match(/^(.+?)\s*(cm|mm)$/);
  if (metric) return sign * readNumber(metric[1]) * (metric[2] === 'cm' ? 10 : 1);
  return sign * mm(readNumber(value.replace(/\s*(?:inches\b|inch\b|in\b|")$/, '')));
}

export const add = (a: V3, b: V3): V3 => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
export const scale = (a: V3, k: number): V3 => [a[0]*k, a[1]*k, a[2]*k];
export const length = (a: V3) => Math.hypot(...a);
export const dot = (a: V3, b: V3) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
export const normalize = (a: V3) => length(a) > 0 ? scale(a, 1 / length(a)) : [0, 0, 0] as V3;
export function rotate(value: V3, rotation: V3): V3 {
  const [x, y, z] = rotation.map(a => a * Math.PI / 180);
  const a = value[0], b = value[1] * Math.cos(x) - value[2] * Math.sin(x), c = value[1] * Math.sin(x) + value[2] * Math.cos(x);
  const d = a * Math.cos(y) + c * Math.sin(y), e = -a * Math.sin(y) + c * Math.cos(y);
  return [d * Math.cos(z) - b * Math.sin(z), d * Math.sin(z) + b * Math.cos(z), e];
}

export const active = (prop: Prop) => prop.designs.find(design => design.id === prop.active) ?? prop.designs[0];
export const blankDesign = (name = 'Working design'): Design => ({ id: uid(), name, parts: [], created: new Date().toISOString() });
export function blankProp(name = 'Untitled prop'): Prop {
  const design = blankDesign();
  return { id: uid(), name, width: null, height: null, depth: null, clearance: 0, mobile: false,
    locked: false, reserve: false, allowVisible: false, allowOverhang: false, priority: 1,
    start: null, finish: null, notes: '', seams: [], forbidden: [], designs: [design], active: design.id };
}
export function blankProject(name = 'Untitled competition'): Project {
  return {
    id: uid(), name, demo: false, materials: [], props: [blankProp()],
    rules: { boxWidth: null, boxLength: null, boxHeight: null, maxHeight: null, depthPipe: null, propDepth: null,
      minOverlap: null, maxExtension: null, canCut: false, canCouple: null, kerf: null, offcut: null,
      rotation: false, assembledBoxRequired: null, reuse: false, crew: null, setupMinutes: null, notes: '' },
    placements: {}, tasks: [], cuts: [], snapshots: [],
  };
}
export function nextPartId(kind: Kind, parts: Part[]) {
  const used = new Set(parts.map(part => part.id));
  let number = 1;
  while (used.has(prefix[kind] + String(number).padStart(2, '0'))) number++;
  return prefix[kind] + String(number).padStart(2, '0');
}

export function makePart(material: Material, parts: Part[], at: V3 = [0, 0, 0]): Part {
  const part = { id: nextPartId(material.kind, parts), kind: material.kind, material: material.id, at, rotation: [0, 0, 0] as V3 };
  if (material.kind === 'cardboard' && material.width != null && material.height != null) {
    return { ...part, outline: [[0, 0], [material.width, 0], [material.width, material.height], [0, material.height]], thickness: material.thickness };
  }
  if ((material.kind === 'pipe' || material.kind === 'stick') && material.length != null) {
    return { ...part, end: add(at, [0, 0, material.length]), ports: [null, null] };
  }
  return part;
}
