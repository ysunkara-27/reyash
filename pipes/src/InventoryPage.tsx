import { useState } from 'react';
import { newMaterial, newSocket, socketPresets } from './demo';
import { capacity, cutStock, ledger, reservations, type CutBin } from './inventory';
import { dot, kinds, measure, normalize, parseMeasurement, uid, type Kind, type Material, type Project, type V3 } from './model';
import { fromCsv, saveFile, toCsv } from './storage';
import { Card, Dim, Empty, FilePicker, Icon, materialIcons, NumberField, Toggle, Tri } from './ui';

type Props = {project:Project;onChange:(project:Project)=>void;flash:(message:string)=>void};
const group = Object.keys(kinds) as Kind[];

function ConnectorPreview({material}:{material:Material}) {
  const project=([x,y,z]:V3)=>[115+50*(x+0.52*y),76+50*(-z+0.45*y)];
  const colors=['#008099','#3958be','#a16a22','#944475','#406f49','#9c4930'];
  return <svg className="socket-preview" viewBox="0 0 230 150" aria-label="Three-dimensional socket orientation diagram" role="img">
    <path d="M17 76h196M115 14v124M42 114l148-76" stroke="#ccd7e7" fill="none" strokeDasharray="3 5"/>
    {(material.sockets??[]).map((socket,index)=>{
      const [x,y]=project(normalize(socket.direction));const color=colors[index%colors.length];
      return <g key={socket.id}><path d={`M115 76L${x} ${y}`} stroke={color} strokeWidth="5" strokeLinecap="round"/><circle cx={x} cy={y} r="5" fill={color}/><text x={x+8} y={y-5} fill={color}>{socket.id}</text></g>;
    })}
    <circle cx="115" cy="76" r="7" fill="#1d293b"/>
  </svg>;
}

