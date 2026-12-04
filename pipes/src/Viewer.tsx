import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { designBounds, panelPoints, socketGeometry } from './geometry';
import { add, length, measure, mm, scale, sub, type Design, type Kind, type Material, type Part, type V3 } from './model';

export const palette: Record<Kind,string> = {
  cardboard:'#d9af7d', pipe:'#68d9ee', connector:'#5d84f9', stick:'#f1b457', tape:'#ee7b95', supplement:'#9cb5a4',
};
export const views = ['3D','Front','Rear','Left','Right','Top','Exploded'] as const;
export type View = typeof views[number];
type Props = {
  design: Design; materials: Material[]; selected?: string; onSelect?: (id: string) => void;
  onMove?: (id: string, delta: V3) => void; view?: View; opacity?: number; hidden?: Kind[];
  labels?: boolean; edit?: boolean; reset?: number; running?: boolean;
  clearance?: number; onImage?: (image: string) => void;
};
const world = ([x,y,z]: V3) => new THREE.Vector3(x,z,-y);
const positions: Record<View,V3> = { '3D':[1.47,-2.6,1.33], Front:[0,-1,0], Rear:[0,1,0],
  Left:[-1,0,0],Right:[1,0,0],Top:[0,0,1],Exploded:[1.47,-2.6,1.33] };

function canvasFallback(canvas: HTMLCanvasElement, input: Props, select: (id: string) => void) {
  const context = canvas.getContext('2d');
  if (!context) return () => {};
  const { design, materials, hidden = [], view = '3D' } = input;
  let picks: { id:string;x:number;y:number }[] = [];
  const catalog = new Map(materials.map(item => [item.id,item]));
  const model = designBounds(design,materials);
  function draw() {
    if (!context) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width*ratio; canvas.height = height*ratio;
    context.scale(ratio,ratio);
    context.clearRect(0,0,width,height); picks = [];
    if (!model) return;
    const center = scale(add(model.min,model.max),0.5);
    const density = Math.min(width,height)*0.67/Math.max(...model.span,mm(24));
    const project = (p: V3) => {
      const [x,y,z] = sub(p,center);
      const plane = view === 'Front' ? [x,-z] : view === 'Rear' ? [-x,-z] : view === 'Left' ? [-y,-z] : view === 'Right' ? [y,-z] :
        view === 'Top' ? [x,y] : [x+y*0.52,-z+y*0.32-x*0.13];
      return [width/2+plane[0]*density,height/2+plane[1]*density];
    };
    context.lineCap='round'; context.lineJoin='round';
    const gridSpan = Math.max(...model.span,mm(48));
    const step = mm(6), firstX = Math.floor((center[0]-gridSpan)/step)*step, firstY = Math.floor((center[1]-gridSpan)/step)*step;
    context.strokeStyle='#28374d'; context.lineWidth=1;
    for (let x=firstX;x<center[0]+gridSpan;x+=step) {
      const a=project([x,firstY,0]), b=project([x,center[1]+gridSpan,0]);
      context.beginPath();context.moveTo(a[0],a[1]);context.lineTo(b[0],b[1]);context.stroke();
    }
    for (let y=firstY;y<center[1]+gridSpan;y+=step) {
      const a=project([firstX,y,0]), b=project([center[0]+gridSpan,y,0]);
      context.beginPath();context.moveTo(a[0],a[1]);context.lineTo(b[0],b[1]);context.stroke();
    }
    const drawParts = [...design.parts].sort((a,b) => Number(b.kind === 'cardboard')-Number(a.kind === 'cardboard'));
    for (const part of drawParts) {
      if (hidden.includes(part.kind)) continue;
      const item = catalog.get(part.material);
      const offset = view === 'Exploded' ? scale(sub(part.at,center),0.18) : [0,0,0] as V3;
      const mark = (point: V3) => project(add(point,offset));
      const a = mark(part.at), b = part.end ? mark(part.end) : null;
      const color = palette[part.kind];
      context.strokeStyle = input.selected === part.id ? '#ffffff' : color;
      context.fillStyle = color;
      if (part.kind === 'cardboard') {
        const points = panelPoints(part,item).filter((_,i) => i%2 === 0).map(mark);
        if (!points.length) continue;
        context.beginPath(); points.forEach(([x,y],i) => i ? context.lineTo(x,y):context.moveTo(x,y)); context.closePath();
        context.globalAlpha = input.opacity ?? 0.4; context.fill(); context.globalAlpha = 1; context.lineWidth = 1.2; context.stroke();
      } else if (b) {
        context.lineWidth = part.kind === 'stick' ? 5 : 4;
        context.beginPath(); context.moveTo(a[0],a[1]); context.lineTo(b[0],b[1]); context.stroke();
      } else {
        context.beginPath(); context.arc(a[0],a[1],part.kind === 'connector'?5:4,0,Math.PI*2); context.fill();
      }
      const point = b ? [(a[0]+b[0])/2,(a[1]+b[1])/2] : [a[0],a[1]];
      picks.push({ id:part.id,x:point[0],y:point[1] });
      if (input.labels && part.kind !== 'cardboard') {
        context.fillStyle='#142034';context.fillRect(point[0]-13,point[1]-19,27,14);
        context.fillStyle=color;context.font='10px monospace'; context.fillText(part.id,point[0]-9,point[1]-8);
      }
    }
    context.fillStyle='#abbace'; context.font='12px monospace';
    context.fillText(`W ${measure(model.span[0])}    H ${measure(model.span[2])}    D ${measure(model.span[1])}`,20,height-19);
  }
  const click = (event: MouseEvent) => {
    const bounds = canvas.getBoundingClientRect(), x = event.clientX-bounds.left, y = event.clientY-bounds.top;
    const pick = picks.map(item => ({ ...item,distance:Math.hypot(item.x-x,item.y-y) })).sort((a,b) => a.distance-b.distance)[0];
    if (pick && pick.distance < 27) select(pick.id);
  };
  const observer = new ResizeObserver(draw); observer.observe(canvas);
  canvas.addEventListener('click',click);
  draw();
  return () => { observer.disconnect();canvas.removeEventListener('click',click); };
}

