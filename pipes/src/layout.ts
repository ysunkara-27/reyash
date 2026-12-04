import { area, bounds, convexHull, designBounds, overlaps, partPoints, rect } from './geometry';
import { active, measure, mm, type Context, type Design, type Placement, type Project, type Prop, type V2, type V3 } from './model';

export function footprint(prop: Prop, project: Project, scenario: Context, design = active(prop)): V2[][] {
  const items = new Map(project.materials.map(item => [item.id, item]));
  if (scenario === 'transport') {
    // Simple side-by-side staging of disassembled components. No stacking is assumed.
    let lane = 0;
    return design.parts.flatMap(part => {
      const material = items.get(part.material);
      const shape = bounds(partPoints(part, material));
      if (!shape) return [];
      const dimensions = part.kind === 'cardboard' ? [...shape.span].sort((a,b) => b-a) : part.end && material?.length
        ? [material.length, material.width ?? mm(0.5)] : [...shape.span].sort((a,b) => b-a);
      const a = dimensions[0], b = Math.max(dimensions[1], mm(0.125));
      const polygon = rect(a, b).map(([x,y]): V2 => [x,y+lane]);
      lane += b;
      return [polygon];
    });
  }
  return design.parts.filter(part => part.kind !== 'tape').flatMap(part => {
    const material = items.get(part.material);
    const points = partPoints(part, material);
    if (part.end) {
      const axis: V2 = [part.end[0]-part.at[0], part.end[1]-part.at[1]];
      const span = Math.hypot(...axis);
      const r = (material?.width ?? mm(0.25)) / 2;
      if (span < 0.01) return [rect(r*2,r*2).map(([x,y]): V2 => [x+part.at[0]-r,y+part.at[1]-r])];
      const normal: V2 = [-axis[1]*r/span, axis[0]*r/span];
      const tilted = Math.abs(part.end[2]-part.at[2]) / Math.hypot(span, part.end[2]-part.at[2]);
      const along: V2 = [axis[0]*r*tilted/span,axis[1]*r*tilted/span];
      return [[
        [part.at[0]-along[0]+normal[0],part.at[1]-along[1]+normal[1]],
        [part.at[0]-along[0]-normal[0],part.at[1]-along[1]-normal[1]],
        [part.end[0]+along[0]-normal[0],part.end[1]+along[1]-normal[1]],
        [part.end[0]+along[0]+normal[0],part.end[1]+along[1]+normal[1]],
      ]];
    }
    const hull = convexHull(points.map(([x,y]) => [x,y]));
    if (hull.length >= 3 && area(hull) > 0) return [hull];
    const b = bounds(points);
    return b ? [rect(Math.max(b.span[0],mm(0.125)),Math.max(b.span[1],mm(0.125))).map(([x,y]): V2 => [x+b.min[0],y+b.min[1]])] : [];
  });
}
export function positioned(polygons: V2[][], placement: Pick<Placement,'x'|'y'|'angle'>) {
  const angle = placement.angle * Math.PI/180;
  const rotated = polygons.map(poly => poly.map(([x,y]): V2 => [Math.cos(angle)*x-Math.sin(angle)*y,Math.sin(angle)*x+Math.cos(angle)*y]));
  const b = flatBounds(rotated);
  if (!b) return rotated;
  return rotated.map(poly => poly.map(([x,y]): V2 => [x-b.min[0]+placement.x,y-b.min[1]+placement.y]));
}
const flatBounds = (polygons: V2[][]) => bounds(polygons.flat().map(([x,y]): V3 => [x,y,0]));
export const collision = (left: V2[][], right: V2[][], clearance = 0) => left.some(poly => right.some(other => overlaps(poly,other,clearance)));
export const fits = (polys: V2[][], width: number, height: number, clearance: number) => polys.flat().every(([x,y]) => x >= clearance-0.5 && y >= clearance-0.5 && x <= width-clearance+0.5 && y <= height-clearance+0.5);

