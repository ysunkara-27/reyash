import { useEffect, useMemo, useRef, useState } from 'react';
import { inspectLayout, pack } from './layout';
import { active, kinds, measure, mm, uid, type Context, type Design, type Placement, type Project, type Prop, type Rules, type Task } from './model';
import { defaultWeights, defaultDemoLabel, modes, type Candidate, type Mode, type Weights } from './optimizer';
import { shortages } from './inventory';
import { screen } from './screen';
import type { Request, Result } from './solver.worker';
import { Viewer, palette } from './Viewer';
import { Card, Dim, Empty, Icon, NumberField, Toggle, Tri } from './ui';

type Props = {project:Project;onChange:(project:Project)=>void;flash:(message:string)=>void};
export function CompetitionSettings({project,onChange,flash}:Props) {
  const patch=<K extends keyof Rules>(key:K,value:Rules[K])=>onChange({...project,rules:{...project.rules,[key]:value}});
  const fields: ['boxWidth'|'boxLength'|'boxHeight'|'maxHeight'|'depthPipe'|'propDepth'|'minOverlap'|'maxExtension',string][] = [
    ['boxWidth','Prop box width (X)'],['boxLength','Prop box length (Y)'],['boxHeight','Prop box clear height'],
    ['maxHeight','Maximum prop height'],['depthPipe','Individual front-to-back pipe limit'],['propDepth','Maximum assembled prop depth'],
    ['minOverlap','Minimum paint stick overlap'],['maxExtension','Maximum paint stick extension'],
  ];
  return <Card className="settings-card">
    <div className="section-top"><div><h3>Competition settings</h3><p>Leave unconfirmed dimensions blank. A depth-pipe rule applies to each pipe.</p></div>
      <button className="button" onClick={()=>{ onChange({...project,rules:{...project.rules,boxWidth:mm(54),boxLength:mm(84),boxHeight:mm(120)}});flash('Naach box dimensions applied. Review any other competition rules separately.'); }}>Use Naach box preset</button></div>
    <div className="grid four">{fields.map(([key,label])=><Dim key={key} label={label} value={project.rules[key]} onChange={value=>patch(key,value)}/>)}</div>
    <div className="grid four"><NumberField label="Setup crew" min={1} value={project.rules.crew} onChange={value=>patch('crew',value)}/>
      <NumberField label="Setup window (minutes)" min={1} value={project.rules.setupMinutes} onChange={value=>patch('setupMinutes',value)}/>
      <Tri label="Must all props fit fully assembled?" value={project.rules.assembledBoxRequired} onChange={value=>patch('assembledBoxRequired',value)}/>
      <Tri label="Straight couplers permitted" value={project.rules.canCouple} onChange={value=>patch('canCouple',value)}/></div>
    <div className="row wrap settings-toggles">
      <Toggle label="Allow rotation in layout" checked={project.rules.rotation} onChange={value=>patch('rotation',value)}/>
      <Toggle label="Allow reuse across non-overlapping windows" checked={project.rules.reuse} onChange={value=>patch('reuse',value)}/>
      <Toggle label="Allow cutting PVC" checked={project.rules.canCut} onChange={value=>patch('canCut',value)}/>
    </div>
    <label className="field"><span>Competition and workshop notes</span><textarea value={project.rules.notes} onChange={event=>patch('notes',event.target.value)} placeholder="Staging, floor attachments, ballast, tape, physical measurements, and setup rules"/></label>
  </Card>;
}

