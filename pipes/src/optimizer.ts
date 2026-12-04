import { designBounds, EPSILON, pipeBetween, rect, socketGeometry } from './geometry';
import { capacity, quantities, shortages } from './inventory';
import { pack } from './layout';
import { screen } from './screen';
import { active, add, dot, length, makePart, mm, nextPartId, normalize, rotate, scale, sub, uid,
  type Design, type Material, type Part, type Project, type Prop, type Socket, type V3 } from './model';

export const modes = ['Balanced design','Maximum modeled stability','Minimum PVC utilization','Minimum connector utilization','Fastest assembly','Smallest footprint','Maximum reuse','Custom'] as const;
export type Mode = typeof modes[number];
export type Weights = { stability: number; pvc: number; fittings: number; steps: number; footprint: number; scarcity: number };
export const defaultWeights: Weights = { stability: 5, pvc: 2, fittings: 2, steps: 1, footprint: 1, scarcity: 2 };
const weightsByMode: Partial<Record<Mode, Partial<Weights>>> = {
  'Maximum modeled stability': { stability: 18 }, 'Minimum PVC utilization': { pvc: 18 },
  'Minimum connector utilization': { fittings: 18 }, 'Fastest assembly': { steps: 18 },
  'Smallest footprint': { footprint: 18 }, 'Maximum reuse': { scarcity: 18 },
};
export type Candidate = {
  design: Design; score: number; pvc: number; pipes: number; fittings: number; sticks: number;
  footprint: number; height: number; steps: number; findings: ReturnType<typeof screen>['findings'];
};
type Fitting = { item: Material; rotation: V3; sockets: Socket[] };
const directions: V3[] = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const orientations: V3[] = [];
const seen = new Set<string>();
for (const x of [0,90,180,270]) for (const y of [0,90,180,270]) for (const z of [0,90,180,270]) {
  const turn: V3 = [x,y,z];
  const signature = directions.map(axis => rotate(axis,turn).map(n => Math.round(n)).join(',')).join(':');
  if (!seen.has(signature)) { seen.add(signature); orientations.push(turn); }
}
export function fitSockets(item: Material, wanted: V3[], size: string): Fitting | null {
  const usable = (item.sockets ?? []).filter(socket => socket.mouth != null && socket.insertion != null &&
    socket.insertion >= 0 && socket.mouth >= socket.insertion && socket.sizes.includes(size));
  if (item.unusedSockets !== true && item.sockets?.length !== wanted.length) return null;
  for (const rotation of item.rotatable === true ? orientations : [orientations[0]]) {
    const sockets = wanted.map(axis => usable.find(socket => dot(normalize(rotate(socket.direction,rotation)),axis) > 0.9998));
    if (sockets.every(Boolean) && new Set(sockets.map(socket => socket!.id)).size === wanted.length) return { item, rotation, sockets: sockets as Socket[] };
  }
  return null;
}

export function arrangeCardboard(project: Project, prop: Prop): Part[] {
  if (!prop.width || !prop.height) return [];
  const panels = project.materials.filter(item => item.kind === 'cardboard' && item.width && item.height && capacity(item) > 0);
  let best: Part[] = [], score = Infinity;
  for (const item of panels) for (const turned of [false,true]) {
    const unitW = (turned ? item.height : item.width)!, unitH = (turned ? item.width : item.height)!;
    const nx = Math.ceil(prop.width/unitW-1e-8), nz = Math.ceil(prop.height/unitH-1e-8);
    if (nx*nz > capacity(item) || nx*nz > 100 || (prop.outline && nx*nz !== 1)) continue;
    if (item.form === 'Intact box' && (prop.outline || nx*unitW-prop.width > EPSILON || nz*unitH-prop.height > EPSILON)) continue;
    const rank = nx*nz * 1e9 + nx*nz * unitW*unitH;
    if (rank >= score) continue;
    const parts: Part[] = [];
    for (let j=0;j<nz;j++) for (let i=0;i<nx;i++) {
      const w = Math.min(unitW, prop.width-i*unitW), h = Math.min(unitH, prop.height-j*unitH);
      const outline = prop.outline ?? rect(w,h);
      const panel = makePart(item,parts,[i*unitW,0,j*unitH]);
      if (turned) {
        panel.at[2] += h;
        panel.rotation = [0,90,0];
        panel.outline = outline.map(([x,z]) => [h-z,x]);
      } else panel.outline = outline;
      parts.push(panel);
    }
    best = parts; score = rank;
  }
  return best;
}

