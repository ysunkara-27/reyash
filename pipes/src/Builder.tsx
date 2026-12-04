import { useMemo, useState } from 'react';
import { arrangeCardboard } from './optimizer';
import { rect, resolvePort } from './geometry';
import { ledger, quantities } from './inventory';
import { active, add, blankDesign, kinds, length, makePart, measure, mm, nextPartId, parseMeasurement, sub, uid,
  type Design, type Kind, type Part, type Port, type Project, type Prop, type V2, type V3 } from './model';
import { pinPipe, screen } from './screen';
import { readImage } from './storage';
import { Viewer, palette, views, type View } from './Viewer';
import { Dim, Empty, FilePicker, Icon, materialIcons, NumberField, Toggle, VectorFields } from './ui';

type Props = {
  project: Project; prop: Prop; onProp: (prop:Prop)=>void; flash: (message:string)=>void;
  onOptimize:()=>void; onInventory:()=>void; undo:()=>void;redo:()=>void;canUndo:boolean;canRedo:boolean;
};
const materialKinds:Kind[]=['pipe','connector','cardboard','stick','tape','supplement'];
const shortNames:Record<Kind,string>={pipe:'PVC pipe',connector:'Connector',cardboard:'Cardboard panel',stick:'Paint stick',tape:'Tape point',supplement:'Supplemental'};

function Outline({label, value, onChange, disabled}:{label:string;value:V2[];onChange:(value:V2[])=>void;disabled?:boolean}) {
  const [draft,setDraft]=useState<string|null>(null);
  const [error,setError]=useState('');
  const formatted=value.map(([x,z])=>`${Number((x/25.4).toFixed(4))}, ${Number((z/25.4).toFixed(4))}`).join('\n');
  const apply=()=>{
    if(draft===null)return;
    try {
      const coordinates=draft.trim().split(/\n|;/).map(line=>{
        const items=line.split(',').map(value=>parseMeasurement(value));
        if(items.length!==2||items.some(value=>value==null))throw new Error('Enter one X, Z pair per line.');
        return items as V2;
      });
      if(coordinates.length<3)throw new Error('A polygon needs at least three points.');
      onChange(coordinates);setDraft(null);setError('');
    } catch(error){setError((error as Error).message);}
  };
  return <label className="field"><span>{label}</span><textarea value={draft??formatted} placeholder="0, 0&#10;42, 0&#10;42, 48" disabled={disabled}
    onChange={event=>setDraft(event.target.value)} onBlur={apply}/>{error&&<small className="input-error">{error}</small>}</label>;
}

function Trace({prop, onChange, flash}:{prop:Prop;onChange:(prop:Prop)=>void;flash:Props['flash']}) {
  const [points,setPoints]=useState<V2[]>([]);
  const [width,setWidth]=useState<number|null>(prop.imageScale??null);
  const [show,setShow]=useState(false);
  if(!show)return <button className="button small" onClick={()=>setShow(true)}>Trace a reference image</button>;
  return <div className="trace">
    <FilePicker label="Choose reference image" accept="image/png,image/jpeg,image/webp,image/gif" onFile={async file=>{
      try{onChange({...prop,image:await readImage(file)});setPoints([]);}catch(e){flash((e as Error).message);}
    }}/>
    {prop.image&&<>
      <Dim label="Measured width across the full image" value={width} onChange={setWidth}/>
      <p className="muted">Click around the outline to add points. Confirm the reference width in the same plane as the cardboard.</p>
      <div className="trace-image" onClick={event=>{const box=event.currentTarget.getBoundingClientRect();setPoints([...points,[(event.clientX-box.left)/box.width,(event.clientY-box.top)/box.width]]);}}>
        <img src={prop.image} alt="Reference for tracing the cardboard silhouette" draggable={false}/>
        <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={points.map(([x,y])=>`${x*100},${y*100}`).join(' ')} fill="none" stroke="#37d3e4" strokeWidth="1" />
          {points.map(([x,y],index)=><circle key={index} cx={100*x} cy={100*y} r={1.2} fill="#39dcef"/>)}
        </svg>
      </div>
      <div className="row wrap"><button className="button small" onClick={()=>setPoints(points.slice(0,-1))}>Undo point</button>
        <button className="button primary small" disabled={!width||width<1||points.length<3} onClick={()=>{
          const left=Math.min(...points.map(([x])=>x)),base=Math.max(...points.map(([,y])=>y));
          const outline=points.map(([x,y]):V2=>[(x-left)*width!,(base-y)*width!]);
          onChange({...prop,outline,imageScale:width!,width:Math.max(...outline.map(([x])=>x)),height:Math.max(...outline.map(([,z])=>z))});
          flash('Trace applied as a reference silhouette. Verify the dimensions on the physical cardboard.');
        }}>Apply trace</button></div>
    </>}
  </div>;
}