export function Lab({project,prop,onChange,flash,onBuild,start}:Props & {prop:Prop;onBuild:()=>void;start:boolean}) {
  const [mode,setMode]=useState<Mode>('Balanced design');
  const [weights,setWeights]=useState(defaultWeights);
  const [response,setResponse]=useState<Result|null>(null);
  const [busy,setBusy]=useState(false);
  const [compare,setCompare]=useState<string[]>([]);
  const worker=useRef<Worker|null>(null);
  const armed=useRef(false);
  function run(action: 'local'|'global') {
    worker.current?.terminate();
    setBusy(true);setResponse(null);setCompare([]);
    const request:Request=action==='local'?{action,args:[project,prop,mode,weights]}:{action,args:[project,mode,weights]};
    const task=new Worker(new URL('./solver.worker.ts',import.meta.url),{type:'module'});
    worker.current=task;
    task.onmessage=({data}:MessageEvent<Result>)=>{setResponse(data);setBusy(false);task.terminate();worker.current=null;};
    task.onerror=()=>{setBusy(false);setResponse({action:'error',message:'The solver worker could not start.'});task.terminate();worker.current=null;};
    task.postMessage(request);
  }
  useEffect(()=>{
    if(start&&!armed.current){armed.current=true;run('local');}
    return ()=>worker.current?.terminate();
  },[]);
  const results=response?.action==='local'?response.value:null;
  const global=response?.action==='global'?response.value:null;
  function saveCandidate(design:Design,apply:boolean) {
    if(prop.locked)return;
    const exists=prop.designs.some(item=>item.id===design.id);
    const next={...prop,designs:exists?prop.designs:[...prop.designs,design],active:apply?design.id:prop.active,reserve:apply||prop.reserve};
    const update={...project,props:project.props.map(item=>item.id===prop.id?next:item)};
    if(apply&&shortages(update).length){flash('The design exceeds currently available stock. Save it as an alternative.');return;}
    onChange(update);flash(apply?'Design applied and materials assigned.':'Alternative saved. Its materials are not assigned.');
    if(apply)onBuild();
  }
  function applySet() {
    if(!global?.designs)return;
    const updated={...project,props:project.props.map(item=>{
      const design=global.designs!.get(item.id);
      if(item.locked||!design)return item;
      return {...item,designs:item.designs.some(entry=>entry.id===design.id)?item.designs:[...item.designs,design],active:design.id,reserve:true};
    })};
    if(shortages(updated).length){flash('The set no longer matches available stock.');return;}
    onChange(updated);flash('Set applied. Locked designs were preserved.');
  }
  const comparisons=[...(results?.options.map(item=>item.design)??[]),...prop.designs].filter((item,index,list)=>list.findIndex(other=>other.id===item.id)===index);
  const checked=comparisons.filter(item=>compare.includes(item.id));
  return <div className="page-body lab-page">
    <div className="section-top"><div><h2>Optimization lab</h2><p>Search measured stock and compatible fittings for the selected prop or the whole set.</p></div>
      <div className="row wrap">{busy?<button className="button" onClick={()=>{worker.current?.terminate();worker.current=null;setBusy(false);}}>Cancel search</button>:<>
        <button className="button" onClick={()=>run('global')}><Icon name="dashboard" size={16}/> Optimize whole set</button>
        <button className="button primary" onClick={()=>run('local')} disabled={prop.locked}><Icon name="spark" size={17}/> Find frame options</button></>}</div></div>
    <Card className="lab-settings"><label className="field"><span>Optimization objective</span><select value={mode} onChange={event=>setMode(event.target.value as Mode)} disabled={busy}>{modes.map(item=><option key={item}>{item}</option>)}</select></label>
      {mode==='Custom'&&<div className="grid three">{(Object.keys(weights) as (keyof Weights)[]).map(key=><label className="range-field" key={key}><span>{key} <b>{weights[key]}</b></span><input type="range" min="0" max="20" value={weights[key]} onChange={e=>setWeights({...weights,[key]:Number(e.target.value)})}/></label>)}</div>}
      <p className="muted">The solver compares discrete stock lengths, socket geometry, and modeled support coverage. The search checks a bounded set of layouts and returns the best options it finds.</p>
    </Card>
    {busy&&<Card><Empty title="Searching stock combinations" detail="The editor stays responsive while the solver checks geometry and inventory."/></Card>}
    {response?.action==='error'&&<p className="notice error">{response.message}</p>}
    {results&&<>
      <div className="row between lab-caption"><h3>{results.options.length? `${results.options.length} frame options`:'No matching frame found'}</h3><small>{results.tested} candidates checked · {Math.round(results.elapsed)} ms{results.bounded?' · limit reached':''}</small></div>
      {!results.options.length&&<Card className="settings-card"><ul>{results.blockers.map(message=><li key={message}>{message}</li>)}</ul></Card>}
      <div className="alternatives">{results.options.map((item,index)=><CandidateCard key={item.design.id} item={item} rank={index+1}
        compare={compare.includes(item.design.id)} onCompare={()=>setCompare(compare.includes(item.design.id)?compare.filter(id=>id!==item.design.id):[...compare.slice(-1),item.design.id])}
        save={()=>saveCandidate(item.design,false)} apply={()=>saveCandidate(item.design,true)}/>)}</div>
    </>}
    {global&&<Card className="settings-card"><h3>Whole-set search</h3><p>{global.detail}</p><small>{global.explored} states checked · {Math.round(global.elapsed)} ms{global.bounded?' · limit reached':''}</small>
      <p>{global.independentShortages.length?`Independent picks would need ${global.independentShortages.join(', ')}.`:'Independent top picks fit the recorded stock quantities.'}</p>
      {global.designs&&<>
        {project.props.map(item=><div className="row between item-row" key={item.id}><b>{item.name}</b><span>{item.locked?'Locked design':global.designs?.get(item.id)?.name}</span></div>)}
        <div className="row end"><button className="button primary" onClick={applySet}>Apply whole set</button></div>
      </>}
    </Card>}
    <Card className="settings-card">
      <div className="section-top"><div><h3>Compare versions</h3><p>Select up to two versions or generated options.</p></div></div>
      <div className="row wrap">{comparisons.map(item=><button key={item.id} className={`button small ${compare.includes(item.id)?'selected':''}`} onClick={()=>setCompare(compare.includes(item.id)?compare.filter(id=>id!==item.id):[...compare.slice(-1),item.id])}>{item.name}</button>)}</div>
      {!!checked.length&&<div className="comparison-grid">{checked.map(item=>{
        const report=screen(project,prop,item);
        const lengths=item.parts.filter(part=>part.kind==='pipe').reduce((sum,part)=>sum+(project.materials.find(stock=>stock.id===part.material)?.length??0),0);
        return <article key={item.id}><h4>{item.name}</h4><Viewer design={item} materials={project.materials} labels={false}/>
          <p>{report.dimensions?.map(measure).join(' × ')??'No geometry'} · {measure(lengths)} PVC · {item.parts.length} parts</p>
          <small>{report.findings.filter(finding=>finding.state==='fail').length} failed checks · {report.findings.filter(finding=>finding.state==='unknown').length} unverified checks</small></article>;
      })}</div>}
    </Card>
  </div>;
}

