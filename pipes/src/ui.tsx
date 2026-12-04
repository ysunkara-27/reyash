import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react';
import { inch, parseMeasurement, type V3 } from './model';

const paths: Record<string,string> = {
  logo:'M12 2 22 7.5v9L12 22 2 16.5v-9L12 2ZM2.5 7.7l9.5 5.5 9.5-5.5M12 13.2v8.3M7.2 5 17 10.5',
  dashboard:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  inventory:'M3 7l9-4 9 4v13H3zM3 7h18M9 11h6',
  builder:'m5 18 4-1 11-11-3-3L6 14l-1 4zM14 6l3 3M4 21h16',
  lab:'M9 3h6m-5 0v6L4.5 18A2 2 0 0 0 6 21h12a2 2 0 0 0 1.5-3L14 9V3M7 15h10',
  staging:'M3 3h18v18H3zM7 7h6v4H7zM11 15h6v3h-6z',
  assembly:'M8 3h8v3H8zM7 5H4v16h16V5h-3M8 11l1 1 2-2m2 1h4m-9 5 1 1 2-2m2 1h4',
  add:'M12 5v14M5 12h14', chevron:'m6 9 6 6 6-6', lock:'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3',
  unlock:'M6 10h12v11H6zM8 10V7a4 4 0 0 1 7.5-2', undo:'M9 4 4 9l5 5M4 9h10a5 5 0 0 1 0 10h-2',
  redo:'m15 4 5 5-5 5m5-5H10a5 5 0 0 0 0 10h2', focus:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  move:'M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3',
  cable:'M4 17 17 4l3 3L7 20z', fitting:'M5 7h9v3h4v4h-4v5h-4v-5H5z',
  panel:'M4 5h16v14H4zM12 5v14', stick:'m5 18 1-4L16 4l4 4-10 10-4 1z',
  tape:'M12 4a8 8 0 1 0 0 16h7v-4h-7a4 4 0 1 1 4-4h4a8 8 0 0 0-8-8z',
  supplement:'M8 8h8l4 12H4zM9 8V5h6v3',
  warning:'m12 3 10 17H2L12 3zm0 6v5m0 3v.5',
  spark:'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2z',
  close:'m6 6 12 12M18 6 6 18', export:'M12 3v13m-5-5 5 5 5-5M5 16v5h14v-5',
  upload:'M12 16V3m-5 5 5-5 5 5M5 16v5h14v-5', check:'m4 12 5 5L20 6',
  clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2',
  dots:'M5 12h.01m6.99 0h.01m6.99 0h.01',
};
export function Icon({name,size=19}:{name:string;size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] ?? paths.supplement} /></svg>;
}
export const materialIcons = { pipe:'cable',connector:'fitting',cardboard:'panel',stick:'stick',tape:'tape',supplement:'supplement' };

export function Dim({ label, value, onChange, signed = false, min = 0, disabled }: {
  label: string; value: number | null | undefined; onChange: (value:number|null)=>void; signed?:boolean; min?:number; disabled?:boolean;
}) {
  const format=(value:number|null|undefined)=>value==null?'':String(Number(inch(value).toFixed(5)));
  const [draft,setDraft]=useState(format(value));
  const [error,setError]=useState('');
  useEffect(()=>{setDraft(format(value));setError('');},[value]);
  function commit() {
    try {
      const parsed=parseMeasurement(draft);
      if (!signed && parsed != null && parsed < min) throw new Error('Enter a nonnegative dimension.');
      if (draft.trim() && draft !== format(value)) onChange(parsed);
      if (!draft.trim() && value != null) onChange(null);
      setError('');
    } catch(error) { setError((error as Error).message); }
  }
  return <label className="field"><span>{label}</span><div className="dim"><input aria-invalid={!!error} value={draft} disabled={disabled}
    onChange={event=>setDraft(event.target.value)} onBlur={commit} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();}}
    placeholder="Unknown" spellCheck={false} /><i>in</i></div>{error && <small className="input-error">{error}</small>}</label>;
}
export function NumberField({label,value,onChange,min,max,step=1,disabled}:{label:string;value:number|null|undefined;onChange:(value:number|null)=>void;min?:number;max?:number;step?:number;disabled?:boolean}) {
  return <label className="field"><span>{label}</span><input type="number" value={value ?? ''} placeholder="Unknown" min={min} max={max} step={step} disabled={disabled}
    onChange={event=>{const v=event.currentTarget.valueAsNumber;if(!Number.isFinite(v))onChange(null);else if((min==null||v>=min)&&(max==null||v<=max))onChange(v);}} /></label>;
}
export function VectorFields({label, value, onChange, angles = false, disabled}: {label:string;value:V3;onChange:(value:V3)=>void;angles?:boolean;disabled?:boolean}) {
  return <fieldset className="vector"><legend>{label}</legend><div className="grid three">
    {(['X','Y','Z'] as const).map((axis,index)=>{
      const patch=(entry:number|null)=>{const copy=[...value] as V3;copy[index]=entry??0;onChange(copy);};
      return angles ? <NumberField key={axis} label={axis} value={value[index]} onChange={patch} disabled={disabled} step={0.1} /> :
        <Dim key={axis} label={axis} value={value[index]} onChange={patch} signed disabled={disabled}/>;
    })}
  </div></fieldset>;
}
export function Toggle({label,checked,onChange,disabled}:{label:string;checked:boolean;onChange:(value:boolean)=>void;disabled?:boolean}) {
  return <label className="toggle"><input type="checkbox" checked={checked} disabled={disabled} onChange={event=>onChange(event.target.checked)} /><span>{label}</span></label>;
}
export function Tri({label,value,onChange}:{label:string;value:boolean|null|undefined;onChange:(value:boolean|null)=>void}) {
  return <label className="field"><span>{label}</span><select value={value==null?'':String(value)} onChange={event=>onChange(event.target.value===''?null:event.target.value==='true')}>
    <option value="">Unknown</option><option value="true">Yes</option><option value="false">No</option>
  </select></label>;
}
export function FilePicker({label, accept, onFile, disabled}: {label:string;accept:string;onFile:(file:File)=>void;disabled?:boolean}) {
  const change=(event:ChangeEvent<HTMLInputElement>)=>{const file=event.target.files?.[0];if(file)onFile(file);event.target.value='';};
  return <label className={`button file-button ${disabled?'disabled':''}`}><Icon name="upload" size={16}/>{label}<input type="file" accept={accept} onChange={change} disabled={disabled} /></label>;
}
export const Card = ({children,className=''}:{children:ReactNode;className?:string}) => <section className={`card ${className}`}>{children}</section>;
export function Empty({title,detail,children}:{title:string;detail:string;children?:ReactNode}) {
  return <div className="empty"><Icon name="logo" size={28}/><strong>{title}</strong><p>{detail}</p>{children}</div>;
}
