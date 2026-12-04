import { rect } from './geometry';
import { generate } from './optimizer';
import { blankProject, blankProp, mm, type Kind, type Material, type Part, type Project, type Socket, type V3 } from './model';

export function newMaterial(kind: Kind, name: string, id: string): Material {
  return { id, kind, name, total: 0, unavailable: 0, held: 0, consumed: 0, evidence: 'unknown', notes: '',
    ...(kind === 'pipe' ? { size:'3/4', length:null, nominalLength:null, width:null } : {}),
    ...(kind === 'connector' ? { sockets:[], body:null, rotatable:null, unusedSockets:null, joint:'' } : {}),
    ...(kind === 'cardboard' ? { width:null, height:null, thickness:null, form:'', corrugation:'' } : {}),
    ...(kind === 'stick' ? { length:null, width:null, thickness:null } : {}),
  };
}

export const socketPresets: Record<string,V3[]> = {
  'Straight coupler': [[1,0,0],[-1,0,0]],
  '90° elbow': [[1,0,0],[0,1,0]],
  'Planar T': [[1,0,0],[-1,0,0],[0,0,1]],
  'Three-way corner': [[1,0,0],[0,1,0],[0,0,1]],
  'Planar cross': [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0]],
  'Out-of-plane four-way': [[1,0,0],[-1,0,0],[0,1,0],[0,0,1]],
  'Five-way': [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1]],
  'End cap': [[0,0,1]],
};

export function newSocket(direction: V3, index: number): Socket {
  return { id: `S${index+1}`, direction, mouth:null, insertion:null, sizes:[] };
}

export function demoProject(): Project {
  const project = blankProject('Spring showcase');
  project.demo = true;
  const stock = (kind: Kind, name: string, id: string, total: number, values: Partial<Material>): Material =>
    ({ ...newMaterial(kind,name,id), total, evidence:'measured', notes:'Demonstration measurements and quantities.', ...values });
  const pipe = (inches: number, total: number) => stock('pipe',`${inches}″ PVC`,`p-${inches}`,total,
    { size:'3/4', width:mm(1.05), length:mm(inches), nominalLength:mm(inches) });
  const fitting = (name: string, id: string, total: number) => stock('connector',name,id,total,{
    body:[mm(2),mm(2),mm(2)], rotatable:true, unusedSockets:true, joint:'Taped after fitting',
    sockets:socketPresets[name].map((axis,i) => ({ ...newSocket(axis,i), mouth:mm(1), insertion:mm(0.65), sizes:['3/4'] })),
  });
  project.materials = [
    pipe(54,8), pipe(46,8), pipe(34,12), pipe(20,12), pipe(16,18), pipe(12,20),
    fitting('Three-way corner','c-corner',18),fitting('Planar T','c-tee',10),fitting('Out-of-plane four-way','c-four',4),
    stock('stick','18″ wood stick','w18',10,{length:mm(18),width:mm(1.25),thickness:mm(0.125)}),
    stock('cardboard','36 × 60″ panels','b3660',12,{width:mm(36),height:mm(60),thickness:mm(0.3),form:'Flat panel',corrugation:'Vertical'}),
    stock('tape','Pre-cut tape strips','t1',40,{}),
  ];
  project.rules = { ...project.rules, boxWidth:mm(132),boxLength:mm(84),depthPipe:mm(18),propDepth:mm(48),maxHeight:mm(84),
    minOverlap:mm(6),maxExtension:mm(12),crew:4,setupMinutes:8,rotation:true,assembledBoxRequired:true,canCut:true,kerf:mm(0.125),offcut:mm(8) };
  const arch = blankProp('Lotus backdrop');
  arch.width = mm(72); arch.height = mm(60); arch.depth = mm(32); arch.clearance = mm(4); arch.seams = [mm(36)];
  arch.notes = 'Demonstration scenic panels. Blue PVC sits behind the cardboard, with a taped wood extension option.';
  const side = blankProp('Courtyard wing');
  side.width = mm(36); side.height = mm(48); side.depth = mm(32); side.clearance = mm(4);
  project.props = [arch,side];
  for (const prop of project.props) {
    const results = generate(project,prop);
    const choice = results.options.find(option => option.design.name === 'Open rear frame + paint sticks') ??
      results.options.find(option => option.design.name === 'Rectangular rear frame') ?? results.options[0];
    if (choice) {
      const parts = choice.design.parts.map<Part>(part => part.kind === 'cardboard' && prop === arch ? {
        ...part, outline: part.at[0] === 0
          ? [[0,0],[mm(36),0],[mm(36),mm(60)],[mm(21),mm(60)],[mm(14),mm(54)],[mm(7),mm(51)],[0,mm(51)]]
          : [[0,0],[mm(36),0],[mm(36),mm(51)],[mm(29),mm(51)],[mm(22),mm(54)],[mm(15),mm(60)],[0,mm(60)]],
      } : part);
      const activeDesign = { ...choice.design, parts, name: 'Working design' };
      prop.designs = [activeDesign]; prop.active = activeDesign.id; prop.reserve = true;
    }
  }
  if (!arch.designs[0].parts.length) {
    arch.designs[0].parts = [{ id:'B01',kind:'cardboard',material:'b3660',at:[0,0,0],rotation:[0,0,0],outline:rect(mm(36),mm(60)),thickness:mm(0.3) }];
  }
  project.placements.assembled = [{prop:arch.id,x:mm(5),y:mm(12),angle:0,order:1},{prop:side.id,x:mm(82),y:mm(12),angle:0,order:2}];
  project.tasks = [
    { id:'demo-task-1',prop:arch.id,title:'Lay out base and sort labeled pipes',person:'Alex',minutes:1.5,actual:null },
    { id:'demo-task-2',prop:arch.id,title:'Stand the frame and tape the cardboard',person:'Sam',minutes:3,actual:null },
  ];
  return project;
}