function assess(project: Project, prop: Prop, design: Design, mode: Mode, settings: Weights, checkStock: boolean): Candidate {
  const check = screen(project,prop,design,checkStock);
  const pipes = design.parts.filter(part => part.kind === 'pipe');
  const fittings = design.parts.filter(part => part.kind === 'connector');
  const sticks = design.parts.filter(part => part.kind === 'stick');
  const pvc = pipes.reduce((sum,part) => sum+(part.end ? length(sub(part.end,part.at)) : 0),0);
  const footprint = (check.dimensions?.[0] ?? 0)*(check.dimensions?.[1] ?? 0);
  const height = Math.max(0, ...[...pipes,...sticks].map(part => Math.max(part.at[2],part.end?.[2] ?? 0)));
  const steps = pipes.length+fittings.length+sticks.length+design.parts.filter(part => part.kind === 'cardboard').length;
  const scarcity = [...quantities(design)].reduce((sum,[id,count]) => sum+count/Math.max(1,capacity(project.materials.find(item => item.id === id) ?? { total:1,held:0,consumed:0,unavailable:0 } as Material)),0);
  const weights = mode === 'Custom' ? settings : { ...defaultWeights, ...weightsByMode[mode] };
  const modelCoveragePenalty = Math.max(0,1-height/(prop.height || height || 1))*10
    + (check.footprint.length < 3 ? 4 : 0) + (pipes.filter(pipe => pipe.end && Math.abs(pipe.at[2]-pipe.end[2]) > mm(10)).length < 2 ? 3 : 0);
  const score = weights.stability*modelCoveragePenalty + weights.pvc*pvc/mm(50) + weights.fittings*fittings.length
    + weights.steps*steps/2 + weights.footprint*footprint/(mm(48)*mm(18)) + weights.scarcity*scarcity;
  return { design, score, pvc, pipes: pipes.length, fittings: fittings.length, sticks: sticks.length, footprint, height, steps, findings: check.findings };
}
type Member = { a: number; b: number | null; direction: V3; stock: Material };
type Joint = { point: V3; fitting: Fitting };
function frameParts(joints: Joint[], members: Member[], existing: Part[]) {
  const parts = structuredClone(existing);
  const graph = joints.map(({ point, fitting }) => {
    const connector = makePart(fitting.item,parts,point);
    connector.rotation = fitting.rotation;
    parts.push(connector);
    return connector;
  });
  function facing(index: number, dir: V3) {
    return joints[index].fitting.sockets.find(socket => dot(socketGeometry(graph[index],socket).direction, dir) > 0.9998);
  }
  for (const member of members) {
    const a = facing(member.a,member.direction);
    if (!a) return null;
    const origin = graph[member.a];
    const socket = socketGeometry(origin,a);
    if (!socket.seated) return null;
    const pipe = makePart(member.stock,parts,socket.seated);
    pipe.end = add(socket.seated,scale(member.direction,member.stock.length!));
    pipe.ports = [{ joint: origin.id, socket: a.id }, null];
    if (member.b !== null) {
      const far = graph[member.b], b = facing(member.b,scale(member.direction,-1));
      if (!b) return null;
      const measured = pipeBetween(origin,a,far,b);
      if (!measured || Math.abs(member.stock.length!-measured.physical) > EPSILON) return null;
      pipe.end = measured.end; pipe.ports[1] = { joint: far.id, socket: b.id };
    }
    parts.push(pipe);
  }
  return parts;
}

function stickVersion(project: Project, prop: Prop, parts: Part[]) {
  const overlap = project.rules.minOverlap, extension = project.rules.maxExtension;
  if (overlap == null || extension == null) return null;
  const sticks = project.materials.filter(item => item.kind === 'stick' && item.length && capacity(item) > 0)
    .sort((a,b) => b.length!-a.length!);
  const copy = structuredClone(parts);
  const catalog = new Map(project.materials.map(item => [item.id,item]));
  const used = new Map<string,number>();
  for (const pipe of copy.filter(part => part.kind === 'pipe' && part.end && part.ports?.[0] && !part.ports[1] &&
    Math.abs(part.at[0]-part.end[0]) < EPSILON && Math.abs(part.at[1]-part.end[1]) < EPSILON && part.at[2] < part.end[2])) {
    const room = prop.height! - pipe.end![2];
    const stock = sticks.find(item => item.length! > overlap && Math.min(room,extension,item.length!-overlap) >= mm(1)
      && (used.get(item.id) ?? 0) < capacity(item));
    if (!stock) continue;
    const extend = Math.min(room,extension,stock.length!-overlap);
    const attached = stock.length!-extend;
    if (attached > pipe.end![2]-pipe.at[2]) continue;
    const shift = ((catalog.get(pipe.material)?.width ?? 0)+(stock.width ?? 0))/2;
    const stick = makePart(stock,copy,[pipe.at[0]+shift,pipe.at[1],pipe.end![2]-attached]);
    stick.overlap = attached; stick.attachment = `Tape along ${pipe.id}. Verify contact to the cardboard behind the intended mount line.`;
    copy.push(stick);
    used.set(stock.id,(used.get(stock.id) ?? 0)+1);
  }
  return copy.length > parts.length ? copy : null;
}
function centerOffset(fitting: Fitting, axis: V3) {
  const port = fitting.sockets.find(socket => dot(normalize(rotate(socket.direction,fitting.rotation)),axis) > 0.9998);
  return port ? port.mouth! - port.insertion! : 0;
}

