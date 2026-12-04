import { blankProject, kinds, mm, uid, type Kind, type Material, type Project, type Workspace } from './model';
import { demoProject, newMaterial } from './demo';

export const key = 'raas-prop-builder/v1';
export const initialWorkspace = (): Workspace => {
  const demo = demoProject();
  return { version:1,current:demo.id,projects:[demo] };
};

const record = (value: unknown): value is Record<string,unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const num = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const text = (value: unknown) => typeof value === 'string';
const optionalNumber = (value: unknown) => value == null || num(value);
const vector = (value: unknown,size: number) => Array.isArray(value) && value.length === size && value.every(num);
const kind = (value: unknown): value is Kind => typeof value === 'string' && Object.hasOwn(kinds,value);
const integer = (value: unknown) => num(value) && Number.isInteger(value) && Number(value) >= 0;

function readProject(value: unknown): Project {
  if (!record(value) || !text(value.id) || !text(value.name) || !Array.isArray(value.materials) || !Array.isArray(value.props)) throw new Error('The file is missing a valid project, material catalog, or prop list.');
  const base = blankProject();
  const project = { ...base,...value,rules:{ ...base.rules,...(record(value.rules)?value.rules:{}) } } as Project;
  const { rules } = project;
  const measurements = [rules.boxWidth,rules.boxLength,rules.boxHeight,rules.maxHeight,rules.depthPipe,rules.propDepth,rules.minOverlap,rules.maxExtension,rules.kerf,rules.offcut,rules.crew,rules.setupMinutes];
  if (!measurements.every(value => optionalNumber(value) && (value == null || value >= 0))) throw new Error('Competition settings contain an invalid measurement.');
  for (const material of project.materials) {
    if (!record(material) || !text(material.id) || !text(material.name) || !kind(material.kind) ||
      ![material.total,material.held,material.unavailable,material.consumed].every(integer) ||
      ![material.length,material.nominalLength,material.height,material.width,material.thickness,material.mass].every(optionalNumber) ||
      (material.body != null && !vector(material.body,3)) ||
      (material.sockets != null && (!Array.isArray(material.sockets) || material.sockets.some(socket => !record(socket) ||
        !text(socket.id) || !vector(socket.direction,3) || !optionalNumber(socket.mouth) || !optionalNumber(socket.insertion) || !Array.isArray(socket.sizes) || !socket.sizes.every(text))))) {
      throw new Error('An inventory row or custom socket contains invalid data.');
    }
  }
  for (const prop of project.props) {
    if (!record(prop) || !text(prop.id) || !text(prop.name) || !Array.isArray(prop.designs) || !prop.designs.length ||
      !prop.designs.some(design => record(design) && design.id === prop.active) ||
      ![prop.width,prop.height,prop.depth,prop.start,prop.finish].every(optionalNumber) || !num(prop.clearance) ||
      !Array.isArray(prop.seams) || !prop.seams.every(num) || !Array.isArray(prop.forbidden) ||
      prop.forbidden.some(zone => !record(zone) || !vector(zone.min,3) || !vector(zone.max,3)) ||
      prop.verifiedMass != null && (!record(prop.verifiedMass) || !num(prop.verifiedMass.kg) || !(Array.isArray(prop.verifiedMass.center)&&prop.verifiedMass.center.length===3&&prop.verifiedMass.center.every(optionalNumber))) ||
      prop.outline != null && (!Array.isArray(prop.outline) || !prop.outline.every(point => vector(point,2))) ||
      prop.image != null && (typeof prop.image !== 'string' || !/^data:image\/(png|jpeg|webp|gif);base64,/.test(prop.image))) throw new Error('A prop design is incomplete or contains an invalid reference image.');
    for (const design of prop.designs) {
      if (!record(design) || !text(design.id) || !text(design.name) || !Array.isArray(design.parts) || design.parts.some(part =>
        !record(part) || !text(part.id) || !text(part.material) || !kind(part.kind) || !vector(part.at,3) || !vector(part.rotation,3) ||
        part.end != null && !vector(part.end,3) ||
        part.outline != null && (!Array.isArray(part.outline) || !part.outline.every(point => vector(point,2))) ||
        part.ports != null && (!Array.isArray(part.ports) || part.ports.length !== 2 || part.ports.some(port => port != null && (!record(port) || !text(port.joint) || !text(port.socket))))))
        throw new Error('A design contains invalid component geometry or connections.');
    }
  }
  if (!record(project.placements) || Object.values(project.placements).some(placements => !Array.isArray(placements) || placements.some(placement =>
    !record(placement) || !text(placement.prop) || ![placement.x,placement.y,placement.order,placement.angle].every(num))) ||
    !Array.isArray(project.tasks) || project.tasks.some(task => !record(task) || !text(task.id) || !text(task.prop) || !text(task.title) || !text(task.person) || !optionalNumber(task.minutes) || !optionalNumber(task.actual)) ||
    !Array.isArray(project.cuts) || project.cuts.some(cut => !record(cut) || !text(cut.id) || !text(cut.source) || !Array.isArray(cut.cuts) || !cut.cuts.every(num) || !num(cut.waste) || !['planned','confirmed'].includes(cut.status)) ||
    !Array.isArray(project.snapshots)) throw new Error('The layout, task, or cut data is invalid.');
  return project;
}

