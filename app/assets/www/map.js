import * as T from './three.module.js';
import {OrbitControls} from './OrbitControls.js';
const holder=document.getElementById('model');
async function init(){
  const {shelves}=await (await fetch('shelves.json')).json();
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(2,devicePixelRatio));
  const canvas=renderer.domElement;holder.append(canvas);
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(38,1,.05,100);
  const controls=new OrbitControls(cam,canvas);
  controls.maxPolarAngle=Math.PI*.47;controls.maxDistance=38;controls.minDistance=1.7;
  scene.add(new T.HemisphereLight(0xfff9ed,0xd6c8ad,2));
  const sun=new T.DirectionalLight(0xfff8ec,2.3);sun.position.set(4,9,5);scene.add(sun);
  const box=new T.BoxGeometry(),mat=new T.MeshLambertMaterial();
  const blocks=new T.InstancedMesh(box,mat,10000),pick=[],tags=[];
  const obj=new T.Object3D(),col=new T.Color();let isolated=false,states={},n=0,selected='A01',level=1;
  const {parts,pillars}=await (await fetch('navigation.json')).json();
  const columns=[],layers=new Map();
  for(const [id,l,x,y,z,width,height,depth,color] of parts){
    obj.position.set(x/1000,y/1000,z/1000);
    obj.scale.set(width/1000,height/1000,depth/1000);obj.updateMatrix();
    blocks.setMatrixAt(n,obj.matrix);blocks.setColorAt(n,col.set(color));
    pick[n++]={id,l,color,matrix:obj.matrix.clone()};
    if(l&&height===22)layers.set(id+'-L'+l,y/1000);
  }
  if(layers.size!==375)throw Error('Incomplete Blender scene');
  blocks.frustumCulled=false;
  for(const [x,y,z,r,h] of pillars){
    const pillar=new T.Mesh(new T.CylinderGeometry(r,r,h,24),new T.MeshLambertMaterial({color:0xffefd3}));
    pillar.position.set(x,y,z);columns.push(pillar);scene.add(pillar);
  }
  const glow=new T.Mesh(box,new T.MeshBasicMaterial({color:0x04ccee,transparent:true,opacity:.57,depthWrite:false}));
  scene.add(glow);
  for(const s of shelves){
    const h=s.height/1000;
    const c=document.createElement('canvas');c.width=160;c.height=72;
    const ctx=c.getContext('2d');ctx.fillStyle='#143c33';ctx.fillRect(0,0,160,72);ctx.fillStyle='#fff5d8';ctx.font='bold 54px sans-serif';ctx.textAlign='center';ctx.fillText(s.id,80,55);
    const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
    const label=new T.Sprite(new T.SpriteMaterial({map:texture,depthTest:false}));label.position.set(s.x,h+.36,s.z);label.scale.set(.94,.423,1);label.userData.id=s.id;tags.push(label);scene.add(label);
  }
  blocks.count=n;scene.add(blocks);blocks.computeBoundingSphere();
  function paint(){
    const used=[];cam.updateMatrixWorld();
    for(const t of tags){
      const v=t.position.clone().project(cam);const x=v.x*canvas.clientWidth/2,y=v.y*canvas.clientHeight/2;
      t.visible=(!isolated||t.userData.id===selected)&&v.z<1&&v.z>0&&(t.userData.id===selected||(cam.position.distanceTo(t.position)<13&&!used.some(([a,b])=>Math.abs(a-x)<45&&Math.abs(b-y)<24)));
      if(t.visible)used.push([x,y]);
    }
    renderer.render(scene,cam);
  }
  function resize(){const w=holder.clientWidth,h=holder.clientHeight;if(!w||!h)return;cam.aspect=w/h;cam.updateProjectionMatrix();renderer.setSize(w,h);paint();}
  const hidden=new T.Matrix4().makeTranslation(0,-200,0);
  let bay='';
  window.addEventListener('goalBay',e=>{bay=e.detail;highlight();paint();});
  function highlight(){
    for(const pillar of columns)pillar.visible=!isolated;
    const s=shelves.find(v=>v.id===selected);
    const y=layers.get(selected+'-L'+level);
    const top=level===1?s.height/1000-.04:layers.get(selected+'-L'+(level-1));
    glow.rotation.y=s.rot*Math.PI/180;
    const half=bay==='左'||bay==='右',shift=half?(bay==='左'?-1:1)*s.width/4000:0;
    glow.position.set(s.x+shift*Math.cos(glow.rotation.y),(top+y)/2,s.z-shift*Math.sin(glow.rotation.y));
    glow.scale.set(s.width/(half?2000:1000),top-y,s.depth/1000+.045);
    for(let i=0;i<n;i++){
      const p=pick[i],state=states[p.id+'-L'+p.l];
      const active=p.id===selected&&p.l===level;
      const color=active&&!half?0x00bde5:state==='pending'?0xf09325:state==='approved'?0x1b9568:p.color;
      blocks.setColorAt(i,col.set(color));
      blocks.setMatrixAt(i,isolated&&p.id!==selected?hidden:p.matrix);
    }
    blocks.instanceColor.needsUpdate=true;blocks.instanceMatrix.needsUpdate=true;
  }
  function overview(){isolated=false;highlight();controls.target.set(1,0,5.5);cam.position.set(1,Math.min(35,Math.max(23,25/cam.aspect)),11);controls.update();paint();}
  function focus(id,num){
    const s=shelves.find(s=>s.id===id);if(!s)return;
    bay='';selected=id;level=num;isolated=true;highlight();const a=s.rot*Math.PI/180;
    controls.target.set(s.x,1.2,s.z);cam.position.set(s.x+3.8*Math.sin(a+.19),2.45,s.z+3.8*Math.cos(a+.19));
    for(const t of tags)t.material.opacity=t.userData.id===selected?1:.68;
    controls.update();paint();
  }
  controls.addEventListener('change',paint);window.addEventListener('resize',resize);
  window.addEventListener('boardChanged',e=>{states=e.detail;highlight();paint();});
  window.addEventListener('shelfChosen',e=>focus(e.detail.id,e.detail.num));
  document.getElementById('reset').onclick=overview;
  const ray=new T.Raycaster();let point;
  canvas.addEventListener('pointerdown',e=>{point=[e.clientX,e.clientY];});
  canvas.addEventListener('pointerup',e=>{
    if(!point||Math.hypot(e.clientX-point[0],e.clientY-point[1])>7)return;
    const r=canvas.getBoundingClientRect();ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),cam);
    if(window.placing||station){
      const point=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3());
      if(point)window.setStation(point.x,point.z);
      return;
    }
    const hit=ray.intersectObjects([blocks,...tags.filter(t=>t.visible)]).find(h=>h.object!==blocks||pick[h.instanceId].id);if(!hit)return;
    const p=hit.object===blocks?pick[hit.instanceId]:hit.object.userData;if(p.id)window.selectShelf(p.id,p.l||1);
  });
  const dot=new T.Mesh(new T.SphereGeometry(.22),new T.MeshBasicMaterial({color:0xe68617}));
  dot.visible=false;scene.add(dot);
  window.addEventListener('stationClear',()=>{dot.visible=false;paint();});
  window.addEventListener('stationSet',e=>{dot.visible=true;dot.position.set(e.detail.x,.22,e.detail.z);paint();});
  canvas.addEventListener('webglcontextlost',()=>window.flatOnly());
  holder.hidden=false;resize();overview();if(focusId!==selected||floorNo!==level)focus(focusId,floorNo);window.dispatchEvent(new Event('mapReady'));
}
init().catch(()=>{window.flatOnly();});