export function generate(project: Project, prop: Prop, mode: Mode = 'Balanced design', settings = defaultWeights, checkStock = true, limit = 900) {
  const started = performance.now();
  if (prop.locked) return { options: [], tested: 0, elapsed: 0, bounded: false, blockers: ['This prop is locked.'] };
  if (!prop.width || !prop.height) return { options: [], tested: 0, elapsed: 0, bounded: false, blockers: ['Enter the target cardboard width and height.'] };
  const reservedParts = active(prop).parts.filter(part => part.locked && part.kind !== 'cardboard');
  if (reservedParts.length) return { options: [], tested: 0, elapsed: 0, bounded: false, blockers: ['The current design has locked supports. Unlock them or preserve this version before generating a replacement.'] };
  const existing = active(prop).parts.filter(part => part.kind === 'cardboard');
  const panels = existing.length ? existing : arrangeCardboard(project,prop);
  if (!panels.length) return { options: [], tested: 0, elapsed: 0, bounded: false, blockers: ['Add modeled cardboard panels or enter stock capable of covering the target dimensions.'] };
  const pipes = project.materials.filter(item => item.kind === 'pipe' && item.length && item.size && !item.fixed && capacity(item) > 0).sort((a,b) => b.length!-a.length!);
  const fittings = project.materials.filter(item => item.kind === 'connector' && item.body?.every(value => value > 0) && capacity(item) > 0);
  const options: Candidate[] = [];
  const blockerCounts = new Map<string, number>();
  const hashes = new Set<string>();
  let tested = 0;
  function consider(name: string, parts: Part[] | null) {
    if (!parts || tested >= limit) return;
    const key = JSON.stringify(parts.map(part => [part.material,part.at,part.end,part.rotation]));
    if (hashes.has(key)) return;
    hashes.add(key); tested++;
    const design = { id: uid(), name, parts, created: new Date().toISOString() };
    const result = assess(project,prop,design,mode,settings,checkStock);
    const failed = result.findings.filter(finding => finding.state === 'fail');
    if (!checkStock) {
      for (const [id,count] of quantities(design)) {
        const item = project.materials.find(stock => stock.id === id);
        if (!item || count > capacity(item)) failed.push({ state: 'fail',title: 'Inventory shortage for one prop',detail: item?.name ?? id });
      }
    }
    if (failed.length) {
      for (const issue of failed) {
        const message = `${issue.title}. ${issue.detail}`;
        blockerCounts.set(message,(blockerCounts.get(message) ?? 0)+1);
      }
    } else options.push(result);
  }
  const depthLimit = project.rules.depthPipe ?? Infinity;
  const panelBack = designBounds({ id:'panels',name:'',created:'',parts:panels },project.materials)?.max[1] ?? 0;
  const [xp,xn,yp,yn,zp,zn] = directions;
  for (const fittingStock of fittings) for (const size of new Set(pipes.map(pipe => pipe.size!))) {
    if (tested >= limit) break;
    const matching = pipes.filter(pipe => pipe.size === size);
    const depths = matching.filter(pipe => pipe.length! <= depthLimit + EPSILON);
    const posts = matching.filter(pipe => pipe.length! < prop.height! + EPSILON);
    const tee = fitSockets(fittingStock,[yp,yn,zp],size);
    if (tee) for (const vertical of posts) for (const foot of depths) {
      if (tested >= limit) break;
      const floor = Math.max(fittingStock.body![2]/2,(foot.width ?? 0)/2);
      const t = panelBack+floor;
      const y = t + foot.length! + centerOffset(tee,yn);
      for (const count of [1,2,3]) {
        const joints = Array.from({length:count},(_,i) => ({ point: [prop.width!*(i+1)/(count+1),y,floor] as V3, fitting:tee }));
        const members = joints.flatMap((_,a) => [{a,b:null,direction:yp,stock:foot},{a,b:null,direction:yn,stock:foot},{a,b:null,direction:zp,stock:vertical}]);
        const name = count === 1 ? 'Single T support' : count === 2 ? 'Paired T supports' : 'Three T supports';
        const parts = frameParts(joints,members,panels);
        consider(name,parts);
        if (parts) consider(`${name} + paint sticks`,stickVersion(project,prop,parts));
      }
    }
    const signs = [[xp,yp,zp],[xn,yp,zp],[xp,yn,zp],[xn,yn,zp],[xp,yp,zn],[xn,yp,zn],[xp,yn,zn],[xn,yn,zn]];
    const corners = signs.map(wanted => fitSockets(fittingStock,wanted,size));
    if (corners.some(corner => !corner)) continue;
    const corner = corners as Fitting[];
    const widths = matching.filter(pipe => pipe.length! < prop.width! + EPSILON);
    // Stacked uprights use measured coaxial sockets at each splice. Prefer taller
    // combinations first, then leave room in the budget for other base geometries.
    const splices = fittings.flatMap(stock => {
      if (capacity(stock)<4 || stock.sockets?.length===2 && project.rules.canCouple!==true) return [];
      const match=fitSockets(stock,[zp,zn],size);
      return match?[match]:[];
    });
    let stackedTrials=0;
    for (const splice of splices) for (const post of posts) for (const upper of posts) {
      if (tested>=limit || stackedTrials>=125) break;
      const jointFloor=Math.max(...fittingStock.body!)/2;
      const spliceHeight=post.length!+centerOffset(corner[0],zp)+centerOffset(splice,zn);
      const height=jointFloor+spliceHeight+upper.length!+centerOffset(splice,zp)+centerOffset(corner[4],zn);
      if (height+jointFloor>prop.height!+EPSILON || height<prop.height!*0.5) continue;
      for (const crossbar of widths.slice(0,4)) for (const foot of depths.slice(0,3)) {
        if (tested>=limit || stackedTrials>=125) break;
        const spanX=crossbar.length!+centerOffset(corner[0],xp)+centerOffset(corner[1],xn);
        const spanY=foot.length!+centerOffset(corner[0],yp)+centerOffset(corner[2],yn);
        if (spanX+jointFloor*2>prop.width!+EPSILON) continue;
        const x=(prop.width!-spanX)/2, y=panelBack+jointFloor;
        const joints:Joint[]=corner.map((fitting,i)=>({
          fitting,point:[x+(i%2?spanX:0),y+(i%4>=2?spanY:0),i>=4?height:jointFloor],
        }));
        for(let i=0;i<4;i++)joints.push({fitting:splice,point:[...joints[i].point.slice(0,2),jointFloor+spliceHeight] as V3});
        const members:Member[]=[];
        for(let i=0;i<8;i++){
          if(i%2===0)members.push({a:i,b:i+1,direction:xp,stock:crossbar});
          if(i%4<2)members.push({a:i,b:i+2,direction:yp,stock:foot});
          if(i<4)members.push({a:i,b:i+8,direction:zp,stock:post},{a:i+8,b:i+4,direction:zp,stock:upper});
        }
        stackedTrials++;
        consider('Stacked rear frame',frameParts(joints,members,panels));
      }
    }
    for (const crossbar of widths) for (const foot of depths) for (const post of posts) {
      if (tested >= limit) break;
      const spanX = crossbar.length! + centerOffset(corner[0],xp) + centerOffset(corner[1],xn);
      const spanY = foot.length! + centerOffset(corner[0],yp) + centerOffset(corner[2],yn);
      const spanZ = post.length! + centerOffset(corner[0],zp) + centerOffset(corner[4],zn);
      const body = fittingStock.body!;
      const floor = Math.max(...body)/2;
      if (spanX+Math.max(...body) > prop.width!+EPSILON || spanZ+floor+Math.max(...body)/2 > prop.height!+EPSILON) continue;
      const x = (prop.width!-spanX)/2, y = panelBack+floor;
      const joints = corner.map((fitting,i) => ({
        fitting, point: [x+(i%2?spanX:0),y+(i%4>=2?spanY:0),floor+(i>=4?spanZ:0)] as V3,
      }));
      const members: Member[] = [];
      for (const [i] of corner.entries()) {
        if (i % 2 === 0) members.push({ a:i,b:i+1,direction:xp,stock:crossbar });
        if (i % 4 < 2) members.push({ a:i,b:i+2,direction:yp,stock:foot });
        if (i < 4) members.push({ a:i,b:i+4,direction:zp,stock:post });
      }
      const parts = frameParts(joints,members,panels);
      consider('Rectangular rear frame',parts);
      if (parts && fittingStock.unusedSockets === true) {
        const partial = frameParts(joints.slice(0,4),members.filter(member => member.a < 4).map(member => member.b! >= 4 ? { ...member,b:null } : member),panels);
        consider('Open rear frame',partial);
        if (partial) consider('Open rear frame + paint sticks',stickVersion(project,prop,partial));
      }
    }
  }
  const blockers = [...blockerCounts].sort((a,b) => b[1]-a[1]).slice(0,6).map(([message]) => message);
  if (!pipes.length) blockers.unshift('Add available PVC with physical lengths and a nominal diameter.');
  if (!fittings.length || !tested && pipes.length) blockers.unshift('No configured fitting could form these templates with the available stock. Enter body dimensions, socket directions, seating distances, rotation and unused-socket rules, or build manually.');
  options.sort((a,b) => a.score-b.score || a.steps-b.steps);
  // Preserve alternatives across connector and pipe mixes for the set solver.
  const diverse: Candidate[] = [];
  const mixes = new Set<string>();
  for (const option of options) {
    const key = JSON.stringify([...quantities(option.design)].sort());
    if (mixes.has(key)) continue;
    mixes.add(key); diverse.push(option);
  }
  const topology = new Set<string>();
  const representatives = diverse.filter(candidate => {
    if (topology.has(candidate.design.name)) return false;
    topology.add(candidate.design.name); return true;
  }).slice(0,checkStock?7:14);
  const selected = [...new Set([...representatives,...diverse])].slice(0,checkStock?10:24).sort((a,b)=>a.score-b.score);
  return { options: selected, tested, elapsed: performance.now()-started, bounded: tested >= limit, blockers };
}