function MaterialForm({material,onSave,onClose}:{material:Material;onSave:(item:Material)=>void;onClose:()=>void}) {
  const [draft,setDraft]=useState<Material>(()=>structuredClone(material));
  const [error,setError]=useState('');
  const patch=<K extends keyof Material>(key:K,value:Material[K])=>setDraft(item=>({...item,[key]:value}));
  const pipe=draft.kind==='pipe', connector=draft.kind==='connector', board=draft.kind==='cardboard', stick=draft.kind==='stick';
  function save() {
    if (!draft.name.trim()) {setError('Enter a name.');return;}
    if (draft.unavailable+draft.held+draft.consumed>draft.total) {setError('Unavailable, held, and consumed pieces exceed the total.');return;}
    const socket=draft.sockets?.find(item=>Math.hypot(...item.direction)<1e-6 || item.mouth != null && item.insertion!=null && item.insertion>item.mouth);
    if (socket) {setError(`${socket.id} needs a nonzero direction and an insertion length within the socket mouth distance.`);return;}
    if ((draft.sockets??[]).some((a,i)=>(draft.sockets??[]).slice(i+1).some(b=>dot(normalize(a.direction),normalize(b.direction))>0.9998))) {setError('Two sockets point in the same direction.');return;}
    onSave(draft);
  }
  return <div className="modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <div role="dialog" aria-modal="true" aria-label="Edit material" className="dialog">
      <div className="row between"><div><p className="eyebrow">MATERIAL INVENTORY</p><h2>{material.name || 'Add material'}</h2></div><button className="icon-button" onClick={onClose} title="Close" aria-label="Close"><Icon name="close"/></button></div>
      <div className="grid two">
        <label className="field"><span>Material name</span><input autoFocus value={draft.name} onChange={e=>patch('name',e.target.value)} /></label>
        <label className="field"><span>Measurements</span><select value={draft.evidence} onChange={e=>patch('evidence',e.target.value as Material['evidence'])}><option value="unknown">Unknown</option><option value="approximate">Approximate</option><option value="measured">Physically measured</option></select></label>
      </div>
      <div className="grid four">
        <NumberField label="Total" min={0} value={draft.total} onChange={v=>patch('total',Math.floor(v??0))}/>
        <NumberField label="Unavailable" min={0} value={draft.unavailable} onChange={v=>patch('unavailable',Math.floor(v??0))}/>
        <NumberField label="Held aside" min={0} value={draft.held} onChange={v=>patch('held',Math.floor(v??0))}/>
        <NumberField label="Consumed" min={0} value={draft.consumed} onChange={v=>patch('consumed',Math.floor(v??0))}/>
      </div>
      {(pipe||stick||board)&&<div className="grid three">
        {(pipe||stick)&&<Dim label="Physical length" value={draft.length} onChange={v=>patch('length',v)}/>}
        <Dim label={pipe?'Outside diameter':'Width'} value={draft.width} onChange={v=>patch('width',v)}/>
        {board&&<Dim label="Height" value={draft.height} onChange={v=>patch('height',v)}/>}
        {!pipe&&<Dim label={board?'Thickness or box depth':'Thickness'} value={draft.thickness} onChange={v=>patch('thickness',v)}/>}
        {pipe&&<Dim label="Nominal stock length" value={draft.nominalLength} onChange={v=>patch('nominalLength',v)}/>}
        {pipe&&<label className="field"><span>Nominal size</span><input value={draft.size??''} onChange={e=>patch('size',e.target.value.trim())} placeholder="3/4"/></label>}
        {pipe&&<label className="field"><span>Wall thickness or schedule</span><input value={draft.wall??''} onChange={e=>patch('wall',e.target.value)} placeholder="Unknown"/></label>}
        {board&&<label className="field"><span>Cardboard configuration</span><select value={draft.form??''} onChange={e=>patch('form',e.target.value)}><option value="">Unknown</option>{['Flat panel','Intact box','Unfolded box','Cut panel'].map(form=><option key={form}>{form}</option>)}</select></label>}
        {board&&<label className="field"><span>Flute direction / wall type</span><input value={draft.corrugation??''} onChange={e=>patch('corrugation',e.target.value)} placeholder="Unknown"/></label>}
      </div>}
      {pipe&&<Toggle label="Permanently attached to a fitting" checked={!!draft.fixed} onChange={v=>patch('fixed',v)}/>}
      {connector&&<>
        <div className="grid two"><label className="field"><span>Socket direction preset</span><select value="" onChange={event=>{const axes=socketPresets[event.target.value];if(axes)patch('sockets',axes.map(newSocket));}}>
          <option value="">Choose directions or add custom sockets</option>{Object.keys(socketPresets).map(name=><option key={name}>{name}</option>)}
        </select></label><label className="field"><span>Joint attachment</span><input value={draft.joint??''} onChange={e=>patch('joint',e.target.value)} placeholder="Friction-fit, taped, glued…"/></label></div>
        <div className="grid two"><Tri label="Rotation allowed" value={draft.rotatable} onChange={v=>patch('rotatable',v)}/><Tri label="Unused sockets allowed" value={draft.unusedSockets} onChange={v=>patch('unusedSockets',v)}/></div>
        <div className="grid three">{['X','Y','Z'].map((axis,index)=><Dim key={axis} label={`Body ${axis}`} value={draft.body?.[index]} onChange={v=>{
          const b=[...(draft.body??[0,0,0])] as V3;b[index]=v??0;patch('body',b);
        }}/>)}</div>
        {draft.body?.some(v=>v<=0)&&<p className="muted">Enter all three body dimensions before generating a frame with this fitting.</p>}
        <ConnectorPreview material={draft}/>
        {(draft.sockets??[]).map((socket,i)=>{
          const update=(values:Partial<typeof socket>)=>patch('sockets',draft.sockets?.map(item=>item.id===socket.id?{...item,...values}:item));
          return <div className="socket-row" key={socket.id}>
            <div className="row between"><b>Socket {socket.id}</b><button className="quiet" onClick={()=>patch('sockets',draft.sockets?.filter(item=>item.id!==socket.id))}>Remove</button></div>
            <div className="grid three">{['X','Y','Z'].map((axis,index)=><NumberField key={axis} label={`Direction ${axis}`} step={0.01} value={socket.direction[index]} onChange={v=>{const direction=[...socket.direction] as V3;direction[index]=v??0;update({direction});}}/>)}</div>
            <div className="grid three"><Dim label="Center to mouth" value={socket.mouth} onChange={v=>update({mouth:v})}/><Dim label="Insertion depth" value={socket.insertion} onChange={v=>update({insertion:v})}/>
              <label className="field"><span>Compatible sizes</span><input value={socket.sizes.join(', ')} onChange={e=>update({sizes:e.target.value.split(',')})} onBlur={()=>update({sizes:socket.sizes.map(s=>s.trim()).filter(Boolean)})} placeholder="3/4, 1"/></label></div>
            {i>0&&<small className="muted">{Math.round(Math.acos(Math.max(-1,Math.min(1,dot(normalize(socket.direction),normalize(draft.sockets![0].direction)))))*180/Math.PI)}° from {draft.sockets![0].id}</small>}
          </div>;
        })}
        <button className="button" onClick={()=>{const sockets=draft.sockets??[];let i=0;while(sockets.some(socket=>socket.id===`S${i+1}`))i++;patch('sockets',[...sockets,newSocket([0,0,1],i)]);}}><Icon name="add" size={16}/> Add socket</button>
      </>}
      <label className="field"><span>Notes</span><textarea value={draft.notes} onChange={e=>patch('notes',e.target.value)} placeholder="Damage, folds, joint treatment, or measuring notes"/></label>
      {error&&<p className="notice error">{error}</p>}
      <div className="row end"><button className="button" onClick={onClose}>Cancel</button><button className="button primary" onClick={save}>Save material</button></div>
    </div>
  </div>;
}

