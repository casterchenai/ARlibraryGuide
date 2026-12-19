'use strict';
const doneWhole=new Set(),doneLayers=new Set();
function openCapture(id,level){
  window.LibraryPortal.openCapture(id,level?'L'+level:'whole');
}
window.onLibraryPhotoStatus=result=>{
  const state=$('uploadBaseState');
  if(!Array.isArray(result.photos)){state.textContent=result.error+' · 保留上次状态';return;}
  window.photoReceived=true;doneWhole.clear();doneLayers.clear();
  for(const {shelfId:id,slot} of result.photos){
    if(!/^(A(0[1-9]|[1-3]\\d|40)|B(0[1-9]|1\\d|2[0-7]))$/.test(id))continue;
    if(slot==='whole')doneWhole.add(id);
    else if(/^L[1-6]$/.test(slot)&&!(id[0]==='B'&&slot==='L6'))doneLayers.add(id+'-'+slot);
  }
  state.textContent='已采集整柜 '+doneWhole.size+'/67 · 分层 '+doneLayers.size+'/375';
  showMissing();
};
function showMissing(){
  const s=shelfAt(focusId);if(!s)return;
  $('whole').textContent=(doneWhole.has(focusId)?'已拍 ':'整柜 ')+focusId+' / 四角标定';
  $('layer').textContent=(doneLayers.has(focusId+'-L'+floorNo)?'已拍 ':'上传 ')+focusId+'-L'+floorNo;
}
function initActions(){
  $('photoSync').onclick=()=>window.LibraryPortal.refreshPhotos();
  $('whole').onclick=()=>openCapture(focusId);
  $('layer').onclick=()=>openCapture(focusId,floorNo);

  window.LibraryPortal?.refreshPhotos();
  window.addEventListener('boardChanged',showMissing);
}
initActions();
fetch('photo-status.json').then(r=>r.json()).then(data=>{
  if(doneWhole.size||doneLayers.size||window.photoReceived)return;
  for(const id of data.whole)doneWhole.add(id);
  for(const key of data.layers)doneLayers.add(key);
  $('uploadBaseState').textContent='离线快照 '+data.updatedAt+' · '+doneWhole.size+' 整架 / '+doneLayers.size+' 分层，登录后同步';
  showMissing();
}).catch(()=>{});

