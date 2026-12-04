import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Builder } from './Builder';
import { Inventory } from './InventoryPage';
import { Assembly, BoxPlanner, CompetitionSettings, Lab } from './Planning';
import { ledger, shortages } from './inventory';
import { active, blankProject, blankProp, measure, uid, type Project, type Prop, type Workspace } from './model';
import { screen } from './screen';
import { decodeWorkspace, encodeProject, encodeWorkspace, initialWorkspace, key, saveFile } from './storage';
import { Card, Empty, FilePicker, Icon } from './ui';
import './style.css';

const pages = [
  { key:'dashboard',label:'Dashboard',icon:'dashboard' },{ key:'inventory',label:'Inventory',icon:'inventory' },
  { key:'builder',label:'Prop Builder',icon:'builder' },{ key:'lab',label:'Optimization',icon:'lab' },
  { key:'staging',label:'Prop Box',icon:'staging' },{ key:'assembly',label:'Assembly',icon:'assembly' },
] as const;
type Page = typeof pages[number]['key'];
const readPage=():Page=>pages.find(page=>page.key===location.hash.slice(1))?.key??'builder';
function load(): {workspace:Workspace;error:string} {
  try{const saved=localStorage.getItem(key);if(saved)return {workspace:decodeWorkspace(saved),error:''};}
  catch{return {workspace:initialWorkspace(),error:'The saved workspace could not be opened. Export or import a project to keep a backup.'};}
  return {workspace:initialWorkspace(),error:''};
}

function Dashboard({project,workspace,onChange,onSwitch,onProp,onNew,flash}:{
  project:Project;workspace:Workspace;onChange:(project:Project)=>void;onSwitch:(id:string)=>void;onProp:(id:string)=>void;onNew:()=>void;flash:(message:string)=>void;
}) {
  const account=ledger(project);
  const checks=project.props.map(prop=>({prop,active:active(prop),report:screen(project,prop,active(prop))}));
  const missing=checks.reduce((sum,item)=>sum+item.report.findings.filter(finding=>finding.state==='fail').length,0);
  const unknown=checks.reduce((sum,item)=>sum+new Set(item.report.findings.filter(finding=>finding.state==='unknown').map(finding=>finding.title)).size,0);
  return <div className="page-body">
    <div className="section-top"><div><h2>Competition dashboard</h2><p>Review designs, committed stock, and open setup checks.</p></div><button className="button primary" onClick={onNew}><Icon name="add" size={17}/> New project</button></div>
    <div className="grid four stats">{[
      ['Props',project.props.length,'designs in this project'],['Stock assigned',account.reduce((sum,item)=>sum+item.assigned,0),'peak simultaneous pieces'],
      ['Open hard failures',missing,'modeled constraints'],['Unverified checks',unknown,'distinct items across props'],
    ].map(([label,count,note])=><Card key={label}><small>{label}</small><b>{count}</b><p>{note}</p></Card>)}</div>
    <div className="layout-grid">
      <Card className="settings-card"><h3>Props</h3>
        {checks.length?checks.map(item=><div className="row between item-row" key={item.prop.id}><div><button className="quiet" onClick={()=>onProp(item.prop.id)}>{item.prop.name}</button>
          <small>{item.report.dimensions?item.report.dimensions.map(measure).join(' × '):'No modeled dimensions'} · {item.active.parts.length} parts</small></div>
          <span className={`badge ${item.prop.reserve?'good':'neutral'}`}>{item.prop.locked?'Locked':item.prop.reserve?'Assigned':'Draft'}</span></div>):
          <Empty title="No props yet" detail="Use Add prop to start a design."/>}
      </Card>
      <Card className="settings-card"><h3>Saved projects</h3>
        {workspace.projects.map(item=><div className="row between item-row" key={item.id}><button className="quiet" onClick={()=>onSwitch(item.id)}>{item.name}</button><small>{item.demo?'Demonstration':`${item.props.length} props`}</small></div>)}
        <div className="row between item-row"><strong>Inventory snapshots</strong><button className="button small" onClick={()=>{onChange({...project,snapshots:[...project.snapshots,{date:new Date().toISOString(),items:structuredClone(project.materials)}]});flash('Inventory snapshot saved.');}}>Save snapshot</button></div>
        {project.snapshots.map((snapshot,index)=><div className="row between item-row" key={snapshot.date}><span>{new Date(snapshot.date).toLocaleString()}</span>
          <button className="quiet" onClick={()=>saveFile(`inventory-snapshot-${index+1}.json`,encodeProject({...blankProject('Inventory snapshot'),materials:snapshot.items}),'application/json')}>Export</button></div>)}
      </Card>
    </div>
    <CompetitionSettings project={project} onChange={onChange} flash={flash}/>
  </div>;
}