export function Inventory({project,onChange,flash}:Props) {
  const [kind,setKind]=useState<Kind>('pipe');
  const [edit,setEdit]=useState<Material|null>(null);
  const [source,setSource]=useState('3/4');
  const [cuts,setCuts]=useState('');
  const [result,setResult]=useState<{ bins:CutBin[];summary:string }|null>(null);
  const [error,setError]=useState('');
  const rows=ledger(project);
  const patchRule=(key:'kerf'|'offcut',value:number|null)=>onChange({...project,rules:{...project.rules,[key]:value}});
  function plan() {
    setError('');setResult(null);
    if(!project.rules.canCut) {setError('Enable planned cutting in competition settings.');return;}
    if(project.rules.kerf==null||project.rules.offcut==null) {setError('Enter saw kerf and minimum reusable offcut first.');return;}
    try {
      const targets=cuts.split(/[;,\n]/).map(value=>parseMeasurement(value)).filter((value):value is number=>value!=null);
      if (!targets.length||targets.length>40||targets.some(value=>value<=0)) throw new Error('Enter 1–40 positive target lengths separated by commas.');
      const stock=rows.filter(item=>item.kind==='pipe'&&item.size===source).map(item=>({...item,total:Math.max(0,item.remaining-item.plannedCuts),held:0,unavailable:0,consumed:0}));
      const solved=cutStock(targets,stock,{kerf:project.rules.kerf,offcut:project.rules.offcut});
      if(!solved.bins)throw new Error(`No cut plan found after ${solved.explored} states. Verify matching stock, available lengths, and saw kerf.`);
      setResult({bins:solved.bins,summary:`${solved.explored} states checked · ${solved.complete?'search completed':'search limit reached'}`});
    } catch(error) {setError((error as Error).message);}
  }
  function savePlan() {
    if(!result)return;
    const newCuts=result.bins.filter(bin=>bin.cuts.length!==1||Math.abs(bin.cuts[0]-bin.length)>0.001).map(bin=>({ id:uid(),source:bin.stock,cuts:bin.cuts,waste:bin.waste,status:'planned' as const }));
    onChange({...project,cuts:[...project.cuts,...newCuts]});
    setResult(null);flash(newCuts.length?'Cut plan saved. Physical inventory is unchanged.':'The requested lengths already exist as whole stock.');
  }
  function confirmCut(id:string) {
    const cut=project.cuts.find(record=>record.id===id&&record.status==='planned');
    const stock=project.materials.find(item=>item.id===cut?.source);
    if(!cut||!stock?.length||stock.fixed||!project.rules.canCut||project.rules.kerf==null||project.rules.offcut==null)return;
    if(capacity(stock)-(reservations(project).get(stock.id)??0)<1) {flash('This physical pipe is reserved or unavailable.');return;}
    const total=cut.cuts.reduce((sum,value)=>sum+value,0);
    const nominalRemainder=stock.length-total-project.rules.kerf*cut.cuts.length;
    const remainder=Math.max(0,nominalRemainder);
    if(nominalRemainder< -project.rules.kerf-1e-6) {flash('The planned cuts exceed the current length.');return;}
    const recovered=[...cut.cuts,...(remainder>0&&remainder>=project.rules.offcut?[remainder]:[])];
    const inventory=project.materials.map(item=>item.id===stock.id?{...item,consumed:item.consumed+1}:{...item});
    for(const length of recovered) {
      const match=inventory.find(item=>item.parentStockId===stock.id&&item.length===length);
      if(match)match.total++;
      else inventory.push({...stock,id:uid(),name:`${measure(length)} cut PVC`,length,nominalLength:null,total:1,held:0,unavailable:0,consumed:0,parentStockId:stock.id,notes:`Recovered from ${stock.name}. Confirm physical length.`,evidence:'approximate'});
    }
    onChange({...project,materials:inventory,cuts:project.cuts.map(item=>item.id===id?{...item,status:'confirmed'}:item)});
    flash('Physical cut recorded. Segments and reusable offcuts are in inventory.');
  }
  const groupRows=rows.filter(item=>item.kind===kind);
  return <div className="page-body inventory-page">
    <div className="section-top"><div><h2>Material inventory</h2><p>Manage physical stock and the pieces assigned across active designs.</p></div><div className="row wrap">
      <FilePicker label="Import CSV" accept=".csv,text/csv" onFile={async file=>{try{const items=fromCsv(await file.text());onChange({...project,materials:[...project.materials,...items]});flash(`Imported ${items.length} inventory rows.`);}catch(error){flash((error as Error).message);}}}/>
      <button className="button" onClick={()=>saveFile('raas-inventory.csv',toCsv(project.materials),'text/csv')}><Icon name="export" size={17}/> CSV</button>
      <button className="button primary" onClick={()=>setEdit(newMaterial(kind,'',uid()))}><Icon name="add" size={17}/> Add {kind==='stick'?'paint stick':kind}</button>
    </div></div>
    <div className="tabs light-tabs">{group.map(item=><button className={item===kind?'active':''} key={item} onClick={()=>setKind(item)}><Icon name={materialIcons[item]} size={16}/>{kinds[item]}</button>)}</div>
    <Card>
      {!!groupRows.length ? <div className="table-scroll"><table><thead><tr><th>Stock item</th><th>Measurement</th><th>Total</th><th>Unavailable</th><th>Held</th><th>Used / cut</th><th>Assigned</th><th>Free</th><th>Needed</th><th>Actions</th></tr></thead>
      <tbody>{groupRows.map(item=><tr key={item.id}><td><b>{item.name}</b><small>{item.evidence}</small></td><td>{item.kind==='connector'?`${item.sockets?.length??0} sockets`:item.length!=null?measure(item.length):item.width!=null?`${measure(item.width)} × ${measure(item.height)}`:'Unknown'}</td>
      <td>{item.total}</td><td>{item.unavailable}</td><td>{item.held}</td><td>{item.consumed}</td><td>{item.assigned}</td><td><b>{item.remaining}</b></td><td className={item.additional?'fail-text':''}>{item.additional||'–'}</td><td><button className="quiet" onClick={()=>setEdit(item)}>Edit</button></td></tr>)}</tbody></table></div> :
      <Empty title={`No ${kinds[kind].toLowerCase()} recorded`} detail="Add physical stock or import a CSV inventory to populate this catalog."/>}
    </Card>
    {kind==='pipe'&&<Card className="cut-panel">
      <div className="section-top"><div><h3>Cutting stock</h3><p>Find cuts from free stock. Confirm each pipe only after it has been cut.</p></div><Toggle label="Allow cutting" checked={project.rules.canCut} onChange={value=>onChange({...project,rules:{...project.rules,canCut:value}})}/></div>
      <div className="grid four"><label className="field"><span>Nominal pipe size</span><input value={source} onChange={e=>setSource(e.target.value)}/></label>
        <Dim label="Saw kerf" value={project.rules.kerf} onChange={v=>patchRule('kerf',v)}/><Dim label="Reusable offcut minimum" value={project.rules.offcut} onChange={v=>patchRule('offcut',v)}/>
        <label className="field"><span>Required cut lengths</span><input value={cuts} onChange={e=>setCuts(e.target.value)} placeholder="12 in, 17.5 in"/></label></div>
      <button className="button" onClick={plan}>Find cut plan</button>{error&&<p className="notice error">{error}</p>}
      {result&&<div className="cut-result"><b>{result.summary}</b>
        {result.bins.map((bin,i)=><p key={i}>{rows.find(item=>item.id===bin.stock)?.name} · {bin.cuts.map(measure).join(' + ')} · {measure(bin.remainder)} remainder · {measure(bin.waste)} waste</p>)}
        <button className="button primary" onClick={savePlan}>Save planned cuts</button></div>}
      {project.cuts.map(cut=><div className="row between item-row" key={cut.id}><div><b>{rows.find(item=>item.id===cut.source)?.name??'Missing stock'}</b><small>{cut.cuts.map(measure).join(' + ')} · {cut.status}</small></div>
        {cut.status==='planned'&&<div className="row"><button className="quiet" onClick={()=>onChange({...project,cuts:project.cuts.filter(item=>item.id!==cut.id)})}>Discard plan</button><button className="button" onClick={()=>confirmCut(cut.id)}>Record physical cut</button></div>}</div>)}
    </Card>}
    {edit&&<MaterialForm key={edit.id} material={edit} onClose={()=>setEdit(null)} onSave={item=>{
      const exists=project.materials.some(current=>current.id===item.id);
      onChange({...project,materials:exists?project.materials.map(current=>current.id===item.id?item:current):[...project.materials,item]});
      setEdit(null);flash('Material saved.');
    }}/>}
  </div>;
}