function CandidateCard({item,rank,compare,onCompare,save,apply}:{item:Candidate;rank:number;compare:boolean;onCompare:()=>void;save:()=>void;apply:()=>void}) {
  return <Card className="candidate">
    <div className="row between"><h3>{item.design.name}</h3>{rank===1&&<span className="badge good">Best found</span>}</div>
    <div className="grid three candidate-metrics"><div><small>PVC length</small><b>{measure(item.pvc)}</b></div><div><small>Pipes / fittings</small><b>{item.pipes} / {item.fittings}</b></div><div><small>Paint sticks</small><b>{item.sticks}</b></div></div>
    <p>{measure(item.height)} modeled support height · {item.steps} parts to handle · {(item.footprint/mm(12)**2).toFixed(1)} ft² bounding footprint</p>
    <p className="muted">{item.findings.filter(finding=>finding.state==='unknown'||finding.state==='warn').length} items to review · score {item.score.toFixed(1)}</p>
    <div className="row wrap"><button className="button primary small" onClick={apply}>Use design</button><button className="button small" onClick={save}>Save alternative</button><button className={`button small ${compare?'selected':''}`} onClick={onCompare}>Compare</button></div>
  </Card>;
}

const scenarios:Record<Context,string>={assembled:'Assembled staging',transport:'Disassembled transport',setup:'Competition setup',removal:'Sequential removal',stage:'Onstage arrangement'};
const stagingColors=['#2dacc9','#cb9356','#7667d5','#58a77f','#c6698a','#346ba2','#99843d'];
export function BoxPlanner({project,onChange,flash}:Props) {
  const [scenario,setScenario]=useState<Context>('assembled');
  const [selected,setSelected]=useState('');
  const [drag,setDrag]=useState<{prop:string;origin:[number,number];point:[number,number]}|null>(null);
  const [preview,setPreview]=useState<Placement|null>(null);
  const svg=useRef<SVGSVGElement>(null);
  const width=project.rules.boxWidth??0,height=project.rules.boxLength??0;
  const placements=project.placements[scenario]??[];
  const current=placements.find(item=>item.prop===selected);
  const layout=useMemo(()=>inspectLayout(project,scenario,placements.map(item=>preview?.prop===item.prop?preview:item)),[project,scenario,placements,preview]);
  const commit=(next:Placement[])=>onChange({...project,placements:{...project.placements,[scenario]:next}});
  function update(values:Partial<Placement>){if(current)commit(placements.map(item=>item.prop===current.prop?{...item,...values}:item));}
  function point(event:React.PointerEvent):[number,number]{
    const root=svg.current;
    if(!root)return [0,0];
    const inverse=root.getScreenCTM()?.inverse();
    if(!inverse)return [0,0];
    const location=new DOMPoint(event.clientX,event.clientY).matrixTransform(inverse);
    return [location.x,location.y];
  }
  return <div className="page-body">
    <div className="section-top"><div><h2>Prop box planner</h2><p>Lay out actual XY component footprints and check clearances at scale.</p></div>
      <button className="button primary" onClick={()=>{const result=pack(project,scenario);if(!result.placements){flash(result.reason);return;}commit(result.placements);flash(`Placed ${result.placements.length} props after ${result.explored} states.`);}}><Icon name="spark" size={17}/> Auto-arrange</button></div>
    <div className="tabs light-tabs">{(Object.entries(scenarios) as [Context,string][]).map(([key,label])=><button key={key} className={scenario===key?'active':''} onClick={()=>{setScenario(key);setPreview(null);setDrag(null);}}>{label}</button>)}</div>
    <div className="layout-grid">
      <Card className="layout-card">
        {width>0&&height>0?<><div className="row between"><b>{measure(width)} × {measure(height)}</b><span className="badge neutral">~{layout.percent.toFixed(1)}% occupied</span></div>
          <svg ref={svg} role="img" aria-label="Scaled XY prop box layout" viewBox={`0 0 ${width} ${height}`}
            onPointerMove={event=>{if(!drag)return;const [x,y]=point(event);const item=placements.find(entry=>entry.prop===drag.prop);if(item)setPreview({...item,x:Math.round(drag.origin[0]+x-drag.point[0]),y:Math.round(drag.origin[1]+y-drag.point[1])});}}
            onPointerUp={()=>{if(preview)commit(placements.map(item=>item.prop===preview.prop?preview:item));setDrag(null);setPreview(null);}}
            onPointerCancel={()=>{setDrag(null);setPreview(null);}}>
            <defs><pattern id="staging-grid" width={mm(6)} height={mm(6)} patternUnits="userSpaceOnUse"><path d={`M0 0h${mm(6)}M0 0v${mm(6)}`} stroke="#31435a" strokeWidth="2.5"/></pattern></defs>
            <rect width={width} height={height} fill="#142033"/><rect width={width} height={height} fill="url(#staging-grid)" stroke="#60768f" strokeWidth="10"/>
            {layout.shapes.map(({placement,prop,polys})=>{
              const color=stagingColors[project.props.indexOf(prop)%stagingColors.length];
              return <g key={prop.id} style={{cursor:'grab'}} onPointerDown={event=>{setSelected(prop.id);setDrag({prop:prop.id,origin:[placement.x,placement.y],point:point(event)});svg.current?.setPointerCapture(event.pointerId);}}>
                {polys.map((poly,i)=><polygon key={i} points={poly.map(p=>p.join(',')).join(' ')} fill={color} fillOpacity={prop.id===selected?0.8:0.55} stroke={color} strokeWidth={Math.min(width,height)*0.002}/>)}
                {!!polys.length&&<text x={placement.x+mm(1)} y={Math.max(mm(2),placement.y-mm(0.6))} fontSize={Math.max(width,height)/47} fill={color}>{prop.name}</text>}
              </g>;
            })}
          </svg><small className="muted">Front edge at top · Drag any modeled footprint to place it · Occupancy is estimated from the union of projected parts</small></>:
          <Empty title="Set the prop box dimensions" detail="Enter the width and length below, or apply the Naach preset."/>}
      </Card>
      <Card className="settings-card layout-inspector">
        <h3>Placements</h3>
        {project.props.map((prop,i)=><div className="row between item-row" key={prop.id}><button className={`quiet ${selected===prop.id?'selected-prop':''}`} onClick={()=>setSelected(prop.id)}>
          <span className="swatch" style={{background:stagingColors[i%stagingColors.length]}}/> {prop.name}</button>
          {!placements.some(item=>item.prop===prop.id)&&<button className="button small" onClick={()=>{commit([...placements,{prop:prop.id,x:prop.clearance,y:prop.clearance,angle:0,order:i+1}]);setSelected(prop.id);}}>Place</button>}
        </div>)}
        {current&&<div className="grid two">
          <Dim label="Position X" value={current.x} signed onChange={x=>update({x:x??0})}/><Dim label="Position Y" value={current.y} signed onChange={y=>update({y:y??0})}/>
          <NumberField label="Rotation (°)" min={0} max={360} value={current.angle} disabled={!project.rules.rotation} onChange={angle=>update({angle:angle??0})}/>
          <NumberField label="Removal order" min={1} value={current.order} onChange={order=>update({order:order??1})}/>
        </div>}
        <h3>Layout checks</h3>
        {width&&height?(layout.problems.length?layout.problems.map(issue=><p className="layout-warning" key={issue}><Icon name="warning" size={16}/>{issue}</p>):<p className="notice good">No modeled boundary or clearance conflicts.</p>):<p className="muted">Set the box dimensions to run the checks.</p>}
        {scenario==='transport'&&<p className="muted">Disassembled components are shown laid out side by side. Tube bundles, stacking, and case-specific storage need physical confirmation.</p>}
        {scenario==='stage'&&<p className="muted">The diagram uses the dimensions below. Replace them with the stage dimensions when planning a different space.</p>}
      </Card>
    </div>
    <CompetitionSettings project={project} onChange={onChange} flash={flash}/>
  </div>;
}