function App() {
  const [initial]=useState(load);
  const [workspace,setWorkspace]=useState(initial.workspace);
  const [problem,setProblem]=useState(initial.error);
  const [saving,setSaving]=useState(false);
  const [page,setPage]=useState<Page>(readPage);
  const [propId,setPropId]=useState('');
  const [notice,setNotice]=useState('');
  const [projectMenu,setProjectMenu]=useState(false);
  const [editName,setEditName]=useState<'project'|'prop'|'new'|'add'|null>(null);
  const [name,setName]=useState('');
  const [keepInventory,setKeepInventory]=useState(false);
  const [startLab,setStartLab]=useState(false);
  const [back,setBack]=useState<Workspace[]>([]);
  const [forward,setForward]=useState<Workspace[]>([]);
  const timer=useRef<number>(0);
  const loaded=useRef(false);
  const project=workspace.projects.find(item=>item.id===workspace.current)??workspace.projects[0];
  const prop=project.props.find(item=>item.id===propId)??project.props[0];
  const activeShortages=useMemo(()=>shortages(project),[project]);
  function flash(message:string) {
    setNotice(message);window.clearTimeout(timer.current);timer.current=window.setTimeout(()=>setNotice(''),5500);
  }
  useEffect(()=>{
    const onHash=()=>{setPage(readPage());setStartLab(false);};
    window.addEventListener('hashchange',onHash);
    return ()=>window.removeEventListener('hashchange',onHash);
  },[]);
  useEffect(()=>{
    if(!loaded.current){loaded.current=true;if(initial.error)return;}
    setSaving(true);
    try{localStorage.setItem(key,encodeWorkspace(workspace));setProblem('');}
    catch{setProblem('Browser storage is full or unavailable. Export your workspace to keep these edits.');}
    const done=window.setTimeout(()=>setSaving(false),250);
    return ()=>window.clearTimeout(done);
  },[workspace,initial.error]);

  function navigate(next:Page, run=false) {
    if(location.hash!==`#${next}`)window.history.pushState(null,'',`#${next}`);
    setStartLab(run);setPage(next);setProjectMenu(false);
    window.scrollTo({top:0});
  }
  function commit(next:Workspace) {
    setBack(list=>[...list.slice(-34),workspace]);setForward([]);setWorkspace(next);
  }
  function updateProject(next:Project) {
    commit({...workspace,projects:workspace.projects.map(item=>item.id===next.id?next:item)});
  }
  function updateProp(next:Prop) {
    const result={...project,props:project.props.map(item=>item.id===next.id?next:item)};
    const conflicts=next.reserve?shortages(result):[];
    if(conflicts.length){
      const existing=project.props.find(item=>item.id===next.id);
      // Keep impossible edits as a draft so two simultaneous designs cannot allocate the same stock.
      const partsChanged=existing && (existing.active!==next.active || active(existing).parts!==active(next).parts);
      if(partsChanged || existing?.reserve){
        updateProject({...result,props:result.props.map(item=>item.id===next.id?{...item,reserve:false}:item)});
        flash(`Saved as a draft. Stock unavailable for ${conflicts[0].item?.name??'a selected item'}.`);
      } else flash(`Stock unavailable for ${conflicts[0].item?.name??'a selected item'}. The design is still a draft.`);
      return;
    }
    updateProject(result);
  }
  function undo(){
    const previous=back.at(-1);if(!previous)return;
    setForward(list=>[workspace,...list]);setBack(back.slice(0,-1));setWorkspace(previous);
  }
  function redo(){
    const next=forward[0];if(!next)return;
    setBack(list=>[...list,workspace]);setForward(forward.slice(1));setWorkspace(next);
  }
  function showName(kind:'project'|'prop'|'new'|'add'){
    setName(kind==='project'?project.name:kind==='prop'?(prop?.name??''):'');setEditName(kind);setKeepInventory(false);
  }
  function commitName() {
    const trimmed=name.trim();if(!trimmed)return;
    if(editName==='project')updateProject({...project,name:trimmed});
    else if(editName==='prop'&&prop)updateProp({...prop,name:trimmed});
    else if(editName==='new'){
      const next=blankProject(trimmed);
      if(keepInventory){
        next.materials=structuredClone(project.materials);
        next.demo=project.demo;
      }
      commit({...workspace,current:next.id,projects:[...workspace.projects,next]});setPropId(next.props[0].id);navigate('builder');
    } else if(editName==='add'){
      const next=blankProp(trimmed);updateProject({...project,props:[...project.props,next]});setPropId(next.id);navigate('builder');
    }
    setEditName(null);setProjectMenu(false);
  }
  async function importProject(file:File){
    try{
      const decoded=decodeWorkspace(await file.text());
      const imported=decoded.projects.map(item=>({...item,id:workspace.projects.some(existing=>existing.id===item.id)?uid():item.id}));
      commit({...workspace,current:imported[0].id,projects:[...workspace.projects,...imported]});setPropId(imported[0].props[0]?.id??'');setProjectMenu(false);navigate('builder');flash(`Imported ${imported.length} project${imported.length===1?'':'s'}.`);
    } catch(error){flash((error as Error).message);}
  }
  const fileBase=project.name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  const pageLabel=pages.find(item=>item.key===page)?.label;
  const common={project,onChange:updateProject,flash};
  return <main>
    <header className="topbar">
      <a className="brand" href="#builder" onClick={event=>{event.preventDefault();navigate('builder');}} aria-label="Raas Prop Builder home">
        <span className="brand-mark"><Icon name="logo" size={24}/></span><span><b>Raas Prop Builder</b><small>COMPETITION WORKSPACE</small></span>
      </a>
      <nav aria-label="Workspace sections">{pages.map(item=><button className={page===item.key?'active':''} aria-current={page===item.key?'page':undefined} key={item.key} onClick={()=>navigate(item.key)}>
        <Icon name={item.icon} size={17}/><span>{item.label}</span></button>)}</nav>
      <div className="top-actions"><span className={`save-state ${problem?'save-error':''}`}><span className="status-dot"/>{problem?'Save warning':saving?'Saving…':'Saved locally'}</span>
        <button className="icon-button top-menu-button" onClick={()=>setProjectMenu(!projectMenu)} aria-label="Project actions" title="Project actions" aria-expanded={projectMenu}><Icon name="dots" size={20}/></button></div>
    </header>

    <section className="workbench-head">
      <div className="work-title">
        <div className="project-path"><button className="quiet" onClick={()=>navigate('dashboard')}>{project.name}</button><span>/</span><span>{pageLabel}</span>
          {project.demo&&<span className="badge amber" title="Sample materials and quantities">Demo project</span>}</div>
        <div className="row title-line"><h1>{page==='builder'?(prop?.name??'Prop Builder'):page==='dashboard'?project.name:pageLabel}</h1>
          {page==='builder'&&prop&&<><button className="icon-button title-edit" onClick={()=>showName('prop')} aria-label="Rename prop" title="Rename prop"><Icon name="builder" size={17}/></button>
          <span className={`badge ${prop.locked?'neutral':prop.reserve?'good':'neutral'}`}>{prop.locked?'Locked':prop.reserve?'Stock assigned':'Draft'}</span></>}</div>
      </div>
      <div className="head-controls row wrap">
        {(['builder','lab','assembly'].includes(page))&&prop&&<>
          <label className="field compact prop-select"><span>Active prop</span><select value={prop.id} onChange={event=>{setStartLab(false);setPropId(event.target.value);}}>{project.props.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <button className="button" onClick={()=>showName('add')}><Icon name="add" size={17}/> Add prop</button>
          <button className="icon-button lock-button" onClick={()=>updateProp({...prop,locked:!prop.locked})} aria-label={prop.locked?'Unlock prop':'Lock prop'} title={prop.locked?'Unlock prop':'Lock prop'}><Icon name={prop.locked?'unlock':'lock'} size={19}/></button>
        </>}
        {page==='dashboard'&&<button className="button" onClick={()=>showName('project')}>Rename project</button>}
        <button className="button export-button" onClick={()=>saveFile(`${fileBase}.json`,encodeProject(project),'application/json')}><Icon name="export" size={17}/> Export</button>
      </div>
    </section>
    {problem&&<p className="global-message notice error">{problem}</p>}
    {!!activeShortages.length&&<p className="global-message notice error">Recorded stock changed. Review {activeShortages.map(item=>`${item.needed} missing ${item.item?.name??item.id}`).join(', ')}.</p>}
    {projectMenu&&<div className="project-menu" role="region" aria-label="Project actions">
      <h3>Project actions</h3>
      <label className="field"><span>Switch project</span><select value={project.id} onChange={event=>{setWorkspace({...workspace,current:event.target.value});setPropId('');setProjectMenu(false);}}>
        {workspace.projects.map(item=><option key={item.id} value={item.id}>{item.name}{item.demo?' (demo)':''}</option>)}
      </select></label>
      <button className="button" onClick={()=>showName('new')}><Icon name="add" size={16}/> New project</button>
      <button className="button" onClick={()=>{const clone={...structuredClone(project),id:uid(),name:project.name+' copy'};commit({...workspace,current:clone.id,projects:[...workspace.projects,clone]});setProjectMenu(false);flash('Project duplicated.');}}>Duplicate project</button>
      <FilePicker label="Import project JSON" accept=".json,application/json" onFile={importProject}/>
      <button className="button" onClick={()=>saveFile('raas-workspace.json',encodeWorkspace(workspace),'application/json')}><Icon name="export" size={16}/> Export all projects</button>
    </div>}
    <div className="work-area">
      {page==='dashboard'&&<Dashboard {...common} workspace={workspace} onSwitch={id=>{setWorkspace({...workspace,current:id});setPropId('');}} onProp={id=>{setPropId(id);navigate('builder');}} onNew={()=>showName('new')}/>}
      {page==='inventory'&&<Inventory key={project.id} {...common}/>}
      {page==='staging'&&<BoxPlanner key={project.id} {...common}/>}
      {page==='builder'&&prop&&<Builder key={`${project.id}/${prop.id}`} project={project} prop={prop} onProp={updateProp} flash={flash} onOptimize={()=>navigate('lab',true)} onInventory={()=>navigate('inventory')} undo={undo} redo={redo} canUndo={!!back.length} canRedo={!!forward.length}/>}
      {page==='lab'&&prop&&<Lab key={`${project.id}/${prop.id}`} {...common} prop={prop} start={startLab} onBuild={()=>navigate('builder')}/>}
      {page==='assembly'&&prop&&<Assembly key={prop.id} {...common} prop={prop}/>}
      {!prop&&['builder','lab','assembly'].includes(page)&&<div className="page-body"><Empty title="Add the first prop" detail="Create a prop to start arranging cardboard and supports."><button className="button primary" onClick={()=>showName('add')}>Add prop</button></Empty></div>}
    </div>
    <footer className="footer"><div><Icon name="warning" size={15}/> <span>For lightweight scenic props. Physically test and inspect every assembled prop before use.</span></div><span>RAAS PROP BUILDER</span></footer>
    {notice&&<div role="status" className="toast"><span>{notice}</span><button className="icon-button" aria-label="Dismiss notification" onClick={()=>setNotice('')}><Icon name="close" size={17}/></button></div>}
    {editName&&<div className="modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setEditName(null);}}>
      <form className="dialog name-dialog" role="dialog" aria-modal="true" aria-label="Name project or prop" onSubmit={event=>{event.preventDefault();commitName();}}>
        <h2>{editName==='new'?'New competition project':editName==='add'?'Add a prop':editName==='project'?'Rename project':'Rename prop'}</h2>
        <label className="field"><span>{editName==='prop'||editName==='add'?'Prop name':'Project name'}</span><input autoFocus value={name} onChange={event=>setName(event.target.value)} maxLength={95} required/></label>
        {editName==='new'&&<label className="toggle"><input type="checkbox" checked={keepInventory} onChange={event=>setKeepInventory(event.target.checked)}/><span>Copy the current project’s inventory catalog</span></label>}
        <div className="row end"><button className="button" type="button" onClick={()=>setEditName(null)}>Cancel</button><button className="button primary" type="submit">{editName==='new'||editName==='add'?'Create':'Save name'}</button></div>
      </form>
    </div>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<App/>);