export function decodeWorkspace(contents: string): Workspace {
  const parsed: unknown = JSON.parse(contents);
  if (!record(parsed) || parsed.version !== 1 || !Array.isArray(parsed.projects) || !parsed.projects.length) throw new Error('Expected a Raas Prop Builder workspace file (version 1).');
  const projects = parsed.projects.map(readProject);
  const current = projects.some(project => project.id === parsed.current) ? String(parsed.current) : projects[0].id;
  return { version:1,current,projects };
}
export const encodeWorkspace = (workspace: Workspace) => JSON.stringify(workspace,null,2);
export const encodeProject = (project: Project) => encodeWorkspace({ version:1,current:project.id,projects:[project] });

function readRows(contents: string): string[][] {
  const lines: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  const input = contents.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quoted && input[i+1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\n')) {
      row.push(field); field = '';
      if (c === '\n') { if (row.some(Boolean)) lines.push(row); row = []; }
    } else field += c;
  }
  if (quoted) throw new Error('An inventory CSV field has an unclosed quote.');
  if (row.length || field) lines.push([...row,field]);
  return lines;
}
export function fromCsv(contents: string): Material[] {
  const [header,...rows] = readRows(contents);
  if (!header) throw new Error('The CSV is empty.');
  const columns = header.map(item => item.toLowerCase().trim());
  if (columns.includes('pipe type') && columns.includes('quantity')) {
    const index = columns.findIndex(column => column.startsWith('length'));
    if (index < 0) throw new Error('A pipe counter CSV needs a Length column.');
    return rows.map(row => {
      const count = Number(row[columns.indexOf('quantity')]), inches = Number(row[index]);
      if (!integer(count) || !(inches > 0) || !Number.isFinite(inches)) throw new Error('Pipe counter quantities and lengths must be valid numbers.');
      return { ...newMaterial('pipe',`${inches}″ PVC`,uid()), total:count, length:mm(inches), evidence:'approximate', notes:`Pipe counter type ${row[columns.indexOf('pipe type')]}.` };
    });
  }
  const typeIndex = columns.indexOf('kind');
  if (typeIndex < 0 || !columns.includes('name')) throw new Error('Expected a Kind and Name header. You can also import the team pipe counter with Pipe Type, Quantity, and Length columns.');
  return rows.map(row => {
    const get = (column: string) => row[columns.indexOf(column)]?.trim() ?? '';
    const type = row[typeIndex]?.trim();
    if (!kind(type)) throw new Error(`Unknown material kind ${type}.`);
    const details = get('details') ? JSON.parse(get('details')) : {};
    const base = newMaterial(type,get('name'),uid());
    const number = (column: string) => get(column) === '' ? null : Number(get(column));
    const current: Material = { ...base,...details,id:base.id,kind:type,name:base.name,total:number('total') ?? 0,
      length:number('length_mm'),width:number('width_mm'),height:number('height_mm'),thickness:number('thickness_mm'),size:get('size') };
    readProject({ ...blankProject(),materials:[current] });
    return current;
  });
}
export function toCsv(materials: Material[]) {
  const quote = (value: unknown) => `"${String(value ?? '').replaceAll('"','""')}"`;
  return [
    'kind,name,total,length_mm,width_mm,height_mm,thickness_mm,size,details',
    ...materials.map(({ id,kind,name,total,length,width,height,thickness,size,...details }) =>
      [kind,name,total,length,width,height,thickness,size,JSON.stringify(details)].map(quote).join(',')),
  ].join('\n');
}
export function saveFile(name: string, data: BlobPart, content: string) {
  const url = URL.createObjectURL(new Blob([data],{type:content}));
  const link = Object.assign(document.createElement('a'),{ href:url,download:name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
export async function readImage(file: File) {
  if (!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)) throw new Error('Choose a PNG, JPEG, WebP, or GIF.');
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1,1200/Math.max(image.width,image.height));
  canvas.width = image.width*scale; canvas.height = image.height*scale;
  canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);
  image.close();
  return canvas.toDataURL('image/jpeg',0.83);
}