export function Viewer(input: Props) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef(input);
  current.current = input;
  const rig = useRef<{ direction:THREE.Vector3;ratio:number;target:V3;zoom:number } | null>(null);
  const lastView = useRef<string>('');
  const [fallback,setFallback] = useState(false);
  const { design, materials, view = '3D', opacity = 0.34, hidden, labels = true, selected, reset, edit } = input;
  const hiddenKey = (hidden ?? []).join(',');
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    if (fallback) {
      const canvas = document.createElement('canvas');element.appendChild(canvas);
      const dispose = canvasFallback(canvas,current.current,id => current.current.onSelect?.(id));
      return () => { dispose();canvas.remove(); };
    }
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias:true,alpha:true,preserveDrawingBuffer:true }); }
    catch { setFallback(true); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
    renderer.setClearColor(0x101827,0);
    const scene = new THREE.Scene();
    const tier = new THREE.Group();scene.add(tier);
    const overlay = document.createElement('canvas');
    overlay.className='viewer-labels';
    element.append(renderer.domElement,overlay);
    const ink = overlay.getContext('2d')!;
    const catalog = new Map(materials.map(item => [item.id,item]));
    const b = designBounds(design,materials);
    const center: V3 = b ? scale(add(b.min,b.max),0.5) : [0,0,mm(28)];
    const span = Math.max(...(b?.span ?? [mm(60)]),mm(24));
    const perspective = view === '3D' || view === 'Exploded';
    const camera = perspective ? new THREE.PerspectiveCamera(39,1,1,span*50) : new THREE.OrthographicCamera(-span,span,span,-span,1,span*50);
    const controls = new OrbitControls(camera,renderer.domElement);
    const token = `${design.id}/${view}/${reset}`;
    const saved = lastView.current === token ? rig.current : null;
    lastView.current = token;
    controls.target.copy(world(saved?.target ?? center));
    camera.zoom = saved?.zoom ?? 1;
    const offset = saved ? saved.direction.clone().multiplyScalar(saved.ratio*span) : world(positions[view]).normalize().multiplyScalar(span*(view==='3D'||view==='Exploded'?2.03:1.9));
    if (view === 'Top' && Math.abs(offset.z) < 1e-5) offset.z = 0.001;
    camera.position.copy(controls.target).add(offset);
    controls.enableDamping=true;controls.dampingFactor=0.12;
    controls.minDistance=span*0.24;controls.maxDistance=span*8;
    controls.enableRotate=perspective;controls.minZoom=0.35;controls.maxZoom=6;
    controls.mouseButtons = { LEFT:THREE.MOUSE.ROTATE,MIDDLE:THREE.MOUSE.DOLLY,RIGHT:THREE.MOUSE.PAN };
    controls.update();
    const fill = new THREE.HemisphereLight(0xe6f5ff,0x627796,2.3);scene.add(fill);
    const key = new THREE.DirectionalLight(0xffffff,2.25); key.position.set(-550,1200,900);scene.add(key);
    const grid = new THREE.GridHelper(mm(280),47,0x455771,0x29374d);
    grid.position.set(center[0],-1,-center[1]);scene.add(grid);
    const origin = new THREE.AxesHelper(mm(8));origin.position.set(center[0]-span*0.53,1,-center[1]+span*0.25);scene.add(origin);
    const labelsAt: { point:THREE.Vector3;id:string;color:string }[] = [];
    const cylinder = (start: THREE.Vector3, end: THREE.Vector3, radius: number, material: THREE.Material, sides = 16) => {
      const line = end.clone().sub(start);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,Math.max(0.01,line.length()),sides),material);
      mesh.position.copy(start).addScaledVector(line,0.5);
      if (line.lengthSq()) mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),line.normalize());
      return mesh;
    };
    for (const part of design.parts) {
      if (hiddenKey.split(',').includes(part.kind)) continue;
      const item = catalog.get(part.material);
      const color = palette[part.kind];
      const painted = new THREE.MeshStandardMaterial({ color,roughness:0.72,metalness:part.kind==='pipe'?0.18:0.02,
        emissive:selected===part.id ? '#376d87' : '#000000', emissiveIntensity:0.66 });
      const set = new THREE.Group();
      set.userData.id = part.id;
      const a=world(part.at), end=part.end?world(part.end):null;
      let label = a.clone();
      if (part.kind === 'cardboard') {
        const mapped = panelPoints(part,item).map(world);
        const front=mapped.filter((_,i)=>i%2===0), back=mapped.filter((_,i)=>i%2===1);
        if (front.length >= 3) {
          const shape = part.outline ?? [[0,0],[item?.width ?? 0,0],[item?.width ?? 0,item?.height ?? 0],[0,item?.height ?? 0]];
          const triangles = THREE.ShapeUtils.triangulateShape(shape.map(([x,z])=>new THREE.Vector2(x,z)),[]);
          const position: number[] = [];
          for (const face of triangles) {
            for (const i of face) position.push(...front[i]);
            for (const i of [...face].reverse()) position.push(...back[i]);
          }
          for (let i=0;i<front.length;i++) {
            const j=(i+1)%front.length;
            for (const point of [front[i],front[j],back[i],front[j],back[j],back[i]]) position.push(...point);
          }
          const geo = new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(position,3));geo.computeVertexNormals();
          painted.transparent=true;painted.opacity=opacity;painted.depthWrite=opacity > 0.8;painted.side=THREE.DoubleSide;
          set.add(new THREE.Mesh(geo,painted));
          const outline = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(front),new THREE.LineBasicMaterial({ color:selected===part.id?'#ffffff':'#d8b687',transparent:true,opacity:0.85 }));
          set.add(outline);
          label = front.reduce((sum,p)=>sum.add(p),new THREE.Vector3()).multiplyScalar(1/front.length);
        } else painted.dispose();
      } else if (end) {
        const radius = Math.max(mm(0.23),(item?.width ?? mm(0.55))/2);
        if (part.kind === 'stick') {
          const axis = end.clone().sub(a);
          const flat = new THREE.Mesh(new THREE.BoxGeometry(item?.width ?? mm(1),Math.max(0.01,axis.length()),item?.thickness ?? mm(0.12)),painted);
          flat.position.copy(a).addScaledVector(axis,0.5);
          flat.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());set.add(flat);
        } else set.add(cylinder(a,end,radius,painted));
        label = a.clone().lerp(end,0.5);
      } else if (part.kind === 'connector') {
        const size = Math.max(mm(0.6),Math.min(...(item?.body ?? [mm(1.5)]))*0.32);
        const core = new THREE.Mesh(new THREE.SphereGeometry(size,16,10),painted);core.position.copy(a);set.add(core);
        for (const socket of item?.sockets ?? []) {
          const geometry = socketGeometry(part,socket);
          if (geometry.mouth) set.add(cylinder(a,world(geometry.mouth),size*0.89,painted));
        }
      } else {
        const marker = new THREE.Mesh(new THREE.BoxGeometry(mm(1.6),mm(1.6),mm(0.36)),painted);
        marker.position.copy(a);set.add(marker);
      }
      if (view === 'Exploded') {
        const offset = world(sub(part.at,center)).multiplyScalar(0.21);
        set.position.add(offset);label.add(offset);
      }
      if (labels && (part.kind !== 'cardboard' || selected === part.id)) labelsAt.push({ point:label,id:part.id,color });
      tier.add(set);
    }
    let width=1,height=1;
    const resize = () => {
      width = Math.max(1,element.clientWidth);height = Math.max(1,element.clientHeight);
      const aspect = width/height;
      if (camera instanceof THREE.PerspectiveCamera) camera.aspect=aspect;
      else {
        const viewSpan=span*0.7/Math.min(1,aspect);
        camera.left=-viewSpan*aspect; camera.right=viewSpan*aspect;
        camera.top=viewSpan; camera.bottom=-viewSpan;
      }
      camera.updateProjectionMatrix();renderer.setSize(width,height);
      const ratio=Math.min(window.devicePixelRatio,2);overlay.width=width*ratio;overlay.height=height*ratio;ink.setTransform(ratio,0,0,ratio,0,0);
    };
    resize();
    const observer=new ResizeObserver(resize);observer.observe(element);
    const ray=new THREE.Raycaster();
    ray.params.Line!.threshold=5;
    const pointer=new THREE.Vector2();
    function intersection(event: PointerEvent) {
      const box=renderer.domElement.getBoundingClientRect();
      pointer.set((event.clientX-box.left)/box.width*2-1,-(event.clientY-box.top)/box.height*2+1);
      ray.setFromCamera(pointer,camera);
      const hits=ray.intersectObjects(tier.children,true);
      const direct=hits.find(hit => {
        let node:THREE.Object3D|null=hit.object;
        while(node && !node.userData.id) node=node.parent;
        return node && design.parts.some(part=>part.id===node!.userData.id && part.kind!=='cardboard');
      }) ?? hits[0];
      let target=direct?.object;
      while (target && !target.userData.id) target=target.parent as THREE.Object3D;
      const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()),direct?.point ?? controls.target);
      return { id:target?.userData.id as string|undefined,point:ray.ray.intersectPlane(plane,new THREE.Vector3()),plane };
    }
    let down:{ x:number;y:number;id?:string;point:THREE.Vector3|null;plane:THREE.Plane }|null=null;
    const press=(event:PointerEvent)=>{
      if (event.button!==0) return;
      const hit=intersection(event);
      down={x:event.clientX,y:event.clientY,...hit};
      if (edit && hit.id) { controls.enabled=false; renderer.domElement.setPointerCapture(event.pointerId); }
    };
    const release=(event:PointerEvent)=>{
      if (!down) return;
      controls.enabled=true;
      const pixels=Math.hypot(event.clientX-down.x,event.clientY-down.y);
      if (pixels < 5 && down.id) current.current.onSelect?.(down.id);
      if (pixels >= 5 && edit && down.id && down.point) {
        intersection(event);
        const point=ray.ray.intersectPlane(down.plane,new THREE.Vector3());
        if (point) {
          point.sub(down.point);
          current.current.onMove?.(down.id,[Math.round(point.x),Math.round(-point.z),Math.round(point.y)]);
          current.current.onSelect?.(down.id);
        }
      }
      down=null;
    };
    const cancel=()=>{controls.enabled=true;down=null;};
    renderer.domElement.addEventListener('pointerdown',press,true);
    renderer.domElement.addEventListener('pointerup',release);
    renderer.domElement.addEventListener('pointercancel',cancel);
    const project=(point:THREE.Vector3)=>{
      const p=point.clone().project(camera);
      return [(1+p.x)*width/2,(1-p.y)*height/2,p.z];
    };
    let frame=0;
    function render() {
      controls.update();renderer.render(scene,camera);
      ink.clearRect(0,0,width,height);
      ink.font='11px ui-monospace, SFMono-Regular, monospace';
      ink.textAlign='center';ink.textBaseline='middle';
      for (const marker of labelsAt) {
        const [x,y,z]=project(marker.point);
        if (z>1||x<18||x>width-18||y<20||y>height-17) continue;
        ink.fillStyle='rgba(17,28,44,.84)';ink.fillRect(x-14,y-17,28,16);
        ink.fillStyle=marker.color;ink.fillText(marker.id,x,y-8.5);
      }
      if (b) {
        ink.textAlign='left';ink.fillStyle='#aabbd1';ink.fillText(`W ${measure(b.span[0])}   H ${measure(b.span[2])}   D ${measure(b.span[1])}`,16,height-18);
        const dimension = (a: V3,b: V3,value: number) => {
          const [x,y]=project(world(a)),[u,v]=project(world(b));
          if (Math.hypot(u-x,v-y)<38) return;
          ink.strokeStyle='rgba(170,187,209,.68)';ink.setLineDash([4,4]);ink.beginPath();ink.moveTo(x,y);ink.lineTo(u,v);ink.stroke();ink.setLineDash([]);
          ink.fillStyle='#142034';ink.fillRect((x+u)/2-24,(y+v)/2-7,48,15);ink.textAlign='center';
          ink.fillStyle='#b4c5d8';ink.fillText(measure(value),(x+u)/2,(y+v)/2+1);
        };
        if (view !== 'Top') dimension([b.min[0]-mm(7),b.min[1],b.min[2]],[b.min[0]-mm(7),b.min[1],b.max[2]],b.span[2]);
        dimension([b.min[0],b.min[1]-mm(5),b.min[2]],[b.max[0],b.min[1]-mm(5),b.min[2]],b.span[0]);
      }
      frame=requestAnimationFrame(render);
    }
    render();
    return ()=>{
      const target=controls.target;
      rig.current={target:[target.x,-target.z,target.y],ratio:camera.position.distanceTo(target)/span,direction:camera.position.clone().sub(target).normalize(),zoom:camera.zoom};
      cancelAnimationFrame(frame);observer.disconnect();controls.dispose();
      scene.traverse(node=>{
        if ('geometry' in node && node.geometry instanceof THREE.BufferGeometry) node.geometry.dispose();
        if ('material' in node && node.material instanceof THREE.Material) node.material.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();overlay.remove();
    };
  },[design,materials,view,opacity,hiddenKey,labels,selected,reset,edit,fallback]);
  function exportImage() {
    const layers=host.current?.querySelectorAll('canvas');
    if (!layers?.length) return;
    const flat=document.createElement('canvas');flat.width=layers[0].width;flat.height=layers[0].height;
    const context=flat.getContext('2d');if (!context) return;
    context.fillStyle='#152033';context.fillRect(0,0,flat.width,flat.height);
    for (const layer of layers) context.drawImage(layer,0,0,flat.width,flat.height);
    input.onImage?.(flat.toDataURL('image/png'));
  }
  return <div className="viewer">
    <div className="viewer-host" ref={host} aria-label={`${view} design canvas`} />
    {input.onImage && <button className="canvas-download icon-button" title="Download diagram PNG" aria-label="Download diagram PNG" onClick={exportImage}>↓</button>}
    {fallback && <small className="fallback-note">Diagram mode</small>}
    {!design.parts.length && <div className="canvas-empty"><span>+</span><b>No components yet</b><p>Choose a material to start laying out this prop.</p></div>}
  </div>;
}
