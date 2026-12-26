'use strict';
const $=id=>document.getElementById(id), say=t=>$('msg').textContent=t, text=id=>$(id).value.trim();
let db,rows=[],shelves=[],stream,token=0,picture='',busy=false,exported=false;
function update(){
  const box=$('kind').selectedIndex===1,layer=$('kind').selectedIndex===2;
  $('where').hidden=box;$('box').hidden=!box;$('book').hidden=layer;$('scan').hidden=layer;
  $('count').textContent=`03　本机记录 · ${rows.length} 条`;
  const list=$('list');list.textContent='';
  for(const r of [...rows].reverse()){
    const item=document.createElement('details'),head=document.createElement('summary'),tag=document.createElement('b');
    tag.className=r.status||'draft';tag.textContent=({pending:'未核验',approved:'已核验',returned:'已退回'})[r.status]||'待提交';
    head.append(tag,[r.location,r.barcode,r.title,r.volume,r.photo?'有照片':''].filter(Boolean).join(' '));
    item.append(head,[r.kind,r.team,r.pages&&r.pages+' 页',r.note,new Date(r.at).toLocaleString(),r.reason&&'退回原因：'+r.reason].filter(Boolean).join(' · '));
    if(r.photo){const img=new Image();img.alt='补录照片';item.ontoggle=()=>{if(item.open)img.src=r.photo;else img.removeAttribute('src');};item.append(img);}
    list.append(item);
  }
  $('submit').disabled=busy||!rows.some(r=>!r.status);
  $('refresh').disabled=busy||!rows.some(r=>r.status==='pending');
  $('save').disabled=busy||!db||!shelves.length;
  $('export').disabled=busy||!rows.length;
  $('undo').disabled=busy||!rows.length||!!rows[rows.length-1].status;
  $('clear').disabled=!exported||busy||!rows.length;
  $('discardDraft').hidden=$('photo').hidden=!picture;
}
function levels(){
  $('level').length=0;const shelf=shelves[$('shelf').selectedIndex];
  for(let i=1;i<=shelf.levels;i++) $('level').add(new Option('第 '+i+' 层','L'+i));
}
$('shelf').onchange=levels;$('kind').onchange=update;
async function init(){
  shelves=(await (await fetch('shelves.json')).json()).shelves;
  for(const s of shelves) $('shelf').add(new Option(s.id,s.id));levels();
  const open=indexedDB.open('student-v1',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('data');
  open.onerror=()=>say('本机存储不可用，请联系管理员');
  open.onsuccess=()=>{
    const read=open.result.transaction('data').objectStore('data').get('batch');
    read.onerror=()=>say('读取失败，请勿清除数据');
    read.onsuccess=()=>{
      db=open.result;rows=read.result||[];
      if(rows.length) $('team').value=rows[0].team;
      update();
    };
  };
}
init().catch(()=>say('加载失败，请联系管理员'));
function store(next,done){
  busy=true;update();const tx=db.transaction('data','readwrite');
  tx.oncomplete=()=>{rows=next;busy=false;exported=false;done();update();};
  tx.onabort=()=>{busy=false;update();say('保存失败，请检查手机可用空间');};
  tx.objectStore('data').put(next,'batch');
}
const video=$('video');
function stop(){
  token++;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;
  video.hidden=$('stop').hidden=true;$('shoot').textContent='开相机拍照';
}
$('stop').onclick=()=>{stop();say('已取消相机');};document.addEventListener('visibilitychange',()=>{if(document.hidden) stop();});
function frame(){
  const c=document.createElement('canvas'),s=Math.min(1,1800/Math.max(video.videoWidth,video.videoHeight));
  c.width=video.videoWidth*s;c.height=video.videoHeight*s;c.getContext('2d').drawImage(video,0,0,c.width,c.height);return c;
}
async function start(scan,find=false,isbn=false){
  stop();const id=token;
  try{
    const result=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920}},audio:false});
    if(token!==id){result.getTracks().forEach(t=>t.stop());return;}
    stream=result;video.srcObject=stream;video.hidden=$('stop').hidden=false;await video.play();
    if(id!==token)return;
    $('shoot').textContent='拍下照片';say(isbn?'请对准 ISBN':find?'对准馆藏一维条码，避开 ISBN':scan?'对准馆藏条码，避开 ISBN':'请对焦清楚后拍下照片');
    if(!scan)return;
    const reader=new ZXing.MultiFormatReader();
    const formats=['CODE_128','CODE_39','CODE_93','ITF','CODABAR','EAN_8','EAN_13'].map(k=>ZXing.BarcodeFormat[k]);
    const hints=new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS,formats]]);
    for(let n=0;n<60&&token===id;n++){
      try{
        const c=frame(),w=c.width,h=c.height,rgba=c.getContext('2d').getImageData(0,0,w,h).data;
        const gray=new Uint8ClampedArray(w*h);
        for(let j=0;j<gray.length;j++)gray[j]=(rgba[4*j]+2*rgba[4*j+1]+rgba[4*j+2])>>2;
        const result=reader.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.RGBLuminanceSource(gray,w,h))),hints);
        if(!formats.includes(result.getBarcodeFormat()))continue;
        const code=result.getText();
        if(/^97[89]\d{10}$/.test(code)){
          if(isbn){stop();lookupCode(code);return;}
          if(find&&byCode.has(code)){
            stop();
            if(confirm('条码与 ISBN 格式重合。请核对这是馆内自编标签而非封底 ISBN：'+code))lookupCode(code,true);
            else showTab('search');
            return;
          }
          say('疑似 ISBN，请改扫馆内一维标签');continue;
        }
        if(!isbn&&/^\d{4,40}$/.test(code)){
          if(find){stop();lookupCode(code);return;}
          $('barcode').value=code;fillTitle();stop();say('已识别 '+code+'，请与标签核对');return;
        }
      }catch{}
      await new Promise(r=>setTimeout(r,190));
    }
    if(id===token){stop();say('未读到馆藏码，请手填');}
  }catch{if(id===token){stop();say('请允许相机权限，或手填资料');}}
}
$('scan').onclick=()=>start(true);
$('shoot').onclick=()=>{
  if(!stream)return start(false);
  if(!video.videoWidth)return;
  const canvas=frame();for(const q of [0.83,0.65,0.45,0.3]){picture=canvas.toDataURL('image/jpeg',q);if(picture.length<=850000)break;};$('photo').src=picture;stop();update();say('照片已拍，请核对位置后保存');
};
$('discardDraft').onclick=()=>{picture='';update();};
$('save').onclick=()=>{
  const layer=$('kind').selectedIndex===2,box=$('kind').selectedIndex===1;
  const row={id:Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join(""),team:text('team')||'志愿者',kind:text('kind'),location:box?text('box'):text('shelf')+'-'+text('level'),barcode:layer?'':text('barcode'),title:layer?'':text('title'),volume:layer?'':text('volume'),pages:layer?'':text('pages'),note:text('note'),photo:picture,at:new Date().toISOString()};
  if(!row.team||!row.location)return say('请填位置');
  if(rows.length&&row.team!==rows[0].team)return say('请勿混用不同小组编号');
  if(layer&&!picture)return say('层照必须拍照');
  if(!layer&&!row.title&&!row.barcode)return say('请扫馆藏码或填写书名');
  if(row.pages&&!$('pages').checkValidity())return say('请核实页数');
  if(row.barcode&&!/^[0-9]{1,40}$/.test(row.barcode))return say('请核实条码格式');
  if(row.pages&&!/^[1-9][0-9]{0,4}$/.test(row.pages))return say('请核实页数');
  if(picture.length>850000)return say('照片太大，请重新拍照');
  if(row.barcode&&/^97[89]\d{10}$/.test(row.barcode))return say('疑似 ISBN，请核对馆藏码');
  if(row.barcode&&rows.some(r=>r.barcode===row.barcode&&r.status!=='returned'))return say('本批已登记此条码，请勿重复');
  const next=[...rows,row];
  if(next.length>500||new Blob([JSON.stringify(next)]).size>10000000)return say('本批已满，请先提交、备份并分批清空');
  stop();store(next,()=>{picture='';$('pages').placeholder='页数';for(const id of ['barcode','title','pages','volume','note'])$(id).value='';showTab('records');say('本机已保存 '+row.location+' · '+(row.barcode||row.title||row.kind));});
};
$('undo').onclick=()=>{if(confirm('撤回最后一条登记？'))store(rows.slice(0,-1),()=>say('已撤回'));};
$('clear').onclick=()=>{if(confirm('清空会丢失未提交资料和查询审核结果的凭证，不影响服务器记录。确认清空？'))store([],()=>say('已清空本批'));};
$('export').onclick=()=>{stop();busy=true;update();StudentExport.save(JSON.stringify({schema:'shelf.student.v1',rows:rows.map(payload)}));};
window.exportDone=ok=>{busy=false;exported=ok;update();say(ok?'已导出备份，不含查询凭证，导出不等于提交':'未导出成功，资料仍保留在本机');};
function payload(r){
  const {receipt,status,reason,shared,...data}=r;return data;
}
async function sync(refresh){
  if(busy)return;
  const targets=rows.filter(r=>refresh?r.status==='pending':!r.status);
  if(!targets.length)return;
  if(targets.some(r=>!r.receipt)){
    for(const r of targets)if(!r.receipt)r.receipt=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
    return store(rows,()=>sync(refresh));
  }
  busy=true;update();let n=0,problem='';
  for(const r of targets){
    say(`${refresh?'刷新':'提交'}中 ${n+1}/${targets.length}`);
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
    try{
      const res=await fetch('https://gddaoist.org.cn/api/student-intake',{method:'POST',credentials:'omit',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,receipt:r.receipt,share:refresh?undefined:true,row:refresh?undefined:payload(r)})});
      if(!res.ok){problem=res.status===429?'操作频繁，请稍后重试':res.status===400?'请检查 '+r.location+' 的资料':'服务繁忙，请重试';break;}
      const data=await res.json();if(!['pending','approved','returned'].includes(data.status))throw Error();
      if(!refresh){r.shared=true;shared.push({...payload(r),status:data.status,photo:'',note:''});}r.status=data.status;r.reason=data.reason||'';n++;
    }catch{problem='连接失败，请联网重试';break;}finally{clearTimeout(timer);}
  }
  store(rows,()=>{syncBoard();say(`${refresh?'已刷新':'已收件'} ${n}/${targets.length} 条。${problem}`);});
}
$('submit').onclick=()=>sync(false);
$('refresh').onclick=()=>sync(true);
