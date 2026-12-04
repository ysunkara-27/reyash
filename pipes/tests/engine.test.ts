import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoProject, newMaterial, newSocket, socketPresets } from '../src/demo';
import { designBounds, pipeBetween, rect, socketGeometry } from '../src/geometry';
import { capacity, cutStock, reservations, shortages } from '../src/inventory';
import { collision, fits, inspectLayout, pack, positioned } from '../src/layout';
import { active, blankProject, blankProp, inch, makePart, mm, parseMeasurement, type Design, type Material, type Part, type V3 } from '../src/model';
import { fitSockets, generate, optimizeSet, defaultWeights } from '../src/optimizer';
import { pinPipe, screen } from '../src/screen';
import { decodeWorkspace, encodeProject, fromCsv, toCsv } from '../src/storage';

function pipe(id='p',inches=36,total=2): Material {
  return { ...newMaterial('pipe',id,id),length:mm(inches),width:mm(1.05),total,evidence:'measured' };
}
function fitting(name:string): Material {
  return { ...newMaterial('connector',name,name), total:12, evidence:'measured', body:[mm(2),mm(2),mm(2)],rotatable:true,unusedSockets:true,
    sockets:socketPresets[name].map((axis,index)=>({ ...newSocket(axis,index),mouth:mm(1),insertion:mm(0.65),sizes:['3/4'] })),
  };
}
test('measurements accept inches, feet, mixed notation, metric and fractions',()=>{
  for(const [value,inches] of [['18 inches',18],['1.5 ft',18],['1\'6"',18],['6\'4"',76],['6 feet 4 inches',76],['1 3/4"',1.75],['-2 in',-2]] as const) assert.ok(Math.abs(inch(parseMeasurement(value)!)-inches)<1e-9,value);
  assert.equal(parseMeasurement('2.54 cm'),25.4);
  assert.equal(parseMeasurement(''),null);
  assert.throws(()=>parseMeasurement('1/0'));
});
test('T geometry and out-of-plane four-way remain distinct after rotation',()=>{
  const desired:V3[]=[[0,1,0],[0,-1,0],[0,0,1]];
  const tee=fitSockets(fitting('Planar T'),desired,'3/4');
  assert.ok(tee);
  for(const [index,socket] of tee.sockets.entries()){
    const material: Material = tee.item;
    const part: Part = {...makePart(material,[],[0,0,0]),rotation:tee.rotation};
    assert.deepEqual(socketGeometry(part,socket).direction.map(n=>Math.round(n)||0),desired[index]);
  }
  assert.equal(fitSockets(fitting('Planar T'),desired,'1'),null);
  const wanted:V3[]=[[1,0,0],[-1,0,0],[0,1,0],[0,0,1]];
  assert.ok(fitSockets(fitting('Out-of-plane four-way'),wanted,'3/4'));
  assert.equal(fitSockets(fitting('Planar cross'),wanted,'3/4'),null);
});
test('connector centers, physical pipe, and exposed length are independently derived',()=>{
  const item=fitting('Straight coupler'), a=makePart(item,[],[0,0,0]), b=makePart(item,[a],[mm(36.7),0,0]);
  const result=pipeBetween(a,item.sockets![0],b,item.sockets![1])!;
  assert.ok(Math.abs(inch(result.physical)-36)<1e-8);
  assert.ok(Math.abs(inch(result.exposed)-34.7)<1e-8);
  assert.ok(Math.abs(inch(result.centers)-36.7)<1e-8);
  assert.equal(pipeBetween(a,item.sockets![1],b,item.sockets![0]),null);
  const stock=pipe(),pipePart={...makePart(stock,[a,b],result.at),end:result.end};
  const design:Design={id:'d',name:'d',created:'',parts:[a,b,pipePart]};
  assert.ok(Math.abs(inch(designBounds(design,[stock,item])!.span[0])-38.7)<1e-8);
});
test('socket snap uses physical length and detects incompatible or duplicated socket assignments',()=>{
  const project=blankProject(), prop=project.props[0], stock=pipe(),item=fitting('Planar T'),joint=makePart(item,[],[0,0,mm(2)]);
  const a=makePart(stock,[joint]), b=makePart(stock,[joint,a]);
  a.ports=b.ports=[{joint:joint.id,socket:'S3'},null];
  const design={...active(prop),parts:[joint,a,b]};
  const snapped=pinPipe(a,design,[stock,item],0);
  assert.ok(snapped);
  assert.equal(pinPipe(a,design,[{...stock,size:'1'},item],0),null);
  project.materials=[stock,item];
  assert.ok(screen(project,prop,{...design,parts:[joint,snapped,b]}).findings.some(item=>item.title==='Socket occupied twice'));
});
test('reservations count active versions and respect simultaneous windows',()=>{
  const project=blankProject(), other=blankProp('second'), a=project.props[0], stock=pipe('one',36,1);
  project.materials=[stock];project.props.push(other);
  for(const [i,prop] of project.props.entries()){
    prop.reserve=true;prop.start=i*10;prop.finish=i*10+10;
    active(prop).parts=[makePart(stock,[])];
    prop.designs.push({...active(prop),id:'alternative'});
  }
  assert.equal(capacity(stock),1);
  assert.equal(reservations(project).get('one'),2);
  assert.equal(shortages(project)[0].needed,1);
  project.rules.reuse=true;
  assert.equal(reservations(project).get('one'),1);
  assert.equal(shortages(project).length,0);
  other.start=5;
  assert.equal(shortages(project)[0].needed,1);
  a.reserve=false;
  assert.equal(shortages(project).length,0);
});
test('cutting accounts for saw kerf and reusable offcuts',()=>{
  const a=pipe('a',40,1),b=pipe('b',36,1);
  const result=cutStock([mm(18),mm(18)],[a,b],{kerf:mm(0.125),offcut:mm(3)});
  assert.equal(result.bins?.[0].stock,'a');
  assert.ok(Math.abs(inch(result.bins![0].remainder)-3.75)<1e-8);
  assert.ok(Math.abs(inch(result.bins![0].waste)-0.25)<1e-8);
  assert.equal(cutStock([mm(18),mm(18)],[b],{kerf:mm(0.125),offcut:mm(3)}).bins,null);
  assert.equal(cutStock([mm(36)],[b],{kerf:mm(0.125),offcut:mm(3)}).bins?.[0].waste,0);
});
test('depth pipes, unavailable lengths, paint stick extension, and unknown center are checked separately',()=>{
  const project=blankProject(),prop=project.props[0],p=pipe('stock',20), w={...newMaterial('stick','wood','wood'),length:mm(18),total:1};
  project.materials=[p,w];project.rules.depthPipe=mm(18);project.rules.minOverlap=mm(4);project.rules.maxExtension=mm(9);
  const pipePart={...makePart(p,[],[0,0,mm(1)]),end:[0,mm(21),mm(1)] as V3};
  const wood={...makePart(w,[pipePart]),overlap:mm(4)};
  prop.verifiedMass={kg:1,center:[null,null,null]};
  const result=screen(project,prop,{...active(prop),parts:[pipePart,wood]});
  for(const title of ['Depth pipe too long','Unavailable physical length','Paint stick extension exceeds limit','Center of mass unknown'])assert.ok(result.findings.some(item=>item.title===title),title);
  assert.equal(result.moments,null);
});
test('irregular footprints rotate, touch without overlap, and reject boundary violations',()=>{
  const shape=[[[0,0],[50,0],[0,30]]] as [number,number][][];
  const rotated=positioned(shape,{x:10,y:20,angle:90});
  assert.ok(fits(rotated,40,70,0));
  assert.equal(fits(rotated,39,70,0),false);
  assert.equal(collision([rect(50,50)],positioned([rect(20,20)],{x:50,y:0,angle:0})),false);
  assert.equal(collision([rect(50,50)],positioned([rect(20,20)],{x:45,y:0,angle:0})),true);
  assert.equal(collision([rect(50,50)],positioned([rect(20,20)],{x:52,y:0,angle:0}),3),true);
});
test('layout height is scoped to assembled staging',()=>{
  const project=demoProject();
  project.rules.boxHeight=mm(50);
  assert.match(pack(project,'assembled').reason,/taller/);
  assert.ok(inspectLayout(project,'assembled',project.placements.assembled!).problems.some(issue=>issue.includes('taller')));
  assert.doesNotMatch(pack(project,'transport').reason,/taller/);
});
test('optimizer produces real alternatives, honors locked designs, and explains impossible constraints',()=>{
  const project=demoProject(),prop=project.props[0];
  const options=generate(project,prop);
  assert.ok(options.options.length>=2);
  assert.ok(options.options.every(candidate=>candidate.findings.every(finding=>finding.state!=='fail')));
  assert.ok(options.options.some(candidate=>candidate.sticks>0));
  prop.locked=true;
  assert.equal(generate(project,prop).options.length,0);
  const result=optimizeSet(project,'Balanced design',defaultWeights);
  assert.equal(result.designs?.get(prop.id)?.id,prop.active);
  assert.ok(result.designs?.get(project.props[1].id));
  assert.equal(shortages(project,result.designs??undefined).length,0);
  const impossible=generate(project,{...project.props[1],depth:mm(2)});
  assert.equal(impossible.options.length,0);
  assert.ok(impossible.blockers.some(blocker=>blocker.includes('Prop depth')));
});
test('workspace and inventory restore real version, counts and connection geometry',()=>{
  const project=demoProject();
  const restored=decodeWorkspace(encodeProject(project));
  assert.deepEqual(restored.projects[0],JSON.parse(JSON.stringify(project)));
  const fittings=project.materials.filter(item=>item.kind==='connector');
  const imported=fromCsv(toCsv(fittings));
  assert.deepEqual(imported.map(item=>item.sockets),fittings.map(item=>item.sockets));
  const quick=fromCsv('Pipe Type,Quantity,"Length """\n1,14,40');
  assert.equal(quick[0].total,14);
  assert.throws(()=>decodeWorkspace('{"version":2}'));
});