export function Assembly({project,prop,onChange,flash}:Props & {prop:Prop}) {
  const [checked,setChecked]=useState<string[]>([]);
  const [labelsOnly,setLabelsOnly]=useState(false);
  const design=active(prop);
  const catalog=new Map(project.materials.map(item=>[item.id,item]));
  const tasks=project.tasks.filter(task=>task.prop===prop.id);
  const parts=design.parts;
  const steps=[
    ['Lay out the floor base',parts.filter(part=>part.at[2]<mm(3)&&(part.kind==='pipe'||part.kind==='connector')&&(!part.end||part.end[2]<mm(3)))],
    ['Dry-fit supports and crossmembers',parts.filter(part=>(part.kind==='pipe'||part.kind==='connector')&&(part.at[2]>=mm(3)||(part.end&&part.end[2]>=mm(3))))],
    ['Place and align cardboard panels',parts.filter(part=>part.kind==='cardboard')],
    ['Tape the attachment points and extensions',parts.filter(part=>part.kind==='stick'||part.kind==='tape'||part.kind==='supplement')],
  ] as const;
  function update(id:string,values:Partial<Task>){onChange({...project,tasks:project.tasks.map(task=>task.id===id?{...task,...values}:task)});}
  const personTotals=new Map<string,number>();
  for(const task of tasks)personTotals.set(task.person||'Unassigned',(personTotals.get(task.person||'Unassigned')??0)+(task.actual??task.minutes??0));
  const estimate=personTotals.size?Math.max(...personTotals.values()):0;
  return <div className={`page-body assembly-page ${labelsOnly?'labels-print':''}`}>
    <div className="section-top"><div><h2>Assembly mode</h2><p>{prop.name} · {design.name}</p></div>
      <div className="row wrap"><button className="button" onClick={()=>{setLabelsOnly(true);setTimeout(()=>window.print(),100);}}>Print labels</button><button className="button primary" onClick={()=>{setLabelsOnly(false);setTimeout(()=>window.print(),100);}}><Icon name="export" size={17}/> Print / Save PDF</button></div></div>
    <p className="notice amber">Physically test and inspect the assembled prop before competition. For lightweight scenic props only. Follow venue rules for ballast, tape, and moving props.</p>
    <div className="assembly-grid">
      <Card className="assembly-visual"><Viewer design={design} view="Exploded" materials={project.materials} labels/></Card>
      <Card className="settings-card"><h3>Assembly steps</h3>
        {steps.filter(([,items])=>items.length).map(([name,items],i)=><div className="assembly-step" key={name}><span>{i+1}</span><div><b>{name}</b><p>{items.map(item=>item.id).join(' · ')}</p></div></div>)}
        {!!parts.length&&<div className="assembly-step"><span>✓</span><div><b>Inspect and run a physical setup test</b><p>Check every seat, the floor base, cardboard seams, and taped overlaps. Remove cardboard and loose additions before taking down supports. Keep removable pieces labeled for transport.</p></div></div>}
        {!parts.length&&<Empty title="No assembly components" detail="Add stock components in Prop Builder to create a checklist."/>}
      </Card>
    </div>
    <Card className="settings-card label-sheet">
      <h3>Parts checklist and labels</h3><p className="muted">BD = base depth · BW = base width · L1D / L1W / L1S = level depth / width / side.</p>
      <div className="label-grid">{parts.map(part=>{
        const item=catalog.get(part.material);
        const signature=`${design.id}/${part.id}`;
        const code=defaultDemoLabel('L1S',part);
        return <label className="part-label" key={part.id} style={{'--material':palette[part.kind]} as React.CSSProperties}>
          <input type="checkbox" checked={checked.includes(signature)} onChange={event=>setChecked(event.target.checked?[...checked,signature]:checked.filter(id=>id!==signature))}/>
          <strong>{part.id}{code&&<small> {code}</small>}</strong><span>{item?.name??kinds[part.kind]}</span>
          {part.kind==='pipe'&&<small>{measure(item?.length)} · {part.ports?.map(port=>port?`${port.joint}/${port.socket}`:'Free end').join(' · ')}</small>}
          {part.kind==='connector'&&<small>Rotate X/Y/Z {part.rotation.join('° / ')}° · {item?.joint||'attachment unverified'}</small>}
          {part.attachment&&<small>{part.attachment}</small>}
        </label>;
      })}</div>
    </Card>
    <Card className="settings-card task-card">
      <div className="section-top"><div><h3>Setup assignments</h3><p>{estimate?`${estimate.toFixed(1)} min longest assigned workload`:'Add tasks and record observed setup times.'}{estimate&&project.rules.setupMinutes?` · ${project.rules.setupMinutes} min setup window`:''}</p></div>
        <button className="button" onClick={()=>onChange({...project,tasks:[...project.tasks,{id:uid(),prop:prop.id,title:'New setup task',person:'',minutes:null,actual:null}]})}><Icon name="add" size={16}/> Add task</button></div>
      {tasks.map(task=><div className="task-row" key={task.id}><label className="field"><span>Task</span><input value={task.title} onChange={e=>update(task.id,{title:e.target.value})}/></label>
        <label className="field"><span>Assigned to</span><input value={task.person} onChange={e=>update(task.id,{person:e.target.value})}/></label>
        <NumberField label="Estimated minutes" value={task.minutes} min={0} step={0.1} onChange={minutes=>update(task.id,{minutes})}/>
        <NumberField label="Actual minutes" value={task.actual} min={0} step={0.1} onChange={actual=>update(task.id,{actual})}/>
        <button className="icon-button" aria-label="Remove task" title="Remove task" onClick={()=>{onChange({...project,tasks:project.tasks.filter(item=>item.id!==task.id)});flash('Setup task removed.');}}><Icon name="close" size={16}/></button></div>)}
    </Card>
  </div>;
}
