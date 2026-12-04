import { add, dot, length, normalize, rotate, scale, sub, type Design, type Material, type Part, type Port, type Socket, type V2, type V3 } from './model';

export const EPSILON = 0.5;
export const rect = (w: number, h: number): V2[] => [[0, 0], [w, 0], [w, h], [0, h]];
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export function partPoint(part: Part, offset: V3) {
  return add(part.at, rotate(offset, part.rotation));
}
export function socketGeometry(connector: Part, socket: Socket) {
  const direction = normalize(rotate(socket.direction, connector.rotation));
  return {
    direction,
    mouth: socket.mouth == null ? null : add(connector.at, scale(direction, socket.mouth)),
    seated: socket.mouth == null || socket.insertion == null ? null : add(connector.at, scale(direction, socket.mouth - socket.insertion)),
  };
}
export function resolvePort(port: Port, design: Design, catalog: Map<string, Material>) {
  const connector = design.parts.find(part => part.id === port.joint && part.kind === 'connector');
  const material = connector && catalog.get(connector.material);
  const socket = material?.sockets?.find(item => item.id === port.socket);
  if (!connector || !material || !socket) return null;
  return { connector, material, socket, ...socketGeometry(connector, socket) };
}
export function pipeBetween(jointA: Part, a: Socket, jointB: Part, b: Socket) {
  const left = socketGeometry(jointA, a);
  const right = socketGeometry(jointB, b);
  if (!left.seated || !right.seated) return null;
  const vector = sub(right.seated, left.seated);
  const direction = normalize(vector);
  if (dot(direction, left.direction) < 0.9998 || dot(scale(direction, -1), right.direction) < 0.9998) return null;
  const exposed = length(vector) - (a.insertion ?? 0) - (b.insertion ?? 0);
  if (exposed < 0) return null;
  return { at: left.seated, end: right.seated, physical: length(vector), exposed, centers: length(sub(jointB.at, jointA.at)) };
}
export function panelPoints(part: Part, material?: Material) {
  const outline = part.outline ?? (material?.width != null && material.height != null ? rect(material.width, material.height) : []);
  const depth = part.thickness ?? material?.thickness ?? 0;
  return outline.flatMap(([x, z]) => [partPoint(part, [x, 0, z]), partPoint(part, [x, depth, z])]);
}
export function partPoints(part: Part, material?: Material): V3[] {
  if (part.kind === 'cardboard') return panelPoints(part, material);
  if (part.end) {
    const axis = normalize(sub(part.end, part.at));
    const radius = (material?.kind === 'stick' ? Math.max(material.width ?? 0, material.thickness ?? 0) : material?.width ?? 0) / 2;
    const eccentricity = axis.map(component => Math.sqrt(Math.max(0, 1 - component ** 2)) * radius);
    return [part.at, part.end].flatMap(point => [
      point.map((coordinate, i) => coordinate - eccentricity[i]) as V3,
      point.map((coordinate, i) => coordinate + eccentricity[i]) as V3,
    ]);
  }
  const body = material?.body;
  if (body) {
    return [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => partPoint(part, [x*body[0]/2, y*body[1]/2, z*body[2]/2]))));
  }
  return [part.at];
}
export function bounds(points: V3[]) {
  if (!points.length) return null;
  const min = [...points[0]] as V3;
  const max = [...points[0]] as V3;
  for (const point of points) for (let i = 0; i < 3; i++) {
    min[i] = Math.min(min[i], point[i]); max[i] = Math.max(max[i], point[i]);
  }
  return { min, max, span: sub(max, min) };
}
export const designBounds = (design: Design, materials: Material[]) => {
  const catalog = new Map(materials.map(material => [material.id, material]));
  return bounds(design.parts.flatMap(part => partPoints(part, catalog.get(part.material))));
};
export function cross(a: V2, b: V2, c: V2) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
export function convexHull(points: V2[]): V2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 2) return sorted;
  const chain = (direction: V2[]) => {
    const result: V2[] = [];
    for (const point of direction) {
      while (result.length >= 2 && cross(result.at(-2)!, result.at(-1)!, point) <= 0) result.pop();
      result.push(point);
    }
    return result.slice(0, -1);
  };
  return [...chain(sorted), ...chain(sorted.reverse())];
}
export function contains(polygon: V2[], point: V2) {
  let inside = false;
  for (let i = 0; i < polygon.length; i++) {
    const [x, y] = polygon[i], [a, b] = polygon[(i + 1) % polygon.length];
    if ((y > point[1]) !== (b > point[1]) && point[0] < (a - x) * (point[1] - y) / (b - y) + x) inside = !inside;
  }
  return inside;
}
export function area(poly: V2[]) {
  return Math.abs(poly.reduce((sum, point, i) => {
    const next = poly[(i+1) % poly.length];
    return sum + point[0]*next[1] - point[1]*next[0];
  }, 0)) / 2;
}
export function overlaps(left: V2[], right: V2[], clearance = 0) {
  if (!left.length || !right.length) return false;
  for (const polygon of [left, right]) {
    for (const [i, point] of polygon.entries()) {
      const next = polygon[(i + 1) % polygon.length];
      const axis = normalize([point[1] - next[1], next[0] - point[0], 0]);
      if (length(axis) === 0) continue;
      const project = (points: V2[]) => points.map(([x, y]) => x*axis[0]+y*axis[1]);
      const a = project(left), b = project(right);
      if (Math.max(...a)+clearance <= Math.min(...b)+EPSILON || Math.max(...b)+clearance <= Math.min(...a)+EPSILON) return false;
    }
  }
  return true;
}
export function intersectsBox(a: V3, b: V3, min: V3, max: V3) {
  let start = 0, end = 1;
  for (let axis = 0; axis < 3; axis++) {
    const delta = b[axis] - a[axis];
    if (Math.abs(delta) < 1e-9) {
      if (a[axis] < min[axis] || a[axis] > max[axis]) return false;
      continue;
    }
    const p = (min[axis] - a[axis]) / delta;
    const q = (max[axis] - a[axis]) / delta;
    start = Math.max(start, Math.min(p, q));
    end = Math.min(end, Math.max(p, q));
    if (start > end) return false;
  }
  return true;
}

export function segmentDistance(p: V3, pEnd: V3, q: V3, qEnd: V3) {
  const u = sub(pEnd,p), v = sub(qEnd,q), w = sub(p,q);
  const a = dot(u,u), b = dot(u,v), c = dot(v,v), d = dot(u,w), e = dot(v,w);
  if (a === 0 && c === 0) return length(w);
  if (a === 0) return length(sub(w, scale(v, clamp(e/c, 0, 1))));
  if (c === 0) return length(add(w, scale(u, clamp(-d/a, 0, 1))));
  const denominator = a*c-b*b;
  let s = denominator > 1e-9 ? clamp((b*e-c*d)/denominator, 0, 1) : 0;
  const t = clamp((b*s+e)/c, 0, 1);
  s = clamp((b*t-d)/a, 0, 1);
  return length(sub(add(w, scale(u,s)), scale(v,t)));
}