let station=null, ready=false;
const rad=Math.PI/180,plan=$('plan');
function showPlan(flat){
  plan.hidden=!flat;$('model').hidden=flat;
  $('planToggle').textContent=flat?'看 3D':'平面图';
  $('hint').textContent=flat?'平面布局 · 点柜选架，橙点为站位':'点架放大 · 拖动旋转 · 双指缩放 · 蓝色为目标层 · 桌柱示意';
  window.dispatchEvent(new Event('resize'));
}
window.flatOnly=()=>{ready=false;showPlan(true);$('hint').textContent='3D 不可用，已切换可点选的全馆平面图';};
window.addEventListener('mapReady',()=>{ready=true;showPlan(false);});
setTimeout(()=>{if(!ready)window.flatOnly();},6500);
$('planToggle').onclick=()=>ready?showPlan(plan.hidden):window.flatOnly();
function inside(x,z,s,pad=0){
  const a=s.rot*rad,dx=x-s.x,dz=z-s.z;
  return Math.abs(dx*Math.cos(a)-dz*Math.sin(a))<=s.width/2000+pad &&
    Math.abs(dx*Math.sin(a)+dz*Math.cos(a))<=s.depth/2000+pad;
}
function clearPoint(x,z){
  return x>=-6&&x<=8&&z>=-1&&z<=12.3&&!shelves.some(s=>inside(x,z,s,.22));
}
function drawPlan(){
  const c=plan.getContext('2d');c.clearRect(0,0,900,840);
  for(const s of shelves){
    c.save();c.translate((s.x+6.5)*60,(s.z+1.5)*60);c.rotate(-s.rot*rad);
    c.fillStyle=focusId===s.id?'#b94a13':s.zone==='A'?'#14594d':'#76513b';
    c.fillRect(-s.width*.03+1,-s.depth*.03+1,s.width*.06-2,s.depth*.06-2);
    if(Math.cos(s.rot*rad)<-.5)c.rotate(Math.PI);
    c.fillStyle='white';c.font='bold 16px sans-serif';c.textAlign='center';c.fillText(s.id,0,6);c.restore();
  }
  if(station){c.fillStyle='#ef8711';c.beginPath();c.arc((station.x+6.5)*60,(station.z+1.5)*60,10,0,7);c.fill();}
}
window.addEventListener('shelfChosen',drawPlan);
plan.onclick=e=>{
  const r=plan.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*15-6.5,z=(e.clientY-r.top)/r.height*14-1.5;
  if(window.placing||station)return setStation(x,z);
  const s=shelves.find(s=>inside(x,z,s));if(s)selectShelf(s.id);
};
let currentRecord=null;
function resetRoute(){
  window.captureStation=false;
  $('stage9').textContent=$('proposed').hidden?'现场采集 · 第 1 步':'拟上架';$('home').classList.toggle('route9',!$('proposed').hidden);
  $('aiCard').hidden=true;
  window.placing=false;station=null;currentRecord=null;
  $('arNote').hidden=$('anchor').hidden=$('cancelStand').hidden=true;
  $('stand').hidden=!$('proposed').hidden;
  $('step').textContent=$('proposed').hidden?'你要站在哪个书柜前面？':'要放在哪一层？';
  $('station').textContent='先点图中的柜子或选择柜号，下一步标记站位，再拍单层或锚定四角。';
  document.querySelector('.destination').hidden=false;
  window.dispatchEvent(new Event('stationClear'));drawPlan();
}
function startRoute(record){
  $('home').classList.add('route9');$('stage9').textContent='找书指引';
  currentRecord=record;window.placing=true;station=null;$('anchor').hidden=$('arNote').hidden=true;window.dispatchEvent(new Event('stationClear'));drawPlan();
  if(ready)$('reset').click();
  $('step').textContent='你站在哪里？';
  $('station').textContent='前往 '+focusId+' · 第 '+floorNo+' 层。点图中你脚下的过道空地。';
  $('stand').hidden=true;$('cancelStand').hidden=false;
  document.querySelector('.destination').hidden=true;
  $('hint').textContent='点空地标记位置，避开柜体';
  window.scrollTo(0,0);
}
$('stand').onclick=()=>startRoute(null);
$('cancelStand').onclick=()=>{resetRoute();showPlan(!plan.hidden);};
function setStation(x,z){
  if(!clearPoint(x,z)){$('station').textContent='离柜体太近，请在过道中重新点选。';return;}
  station={x,z};window.placing=false;drawPlan();
  window.dispatchEvent(new CustomEvent('stationSet',{detail:station}));
  if(window.captureStation){window.chooseCapture();return;}
  $('step').textContent='确认站位';
  $('station').textContent='橙点是你的位置。站在原地，找一个能看清编号的单柜。';
  $('arNote').hidden=$('anchor').hidden=false;$('hint').textContent='点另一处空地可以修正位置';
}
$('staticMode').onclick=()=>{if(station)guide(currentRecord);};
$('privacy').onclick=()=>window.LibraryPortal?.privacy();
$('anchor').onclick=()=>{
  if(!station)return;
  if(window.LibraryPortal?.walk)window.LibraryPortal.walk(focusId,floorNo,station.x,station.z);
  else guide(currentRecord);
};
window.walkFinished=result=>{
  if(result===2&&station)guide(currentRecord);
  else if(result===3){resetRoute();openCapture(focusId);}
  else resetRoute();
};
function nextPoint(s){
  for(const d of [1.4,1,.8,.65]){
    const x=s.x+Math.sin(s.rot*rad)*d,z=s.z+Math.cos(s.rot*rad)*d;
    if(clearPoint(x,z))return {x,z};
  }
}
const bearing=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z)/rad;
const wrap=x=>((x%360)+540)%360-180;
let heading=null,stamp=0,lock=null,timer,source=null;
window.onYaw=angle=>{
  if(tab!=='guide'||($('cal').hidden&&!lock)||!Number.isFinite(angle)||source==='web')return;
  source='native';heading=angle;stamp=Date.now();
};
function orientation(e){
  if(!Number.isFinite(e.alpha)||!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return;
  const b=e.beta*rad,g=e.gamma*rad;
  const east=-Math.sin(g),north=Math.sin(b)*Math.cos(g);
  if(Math.hypot(east,north)<.65)return;
  if(source==="native")return;source="web";heading=Math.atan2(east,north)/rad-e.alpha;stamp=Date.now();
}
function endBearing(){
  window.LibraryPortal?.compass?.(false);stamp=0;source=null;
  $('target').classList.remove('guiding');
  clearInterval(timer);window.removeEventListener('deviceorientation',orientation);lock=heading=null;
}
function beginBearing(r){
  if(!station){$('direction').textContent='尚未定位。返回全景选拍摄点，再对准锚柜。';return;}
  const goal=shelfAt(focusId),next=nextPoint(goal);
  $('cal').hidden=$('cross').hidden=false;$('ref').value='';
  $('direction').textContent='站定，竖持手机。将准星对准可见单柜中央，输入该柜编号。共用标牌不能代替单柜。';
  $('backMap').onclick=()=>{showTab('home');startRoute(r);};
  $('backMap').textContent='重选站位';
  window.LibraryPortal?.compass?.(true);
  window.addEventListener('deviceorientation',orientation);
  $('fix').onclick=()=>{
    const ref=shelfAt(text('ref').toUpperCase());
    if(!ref||!stream){$('direction').textContent='请先打开相机并输入有效单柜号';return;}
    lock={station,ref:ref.id,angle:bearing(station,ref),yaw:Date.now()-stamp<1200?heading:null,at:Date.now()};
    try{
      const history=JSON.parse(localStorage.getItem('stations-v1')||'[]');
      localStorage.setItem('stations-v1',JSON.stringify([...history.slice(-99),lock]));
    }catch{say('本次锚定仅在当前画面有效');}
    const delta=wrap(bearing(station,goal)-lock.angle);
    $('direction').textContent='以 '+ref.id+' 为起点，'+(delta>=0?'右':'左')+'转约 '+Math.round(Math.abs(delta))+'°。仅指方位，不指通行路线。'+
      (next?'下一站建议：'+goal.id+' 正面 ('+next.x.toFixed(1)+', '+next.z.toFixed(1)+') m，先核实过道。':'请人工选择安全过道。')+' 移动后重新选点。';
    $('cal').hidden=true;$('cross').hidden=true;$('arrive').hidden=false;
    $('guideTitle').textContent='前往 '+goal.id+' · 第 '+floorNo+' 层';
    $('arrive').textContent='到柜 · 四角标定';$('arrive').onclick=()=>{stop();endBearing();openCapture(goal.id);};
    clearInterval(timer);
    timer=setInterval(()=>{
      const tracked=lock.yaw!==null&&Date.now()-stamp<1200;
      const diff=wrap(delta-(tracked?wrap(heading-lock.yaw):0));
      $('target').classList.toggle('guiding',tracked);
      $('target').style.setProperty('--angle',diff+'deg');
      $('target').textContent=(tracked?'':'静态参照 · 从 '+ref.id+' ')+(Math.abs(diff)<7?'正前方':(diff<0?'左转 ':'右转 ')+Math.round(Math.abs(diff))+'°');
    },150);
  };
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&tab==='guide'){endBearing();showTab('home');resetRoute();}
});