export function optimizeSet(project: Project, mode: Mode, weights: Weights, limit = 10000) {
  const started = performance.now();
  const chosen = new Map<string,Design>(project.props.filter(prop => prop.locked).map(prop => [prop.id,active(prop)]));
  const alternatives = project.props.filter(prop => !prop.locked).map(prop => ({ prop, result:generate(project,prop,mode,weights,false) }))
    .sort((a,b) => a.result.options.length-b.result.options.length || b.prop.priority-a.prop.priority);
  const missing = alternatives.find(item => !item.result.options.length);
  if (missing) return { designs: null, explored: 0, elapsed: performance.now()-started, detail: `${missing.prop.name}. ${missing.result.blockers[0] ?? 'No candidate matched the configured constraints.'}`, independentShortages: [], bounded: false };
  const independent = new Map(chosen);
  for (const item of alternatives) independent.set(item.prop.id,item.result.options[0].design);
  const independentShortages = shortages(project,independent).map(item => `${item.needed} × ${item.item?.name ?? item.id}`);
  let explored = 0, bestScore = Infinity, best: Map<string,Design> | null = null;
  const allUnlocked = new Set(alternatives.map(item => item.prop.id));
  function visit(index: number, score: number) {
    if (++explored > limit || score >= bestScore) return;
    const skip = new Set([...allUnlocked].filter(id => !chosen.has(id)));
    if (shortages(project,chosen,skip).length) return;
    if (index === alternatives.length) {
      if (project.rules.assembledBoxRequired && project.rules.boxWidth && project.rules.boxLength && !pack(project,'assembled',chosen,2000).placements) return;
      bestScore = score; best = new Map(chosen); return;
    }
    const item = alternatives[index];
    for (const candidate of item.result.options) {
      if (explored >= limit) break;
      chosen.set(item.prop.id,candidate.design);
      visit(index+1, score+candidate.score*Math.max(1,item.prop.priority));
      chosen.delete(item.prop.id);
    }
  }
  visit(0,0);
  const designs = best as Map<string,Design> | null;
  return { designs, explored, elapsed: performance.now()-started,
    detail: designs ? 'Best set found among retained candidates and tested placements.' : 'No retained combination met simultaneous stock and configured staging constraints.',
    independentShortages, bounded: explored >= limit || alternatives.some(item => item.result.bounded) };
}

export function defaultDemoLabel(label: string, part: Part) {
  if (part.kind !== 'pipe' || !part.end) return '';
  const delta = sub(part.end,part.at).map(Math.abs);
  const bottom = Math.min(part.at[2],part.end[2]) < mm(3);
  if (delta[1] > Math.max(delta[0],delta[2])) return bottom ? 'BD' : 'L1D';
  if (delta[0] > delta[2]) return bottom ? 'BW' : 'L1W';
  return label;
}
