import { area, bounds, contains, convexHull, designBounds, EPSILON, intersectsBox, partPoints, resolvePort, segmentDistance } from './geometry';
import { shortages } from './inventory';
import { dot, length, measure, mm, normalize, scale, sub, type Design, type Material, type Part, type Project, type Prop, type V2 } from './model';

export type Finding = { state: 'fail' | 'unknown' | 'warn' | 'pass'; title: string; detail: string; part?: string };
export function screen(project: Project, prop: Prop, design: Design, checkStock = true) {
  const catalog = new Map(project.materials.map(item => [item.id, item]));
  const findings: Finding[] = [];
  const report = (state: Finding['state'], title: string, detail: string, part?: string) => findings.push({ state, title, detail, part });
  const frame = design.parts.filter(part => part.kind === 'pipe' || part.kind === 'connector');
  const pipes = design.parts.filter(part => part.kind === 'pipe');
  const sticks = design.parts.filter(part => part.kind === 'stick');
  const cardboard = design.parts.filter(part => part.kind === 'cardboard');
  const used = new Set<string>();
  const assembly = designBounds(design, project.materials);
  const silhouette = bounds(cardboard.flatMap(part => partPoints(part, catalog.get(part.material))));
  const support = bounds([...frame, ...sticks].flatMap(part => partPoints(part, catalog.get(part.material))));
  const physicalLimits: [string, number | null, number | undefined][] = [
    ['Prop depth', prop.depth, assembly?.span[1]], ['Competition depth', project.rules.propDepth, assembly?.span[1]],
    ['Competition height', project.rules.maxHeight, assembly?.span[2]],
    ['Competition box width', project.rules.assembledBoxRequired && !project.rules.rotation ? project.rules.boxWidth : null, assembly?.span[0]],
    ['Competition box length', project.rules.assembledBoxRequired && !project.rules.rotation ? project.rules.boxLength : null, assembly?.span[1]],
    ['Assembled box height', project.rules.assembledBoxRequired ? project.rules.boxHeight : null, assembly?.span[2]],
  ];
  for (const [name, limit, actual] of physicalLimits) {
    if (limit == null || actual == null) continue;
    if (actual > limit + EPSILON) report('fail', `${name} exceeded`, `Modeled ${measure(actual)} with a limit of ${measure(limit)}.`);
    else report('pass', name, `${measure(actual)} within ${measure(limit)}.`);
  }
  if (project.rules.assembledBoxRequired && project.rules.rotation && assembly && project.rules.boxWidth && project.rules.boxLength) {
    const boxDiagonal = Math.hypot(project.rules.boxWidth, project.rules.boxLength);
    if (Math.max(assembly.span[0], assembly.span[1]) > boxDiagonal + EPSILON) report('fail', 'Prop box boundary', 'Even the box diagonal is shorter than the prop. Reduce the modeled size or use a different staging scenario.');
  }
  if (assembly && assembly.min[2] < -EPSILON) report('fail', 'Component below floor', 'Lift any component crossing Z = 0.');
  if (!cardboard.length) report('unknown', 'Cardboard silhouette missing', 'Add cardboard to check dimensions, mounting locations, and overhang.');
  else if (silhouette) {
    for (const [name, expected, actual] of [['Width', prop.width, silhouette.span[0]], ['Height', prop.height, silhouette.span[2]]] as const) {
      if (expected != null && Math.abs(expected - actual) > EPSILON) report('fail', `Cardboard ${name.toLowerCase()} differs from target`, `Modeled ${measure(actual)}. Target ${measure(expected)}.`);
    }
    if (support && !prop.allowOverhang && (support.min[0] < silhouette.min[0] - EPSILON || support.max[0] > silhouette.max[0] + EPSILON || support.max[2] > silhouette.max[2] + EPSILON)) {
      report('fail', 'Support extends past target bounds', 'Adjust the frame or allow support overhang in the prop settings.');
    }
    if (support && !prop.allowVisible && support.min[1] < silhouette.min[1] - EPSILON) report('fail', 'Support crosses the front plane', 'Keep supports behind the front plane or allow front-visible parts.');
  }
  if (!frame.length) report('unknown', 'PVC frame missing', 'Add components and define connections to evaluate the frame.');
  for (const part of design.parts) {
    const item = catalog.get(part.material);
    if (!item || item.kind !== part.kind) {
      report('fail', 'Material missing', 'Select a matching inventory item.', part.id);
      continue;
    }
    if (item.evidence !== 'measured') report('unknown', 'Stock measurements unverified', `${item.name} is marked ${item.evidence}. Verify before assembly.`, part.id);
    if (part.kind === 'cardboard') {
      if (partPoints(part, item).length < 6 || part.outline && area(part.outline) <= EPSILON) report('fail', 'Panel geometry incomplete', 'Add a valid panel outline or enter stock dimensions.', part.id);
      if ((part.thickness ?? item.thickness) == null) report('unknown', 'Cardboard depth unknown', 'Enter panel thickness or the depth of the intact box.', part.id);
      if (part.outline?.length && item.width != null && item.height != null) {
        const outline = bounds(part.outline.map(([x,z]) => [x,0,z]));
        if (outline && (outline.span[0] > item.width + EPSILON || outline.span[2] > item.height + EPSILON)) report('fail', 'Panel exceeds cardboard stock', 'Split the shape into panels or select a larger stock item.', part.id);
      }
    }
    if (part.kind === 'connector') {
      if (item.rotatable === false && part.rotation.some(angle => Math.abs(angle % 360) > 1e-6)) report('fail', 'Fixed connector rotated', 'Reset the rotation or use stock that permits rotation.', part.id);
      if (!item.sockets?.length || !item.body || item.body.some(value=>value<=0) || item.sockets.some(socket => socket.mouth == null || socket.insertion == null || !socket.sizes.length)) {
        report('unknown', 'Fitting dimensions incomplete', 'Measure the body, socket directions, mouths, and insertion depths.', part.id);
      }
    }
    if (part.kind === 'pipe' || part.kind === 'stick') {
      if (!part.end || item.length == null) {
        report('fail', 'Physical length missing', 'Add a measured stock length and model both endpoints.', part.id);
        continue;
      }
      const vector = sub(part.end, part.at);
      const actual = length(vector);
      if (Math.abs(actual - item.length) > EPSILON || actual <= EPSILON) report('fail', 'Unavailable physical length', `Modeled ${measure(actual)} but the assigned stock is ${measure(item.length)}. Confirm any cuts first.`, part.id);
      if (part.kind === 'pipe' && item.width == null) report('unknown', 'Pipe outside diameter unknown', 'Enter the measured outside diameter for collision and footprint checks.', part.id);
      const a = vector.map(Math.abs);
      if (part.kind === 'pipe' && a[1] >= Math.max(a[0], a[2]) && a[1] > 0 && project.rules.depthPipe != null && actual > project.rules.depthPipe + EPSILON) {
        report('fail', 'Depth pipe too long', `${measure(actual)} exceeds the individual pipe limit of ${measure(project.rules.depthPipe)}.`, part.id);
      }
      if (part.kind === 'stick') {
        const overlap = part.overlap;
        if (overlap == null || project.rules.minOverlap == null || project.rules.maxExtension == null) report('unknown', 'Paint stick attachment limits unverified', 'Record modeled overlap and the team’s measured limits.', part.id);
        if (overlap != null) {
          if (overlap < 0 || overlap > actual || (project.rules.minOverlap != null && overlap < project.rules.minOverlap - EPSILON)) report('fail', 'Insufficient paint stick overlap', `Check the modeled ${measure(overlap)} of overlap with ${part.attachment || 'the PVC'}.`, part.id);
          if (project.rules.maxExtension != null && actual-overlap > project.rules.maxExtension + EPSILON) report('fail', 'Paint stick extension exceeds limit', `Unsupported length is ${measure(actual-overlap)}.`, part.id);
        }
        if (!part.attachment) report('unknown', 'Paint stick attachment unspecified', 'Record where and how this stick is taped.', part.id);
      }
      if (part.kind === 'pipe') {
        let insertion = 0;
        for (const [index, port] of (part.ports ?? []).entries()) {
          if (!port) continue;
          const key = `${port.joint}/${port.socket}`;
          if (used.has(key)) report('fail', 'Socket occupied twice', `Only one pipe can use ${key}.`, part.id);
          used.add(key);
          const connection = resolvePort(port, design, catalog);
          if (!connection) { report('fail', 'Unresolved socket', `${key} is missing.`, part.id); continue; }
          if (!item.size || !connection.socket.sizes.includes(item.size)) report('fail', 'Pipe/socket size mismatch', `${key} does not list ${item.size || 'the pipe size'}.`, part.id);
          if (!connection.seated) { report('unknown', 'Socket insertion unknown', `Measure ${key} before building.`, part.id); continue; }
          const endpoint = index === 0 ? part.at : part.end;
          const direction = index === 0 ? normalize(vector) : scale(normalize(vector),-1);
          if (length(sub(endpoint, connection.seated)) > EPSILON || dot(direction, connection.direction) < 0.9998) report('fail', 'Pipe does not align with socket', `Snap ${part.id} to ${key} or adjust the fitting.`, part.id);
          insertion += connection.socket.insertion ?? 0;
        }
        if (actual < insertion - EPSILON) report('fail', 'Insufficient exposed pipe', 'The socket insertions exceed the pipe length.', part.id);
        if (!part.ports?.some(Boolean)) report('warn', 'No modeled pipe connection', 'Record the mechanical or taped attachment for this pipe.', part.id);
      }
      if ((part.kind === 'pipe' || part.kind === 'stick') && prop.forbidden.some(zone => intersectsBox(part.at, part.end!, zone.min, zone.max))) report('fail', 'Support enters an excluded region', 'Move this support outside the marked region.', part.id);
    }
    if (part.kind === 'connector' && prop.forbidden.some(zone => intersectsBox(part.at, part.at, zone.min, zone.max))) report('fail', 'Fitting enters an excluded region', 'Move the connector outside the marked region.', part.id);
  }
  for (const part of frame.filter(part => part.kind === 'connector')) {
    const item = catalog.get(part.material);
    if (item?.unusedSockets === false && item.sockets?.some(socket => !used.has(`${part.id}/${socket.id}`))) report('fail', 'Required socket unused', 'Populate every required socket or switch to a compatible fitting.', part.id);
  }
  for (const [i, p] of pipes.entries()) for (const q of pipes.slice(i + 1)) {
    if (!p.end || !q.end || p.ports?.some(port => port && q.ports?.some(other => other?.joint === port.joint))) continue;
    const diameter = ((catalog.get(p.material)?.width ?? 0) + (catalog.get(q.material)?.width ?? 0)) / 2;
    const separation = segmentDistance(p.at, p.end, q.at, q.end);
    if (separation + EPSILON < diameter) report('fail', 'PVC pipes intersect', `${p.id} and ${q.id} overlap without a shared modeled joint.`, p.id);
  }
  if (checkStock) for (const shortage of shortages(project, new Map([[prop.id, design]]))) {
    report('fail', 'Inventory shortage', `Need ${shortage.needed} more of ${shortage.item?.name ?? shortage.id} during simultaneous use.`);
  }

  const contact: V2[] = [];
  for (const part of design.parts.filter(part => part.kind !== 'tape')) {
    for (const point of partPoints(part, catalog.get(part.material))) if (Math.abs(point[2]) <= 3) contact.push([point[0], point[1]]);
    if (part.end) {
      const radius = (catalog.get(part.material)?.width ?? 0) / 2;
      if (Math.abs(part.at[2] - radius) <= 3 && Math.abs(part.end[2] - radius) <= 3) contact.push([part.at[0],part.at[1]], [part.end[0],part.end[1]]);
    }
  }
  const footprint = convexHull(contact);
  const mass = prop.verifiedMass;
  const center = mass?.center.every(value => value != null) ? mass.center as [number,number,number] : null;
  let moments: { edge: number; restoring: number; applied: number | null }[] | null = null;
  if (area(footprint) <= EPSILON) report('warn', 'Limited modeled floor contact', 'Model floor-contacting feet in both horizontal directions and check the assembled base.');
  if (!mass || !center || !Number.isFinite(mass.kg) || mass.kg <= 0) report('unknown', 'Center of mass unknown', 'Measure assembled mass and center of mass, including decorations and ballast, to calculate static tipping moments.');
  else if (footprint.length >= 3) {
    if (!contains(footprint, [center[0],center[1]])) report('warn', 'Center of mass outside support polygon', 'Review ballast, prop position, and floor contact before testing.');
    moments = footprint.map((point, i) => {
      const next = footprint[(i+1)%footprint.length];
      const distance = ((next[0]-point[0])*(center[1]-point[1])-(next[1]-point[1])*(center[0]-point[0])) / Math.hypot(next[0]-point[0],next[1]-point[1]);
      return { edge: i+1, restoring: mass.kg * 9.80665 * distance / 1000,
        applied: prop.lateralForce?.height != null ? prop.lateralForce.newtons * prop.lateralForce.height / 1000 : null };
    });
    if (moments.some(moment => moment.applied != null && moment.applied >= moment.restoring)) report('warn', 'Applied moment meets or exceeds restoring moment', 'Increase floor-contact width or depth, or reduce the verified force acting toward an edge.');
  }
  if (cardboard.length && frame.length) {
    report('unknown', 'Tape and cardboard joint strength unknown', 'Mark tape locations. Test the actual cardboard seams and connections under handling loads.');
    if (silhouette && support && silhouette.max[2] > support.max[2] + mm(4)) report('warn', 'Upper cardboard extends beyond modeled support', `Review the upper ${measure(silhouette.max[2]-support.max[2])}; consider a measured stick extension or another attachment.`);
    for (const x of prop.seams) {
      const reinforced = [...pipes, ...sticks].some(part => part.end && Math.min(part.at[0],part.end[0]) < x && Math.max(part.at[0],part.end[0]) > x);
      if (!reinforced) report('warn', 'Seam has no modeled crossing member', `Review the seam at X = ${measure(x)} and add a taped splint where needed.`);
    }
  }
  if (pipes.length && !pipes.some(pipe => pipe.end && sub(pipe.end,pipe.at).filter(delta => Math.abs(delta) > mm(2)).length > 1)) report('warn', 'Lateral bracing unverified', 'Check for twisting and racking. Record any bracing or taped reinforcement.');
  if (prop.mobile) report('warn', 'Moving prop', 'Test lifting points, floor clearance, sudden stops, and joint retention with the setup crew.');
  if (frame.length && !findings.some(result => result.state === 'fail')) report('pass', 'Modeled constraints', 'No hard failures were found within the checks and measurements available.');
  return { findings, dimensions: assembly?.span, footprint, moments };
}

export function pinPipe(part: Part, design: Design, materials: Material[], selectedEnd: number): Part | null {
  const port = part.ports?.[selectedEnd];
  if (!port || !part.end) return null;
  const catalog = new Map(materials.map(item => [item.id, item]));
  const socket = resolvePort(port, design, catalog);
  const material = catalog.get(part.material);
  if (!socket?.seated || !material?.length || !material.size || !socket.socket.sizes.includes(material.size)) return null;
  const far = socket.seated.map((value, i) => value + socket.direction[i] * material.length!) as Part['at'];
  return selectedEnd === 0 ? { ...part, at: socket.seated, end: far } : { ...part, at: far, end: socket.seated };
}