export function pack(project: Project, scenario: Context, overrides = new Map<string,Design>(), limit = 12000) {
  const width = project.rules.boxWidth, height = project.rules.boxLength;
  if (width == null || height == null) return { placements: null, explored: 0, bounded: false, reason: 'Enter the box width and length.' };
  const items = project.props.map(prop => ({ prop, shape: footprint(prop,project,scenario,overrides.get(prop.id) ?? active(prop)) }))
    .sort((a,b) => {
      const size = (polys: V2[][]) => { const b = flatBounds(polys); return b ? b.span[0]*b.span[1] : 0; };
      return size(b.shape)-size(a.shape) || b.prop.priority-a.prop.priority;
    });
  const tooTall = scenario === 'assembled' && project.rules.boxHeight != null ? project.props.find(prop => (designBounds(overrides.get(prop.id) ?? active(prop),project.materials)?.span[2] ?? 0) > project.rules.boxHeight!+0.5) : null;
  if (tooTall) return { placements:null,explored:0,bounded:false,reason: `${tooTall.name} is taller than the assembled prop box.` };
  const missing = items.find(item => !item.shape.length);
  if (missing) return { placements: null, explored: 0, bounded: false, reason: `${missing.prop.name} has no modeled footprint.` };
  const placed: { placement: Placement; polygons: V2[][]; clearance: number }[] = [];
  let explored = 0;
  function visit(index: number): boolean {
    if (index === items.length) return true;
    if (explored >= limit) return false;
    const { prop, shape } = items[index];
    const edge = prop.clearance;
    const xs = new Set([edge]);
    const ys = new Set([edge]);
    for (const current of placed) {
      const b = flatBounds(current.polygons)!;
      xs.add(b.max[0]+current.clearance+edge); ys.add(b.max[1]+current.clearance+edge);
      if (b.min[0] >= edge) xs.add(b.min[0]);
      if (b.min[1] >= edge) ys.add(b.min[1]);
    }
    for (const angle of project.rules.rotation ? [0,90,180,270] : [0]) for (const y of ys) for (const x of xs) {
      if (++explored > limit) return false;
      const placement = { prop: prop.id, x, y, angle, order: project.props.indexOf(prop)+1 };
      const polygons = positioned(shape,placement);
      if (!fits(polygons,width!,height!,edge) || placed.some(current => collision(current.polygons,polygons,current.clearance+edge))) continue;
      placed.push({ placement, polygons, clearance: edge });
      if (visit(index+1)) return true;
      placed.pop();
    }
    return false;
  }
  const success = visit(0);
  return {
    placements: success ? placed.map(current => current.placement) : null,
    explored: Math.min(explored, limit), bounded: explored >= limit,
    reason: success ? '' : 'No layout found in the tested rotations and edge positions. Try a manual position, verify clearances, or change the staging scenario.',
  };
}

export function inspectLayout(project: Project, scenario: Context, placements: Placement[]) {
  const width = project.rules.boxWidth ?? 0, height = project.rules.boxLength ?? 0;
  const problems: string[] = [];
  const shapes = placements.flatMap(placement => {
    const prop = project.props.find(item => item.id === placement.prop);
    return prop ? [{ placement, prop, polys: positioned(footprint(prop,project,scenario),placement) }] : [];
  });
  for (const prop of project.props) if (!placements.some(placement => placement.prop === prop.id)) problems.push(`${prop.name} has no placement.`);
  if (scenario === 'assembled' && project.rules.boxHeight != null) for (const prop of project.props) {
    const modeled = Math.max(designBounds(active(prop),project.materials)?.span[2] ?? 0,prop.height ?? 0);
    if (modeled != null && modeled > project.rules.boxHeight + 0.5) problems.push(`${prop.name} is ${measure(modeled-project.rules.boxHeight)} taller than the box.`);
  }
  for (const [i, model] of shapes.entries()) {
    const { prop, placement, polys } = model;
    if (!polys.length) { problems.push(`${prop.name} has no modeled footprint.`); continue; }
    const design = active(prop);
    if (!design.parts.some(part=>part.kind==='pipe')) problems.push(`${prop.name} has no modeled PVC base. Its footprint is provisional.`);
    if (!project.rules.rotation && placement.angle % 360 !== 0) problems.push(`${prop.name} is rotated while rotation is disabled.`);
    if (!fits(polys,width,height,0)) problems.push(`${prop.name} crosses the box boundary.`);
    else if (!fits(polys,width,height,prop.clearance)) problems.push(`${prop.name} has insufficient clearance at the box edge.`);
    for (const other of shapes.slice(i+1)) {
      if (collision(polys,other.polys)) problems.push(`${prop.name} overlaps ${other.prop.name}.`);
      else if (collision(polys,other.polys,prop.clearance+other.prop.clearance)) problems.push(`${prop.name} and ${other.prop.name} have insufficient clearance.`);
    }
    if (scenario === 'removal') {
      const b = flatBounds(polys)!;
      const exit = [[b.min[0],0],[b.max[0],0],[b.max[0],b.min[1]],[b.min[0],b.min[1]]] as V2[];
      if (shapes.some(other => other.placement.order >= placement.order && other !== model && collision([exit],other.polys))) problems.push(`${prop.name} may be blocked on the direct path to the front edge.`);
    }
  }
  // Deterministic raster estimate of occupied union area, avoiding double-counting layers.
  const resolution = 140;
  let occupied = 0;
  const polygons = shapes.flatMap(shape => shape.polys).map(poly => ({ poly, b: flatBounds([poly])! }));
  if (width && height) for (let j = 0; j < resolution; j++) for (let i = 0; i < resolution; i++) {
    const x = width*(i+0.5)/resolution, y = height*(j+0.5)/resolution;
    if (polygons.some(({ poly,b }) => x >= b.min[0] && x <= b.max[0] && y >= b.min[1] && y <= b.max[1] &&
      poly.every(([a,c],k) => { const [d,e] = poly[(k+1)%poly.length]; return (d-a)*(y-c)-(e-c)*(x-a) >= -1e-7; }))) occupied++;
  }
  return { shapes, problems, percent: 100*occupied/(resolution*resolution) };
}