function ComponentDetails({part,design,project,readOnly,update,duplicate,remove,flash}:{part:Part;design:Design;project:Project;readOnly:boolean;
  update:(part:Part)=>void;duplicate:()=>void;remove:()=>void;flash:Props['flash']}) {
  const stock=project.materials.find(item=>item.id===part.material);
  const compatible=project.materials.filter(item=>item.kind===part.kind);
  const catalog=new Map(project.materials.map(item=>[item.id,item]));
  const [measureTo,setMeasureTo]=useState('');
  const target=design.parts.find(item=>item.id===measureTo);
  const ports=design.parts.filter(item=>item.kind==='connector').flatMap(joint=>(catalog.get(joint.material)?.sockets??[]).map(socket=>({joint,socket})));
  function patch(values:Partial<Part>){update({...part,...values});}
  function move(at:V3){patch({at,end:part.end?add(part.end,sub(at,part.at)):undefined});}
  const physical=part.end?length(sub(part.end,part.at)):null;
  const insertion=(part.ports??[]).reduce((sum,port)=>sum+(port?(resolvePort(port,design,catalog)?.socket.insertion??0):0),0);
  return <div className="component-details">
    <div className="row between"><h3>{part.id} <span className="muted">· {shortNames[part.kind]}</span></h3>
      <button className="icon-button" aria-label={part.locked?'Unlock part':'Lock part'} title={part.locked?'Unlock part':'Lock part'} onClick={()=>patch({locked:!part.locked})} disabled={readOnly}><Icon name={part.locked?'unlock':'lock'} size={16}/></button></div>
    <label className="field"><span>Inventory item</span><select disabled={readOnly||part.locked} value={part.material} onChange={event=>patch({material:event.target.value})}>
      {compatible.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <VectorFields label={part.end?'Start position':'Position'} value={part.at} onChange={move} disabled={readOnly||part.locked}/>
    {part.end&&<VectorFields label="End position" value={part.end} onChange={end=>patch({end})} disabled={readOnly||part.locked}/>}
    {(part.kind==='connector'||part.kind==='cardboard')&&<VectorFields label="Rotation (degrees)" value={part.rotation} onChange={rotation=>patch({rotation})} angles disabled={readOnly||part.locked}/>}
    {part.kind==='pipe'&&<>
      <p className="measure-line">Physical {measure(physical)} · Exposed {measure(physical==null?null:physical-insertion)}</p>
      <p className="muted">Stock {measure(stock?.length)} · Nominal length {measure(stock?.nominalLength)}</p>
      {([0,1] as const).map(index=>{
        const end=part.ports?.[index];
        return <div key={index} className="socket-connection"><label className="field"><span>{index===0?'Start':'End'} socket</span><select value={end?`${end.joint}/${end.socket}`:''} disabled={readOnly||part.locked} onChange={event=>{
          const [joint,socket]=event.target.value.split('/');
          const next:[Port|null,Port|null]=[...(part.ports??[null,null])];next[index]=joint?{joint,socket}:null;
          patch({ports:next});
        }}><option value="">Free end</option>{ports.map(({joint,socket})=><option key={`${joint.id}/${socket.id}`} value={`${joint.id}/${socket.id}`}>{joint.id} · {socket.id} · {socket.sizes.join(', ')||'size unknown'}</option>)}</select></label>
        <button className="button small" disabled={!end||readOnly||part.locked} onClick={()=>{const snapped=pinPipe(part,design,project.materials,index);if(snapped)update(snapped);else flash('Enter socket seating dimensions and compatible pipe size before snapping.');}}>Snap {index===0?'start':'end'}</button></div>;
      })}
    </>}
    {part.kind==='cardboard'&&<>
      <Dim label="Thickness / intact depth" value={part.thickness??stock?.thickness} onChange={thickness=>patch({thickness})} disabled={readOnly||part.locked}/>
      <Outline label="Panel outline (X, Z)" value={part.outline??[]} onChange={outline=>patch({outline})} disabled={readOnly||part.locked}/>
    </>}
    {part.kind==='stick'&&<Dim label="Pipe attachment overlap" value={part.overlap} onChange={overlap=>patch({overlap})} disabled={readOnly||part.locked}/>}
    <label className="field"><span>Attachment or assembly note</span><textarea value={part.attachment??''} disabled={readOnly||part.locked} onChange={e=>patch({attachment:e.target.value})}/></label>
    <label className="field"><span>Measure from origin to</span><select value={measureTo} onChange={e=>setMeasureTo(e.target.value)}><option value="">Choose component</option>{design.parts.filter(item=>item.id!==part.id).map(item=><option key={item.id} value={item.id}>{item.id} · {shortNames[item.kind]}</option>)}</select></label>
    {target&&<p className="measure-line">{measure(length(sub(part.at,target.at)))} between origins</p>}
    <div className="row wrap"><button className="button small" disabled={readOnly} onClick={duplicate}>Duplicate</button><button className="button small danger" disabled={readOnly||part.locked} onClick={remove}>Remove</button></div>
  </div>;
}

export function Builder({project,prop,onProp,flash,onOptimize,onInventory,undo,redo,canUndo,canRedo}:Props) {
  const [left,setLeft]=useState<'library'|'rules'>('library');
  const [right,setRight]=useState<'overview'|'part'>('overview');
  const [selected,setSelected]=useState('');
  const [opened,setOpened]=useState<Kind|null>(null);
  const [view,setView]=useState<View>('3D');
  const [hidden,setHidden]=useState<Kind[]>([]);
  const [opacity,setOpacity]=useState(33);
  const [labels,setLabels]=useState(true);
  const [edit,setEdit]=useState(false);
  const [reset,setReset]=useState(0);
  const [allChecks,setAllChecks]=useState(false);
  const design=active(prop);
  const analysis=useMemo(()=>screen(project,prop,design),[project,prop,design]);
  const used=useMemo(()=>quantities(design),[design]);
  const stock=useMemo(()=>ledger(project),[project]);
  const selectedPart=design.parts.find(part=>part.id===selected);
  const patchDesign=(next:Design)=>onProp({...prop,designs:prop.designs.map(item=>item.id===next.id?next:item)});
  const selectPart=(id:string)=>{setSelected(id);setRight('part');};
  const changePart=(part:Part)=>{if(!prop.locked)patchDesign({...design,parts:design.parts.map(item=>item.id===part.id?part:item)});};
  const setProp=<K extends keyof Prop>(key:K,value:Prop[K])=>onProp({...prop,[key]:value});
  const totals=materialKinds.map(kind=>({kind,count:design.parts.filter(part=>part.kind===kind).length}));
  const checks=analysis.findings.filter(item=>item.state!=='pass');
  const checksOrder={fail:0,warn:1,unknown:2,pass:3};
  const unique=analysis.findings.slice().sort((a,b)=>checksOrder[a.state]-checksOrder[b.state]).filter((item,i,array)=>array.findIndex(x=>x.title===item.title&&x.detail===item.detail)===i);
  const constraints: ['width'|'height'|'depth',string][]=[['width','Width (X)'],['height','Height (Z)'],['depth','Max depth (Y)']];
  return <div className="builder-shell">
    <aside className="tool-panel library-panel" aria-label="Component library and constraints">
      <div className="tabs panel-tabs"><button className={left==='library'?'active':''} onClick={()=>setLeft('library')}>Library</button><button className={left==='rules'?'active':''} onClick={()=>setLeft('rules')}>Constraints</button></div>
      {left==='library'?<>
        <div className="panel-pad">
          <div className="row between mini-heading"><h3>Components</h3><button className="quiet" onClick={onInventory}>Inventory</button></div>
          <div className="library-list">{materialKinds.map(kind=>{
            const items=stock.filter(item=>item.kind===kind);
            return <div key={kind}>
              <button className={`library-button ${opened===kind?'open':''}`} onClick={()=>setOpened(opened===kind?null:kind)} aria-expanded={opened===kind}>
                <span className="material-icon" style={{'--material':palette[kind]} as React.CSSProperties}><Icon name={materialIcons[kind]} size={18}/></span>
                <span><b>{kinds[kind]}</b><small>{items.length} stock {items.length===1?'type':'types'}</small></span>
                <Icon name="add" size={16}/>
              </button>
              {opened===kind&&<div className="stock-picks">{items.length?items.map(item=><button key={item.id} disabled={prop.locked} onClick={()=>{
                const point:V3=kind==='cardboard'?[0,0,0]:[Math.round((prop.width??mm(24))/2),mm(2),kind==='pipe'?(item.width??0)/2:0];
                const part=makePart(item,design.parts,point);patchDesign({...design,parts:[...design.parts,part]});selectPart(part.id);
              }}><span>{item.name}</span><small>{item.remaining} free</small><Icon name="add" size={14}/></button>):
              <button onClick={onInventory}>Add {shortNames[kind].toLowerCase()} stock</button>}</div>}
            </div>;
          })}</div>
        </div>
        <div className="panel-pad panel-section">
          <div className="row between mini-heading"><h3>Layers</h3><button className="quiet" onClick={()=>setHidden([])}>Show all</button></div>
          {materialKinds.slice(0,5).map(kind=><label className="layer" key={kind}><span className="swatch" style={{background:palette[kind]}}/><span>{kinds[kind]}</span>
            <input type="checkbox" aria-label={`Show ${kinds[kind]}`} checked={!hidden.includes(kind)} onChange={e=>setHidden(e.target.checked?hidden.filter(item=>item!==kind):[...hidden,kind])}/></label>)}
          <label className="range-field"><span>Cardboard opacity <b>{opacity}%</b></span><input type="range" min="0" max="100" value={opacity} onChange={e=>setOpacity(Number(e.target.value))}/></label>
        </div>
      </>:<div className="panel-pad details-stack">
        <h3>Prop constraints</h3>
        <fieldset disabled={prop.locked}>
          {constraints.map(([key,label])=><Dim key={key} label={label} value={prop[key]} onChange={value=>setProp(key,value)}/>)}
          <Dim label="Staging clearance" value={prop.clearance} onChange={value=>setProp('clearance',value??0)}/>
          <Toggle label="Moved during the performance" checked={prop.mobile} onChange={value=>setProp('mobile',value)}/>
          <Toggle label="Allow supports beyond silhouette" checked={prop.allowOverhang} onChange={value=>setProp('allowOverhang',value)}/>
          <Toggle label="Allow front-visible supports" checked={prop.allowVisible} onChange={value=>setProp('allowVisible',value)}/>
          <label className="field"><span>Construction notes</span><textarea value={prop.notes} onChange={e=>setProp('notes',e.target.value)} placeholder="Seams, decorations, handling or load notes"/></label>
          <label className="field"><span>Seam X positions (inches)</span><input defaultValue={prop.seams.map(x=>x/25.4).join(', ')} onBlur={e=>{
            try{const positions=e.target.value.split(',').map(parseMeasurement).filter((value):value is number=>value!=null);setProp('seams',positions);}catch(error){flash((error as Error).message);}
          }}/></label>
          <button className="button small" onClick={()=>{
            const board=arrangeCardboard(project,prop);
            if(!board.length){flash('Enter target dimensions and add enough measured cardboard stock.');return;}
            if(design.parts.some(part=>part.kind==='cardboard'&&part.locked)){flash('Unlock the cardboard panels before replacing their arrangement.');return;}
            patchDesign({...design,parts:[...design.parts.filter(part=>part.kind!=='cardboard'),...board]});flash(`${board.length} panels laid out. Review seams, orientation, and required cardboard trims.`);
          }}>Arrange cardboard from stock</button>
          <details><summary>Custom silhouette and keep-out zones</summary>
            <Outline label="Target polygon (X, Z)" value={prop.outline??(prop.width&&prop.height?rect(prop.width,prop.height):[])} onChange={value=>setProp('outline',value)}/>
            <Trace prop={prop} onChange={onProp} flash={flash}/>
            {prop.forbidden.map((zone,i)=><div className="socket-row" key={i}><b>Keep-out zone {i+1}</b>
              <VectorFields label="Minimum corner" value={zone.min} onChange={min=>setProp('forbidden',prop.forbidden.map((item,j)=>j===i?{...item,min}:item))}/>
              <VectorFields label="Maximum corner" value={zone.max} onChange={max=>setProp('forbidden',prop.forbidden.map((item,j)=>j===i?{...item,max}:item))}/>
              <button className="quiet" onClick={()=>setProp('forbidden',prop.forbidden.filter((_,j)=>j!==i))}>Remove zone</button></div>)}
            <button className="button small" onClick={()=>setProp('forbidden',[...prop.forbidden,{min:[0,0,0],max:[mm(6),mm(6),mm(6)]}])}>Add keep-out zone</button>
          </details>
          <details><summary>Timeline and verified load</summary>
            <NumberField label="Assembly starts (minute)" value={prop.start} onChange={value=>setProp('start',value)} min={0}/>
            <NumberField label="Can reuse parts after (minute)" value={prop.finish} onChange={value=>setProp('finish',value)} min={0}/>
            <NumberField label="Optimization priority" value={prop.priority} onChange={value=>setProp('priority',value??1)} min={1}/>
            <NumberField label="Verified assembled mass (kg)" value={prop.verifiedMass?.kg} min={0} step={0.1} onChange={kg=>setProp('verifiedMass',kg?{kg,center:prop.verifiedMass?.center??[null,null,null]}:undefined)}/>
            {prop.verifiedMass&&<fieldset className="vector"><legend>Measured center of mass</legend><div className="grid three">
              {['X','Y','Z'].map((axis,index)=><Dim key={axis} label={axis} signed value={prop.verifiedMass!.center[index]} onChange={value=>{
                const center=[...prop.verifiedMass!.center] as NonNullable<Prop['verifiedMass']>['center'];
                center[index]=value;setProp('verifiedMass',{kg:prop.verifiedMass!.kg,center});
              }}/>)}
            </div></fieldset>}
            <NumberField label="Verified horizontal force (N)" value={prop.lateralForce?.newtons} min={0} step={0.1} onChange={newtons=>setProp('lateralForce',newtons==null?undefined:{newtons,height:prop.lateralForce?.height??null})}/>
            {prop.lateralForce&&<Dim label="Measured force height" value={prop.lateralForce.height} onChange={height=>setProp('lateralForce',{...prop.lateralForce!,height})}/>}
          </details>
        </fieldset>
      </div>}
      <div className="panel-pad panel-section side-foot"><Icon name="logo" size={16}/> <span>X width · Y depth · Z height</span></div>
    </aside>

    <section className="canvas-pane" aria-label="Prop editor">
      <div className="canvas-bar">
        <div className="tabs canvas-tabs">{views.map(item=><button className={item===view?'active':''} onClick={()=>setView(item)} key={item}>{item}</button>)}</div>
        <div className="row canvas-actions"><button className={`icon-button ${edit?'active':''}`} onClick={()=>setEdit(!edit)} disabled={prop.locked} aria-label="Toggle component dragging" title="Toggle component dragging"><Icon name="move" size={17}/></button>
          <button className="icon-button" onClick={()=>setReset(reset+1)} aria-label="Fit design to view" title="Fit design to view"><Icon name="focus" size={17}/></button>
          <button className="icon-button" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo"><Icon name="undo" size={17}/></button>
          <button className="icon-button" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo"><Icon name="redo" size={17}/></button></div>
      </div>
      <div className="viewport">
        <div className="view-heading"><span className="view-dot"/><span>{view==='3D'?'Perspective':`${view} view`}</span></div>
        <Viewer design={design} materials={project.materials} selected={selected} onSelect={selectPart} view={view} labels={labels} opacity={opacity/100} hidden={hidden} edit={edit&&!prop.locked} reset={reset}
          onMove={(id,delta)=>{const part=design.parts.find(item=>item.id===id);if(part&&!part.locked)changePart({...part,at:add(part.at,delta),end:part.end?add(part.end,delta):undefined});}}
          onImage={url=>{const anchor=Object.assign(document.createElement('a'),{download:`${prop.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}.png`,href:url});anchor.click();}}/>
        <div className="axis-key"><b>Z</b><span><i>Y</i><em>X</em></span></div>
        <div className="canvas-hint">{edit?'Drag to move part':'Drag to orbit'}<span>·</span>Scroll to zoom<span>·</span>Right-drag to pan</div>
      </div>
      <div className="canvas-footer"><div className="row wrap"><b>{design.parts.length} components</b><span>·</span><span>All dimensions in inches</span></div>
        <Toggle label="Part labels" checked={labels} onChange={setLabels}/></div>
      <div className="design-controls">
        <label className="field compact"><span>Version</span><select value={prop.active} disabled={prop.locked} onChange={e=>{setProp('active',e.target.value);setSelected('');setRight('overview');}}>{prop.designs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <button className="button small" disabled={prop.locked} onClick={()=>{const next={...structuredClone(design),id:uid(),created:new Date().toISOString(),name:`Version ${prop.designs.length+1}`};onProp({...prop,designs:[...prop.designs,next],active:next.id});flash('Design version saved.');}}>Save version</button>
        <button className="button small" disabled={prop.locked} onClick={()=>{const next=blankDesign(`Draft ${prop.designs.length+1}`);onProp({...prop,designs:[...prop.designs,next],active:next.id,reserve:false});}}>New draft</button>
        <button className="button small" disabled={prop.locked} onClick={()=>setProp('reserve',!prop.reserve)}>{prop.reserve?'Release stock':'Assign stock'}</button>
      </div>
    </section>

    <aside className="tool-panel inspector-panel" aria-label="Design overview and properties">
      <div className="tabs panel-tabs"><button className={right==='overview'?'active':''} onClick={()=>setRight('overview')}>Overview</button><button className={right==='part'?'active':''} onClick={()=>setRight('part')}>Component</button></div>
      {right==='part'?<div className="panel-pad">
        <label className="field"><span>Model component</span><select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select a component</option>{design.parts.map(item=><option key={item.id} value={item.id}>{item.id} · {project.materials.find(stock=>stock.id===item.material)?.name??shortNames[item.kind]}</option>)}</select></label>
        {selectedPart?<ComponentDetails key={selectedPart.id} part={selectedPart} design={design} project={project} readOnly={prop.locked} update={changePart} flash={flash}
          duplicate={()=>{const next=structuredClone(selectedPart);next.id=nextPartId(next.kind,design.parts);next.at=add(next.at,[mm(2),0,0]);if(next.end)next.end=add(next.end,[mm(2),0,0]);next.ports=undefined;next.locked=false;patchDesign({...design,parts:[...design.parts,next]});selectPart(next.id);}}
          remove={()=>{patchDesign({...design,parts:design.parts.filter(part=>part.id!==selectedPart.id).map(part=>({...part,ports:part.ports?.map(port=>port?.joint===selectedPart.id?null:port) as Part['ports']}))});setSelected('');}}
        />:<Empty title="Select a component" detail="Click a part in the editor or choose one from the list."/>}
      </div>:<>
        <div className="panel-pad"><div className="mini-heading row between"><h3>Overall dimensions</h3><span className="unit-badge">IN</span></div>
          <div className="dimension-cards">{[['Width','X',0],['Height','Z',2],['Depth','Y',1]].map(([label,axis,index])=><div key={label}><small>{label} <i>{axis}</i></small><b>{analysis.dimensions?measure(analysis.dimensions[Number(index)]):'—'}</b></div>)}</div>
        </div>
        <div className="panel-pad panel-section"><div className="mini-heading row between"><h3>Material usage</h3><span className={`badge ${prop.reserve?'good':'neutral'}`}>{prop.reserve?'Assigned':'Draft'}</span></div>
          {totals.filter(item=>item.count>0||materialKinds.indexOf(item.kind)<4).map(({kind,count})=><div className="usage-row" key={kind}><span className="swatch" style={{background:palette[kind]}}/><span>{kinds[kind]}</span><b>{count}</b></div>)}
          {!!used.size&&<details className="usage-detail"><summary>Itemized stock</summary>
            {[...used].map(([id,count])=><div className="usage-row" key={id}><span>{stock.find(item=>item.id===id)?.name??id}</span><b>{count}</b></div>)}</details>}
        </div>
        <div className="panel-pad panel-section findings">
          <div className="mini-heading row between"><h3>Structural checks</h3><span className={`badge ${checks.some(item=>item.state==='fail')?'bad':'amber'}`}>{unique.filter(item=>item.state!=='pass').length} open</span></div>
          {(allChecks?unique:unique.filter(item=>item.state!=='pass').slice(0,3)).map((item,index)=><div className={`finding ${item.state}`} key={index}>
            <Icon name={item.state==='pass'?'check':'warning'} size={16}/><div><b>{item.title}</b><p>{item.detail}</p>{item.part&&<button className="quiet" onClick={()=>selectPart(item.part!)}>{item.part}</button>}</div>
          </div>)}
          {!!unique.length&&<button className="quiet" onClick={()=>setAllChecks(!allChecks)}>{allChecks?'Show fewer checks':'View validation report'}</button>}
          {allChecks&&analysis.moments&&<div className="cut-result">{analysis.moments.map(moment=><p key={moment.edge}>Edge {moment.edge} · {moment.restoring.toFixed(2)} N·m restoring{moment.applied!=null?` · ${moment.applied.toFixed(2)} N·m applied`:''}</p>)}</div>}
        </div>
        <div className="panel-pad panel-section"><button className="button primary full" onClick={onOptimize} disabled={prop.locked}><Icon name="spark" size={17}/> Find frame options</button></div>
      </>}
    </aside>
  </div>;
}
