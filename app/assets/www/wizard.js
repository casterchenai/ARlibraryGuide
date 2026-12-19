'use strict';
(()=>{
  const canvas=$('trace'),v=$('cam9'),ctx=canvas.getContext('2d');
  let phase='idle',kind='',id='',slot='',pos,cam,serial=0,points=[],frame,body,uploading=false;
  const steps=['左上','右上','右下','左下'];
  const progress=(t,good=false)=>{$('progress9').textContent=t;$('progress9').classList.toggle('good',good);};
  function stopCam(){
    serial++;cam?.getTracks().forEach(t=>t.stop());cam=null;v.srcObject=null;
  }
  function stage(step,title,desc){
    $('home').classList.add('capturing');
    $('wizard').hidden=false;
    $('stage9').textContent=kind==='cover'?'查书 · 封面识别':'现场采集 · 第 '+step+' 步';
    $('step').textContent=title;$('station').textContent=desc;
    for(const k of ['choices','layerChoice','finder','do9','undo9','again9','login9','ask9','aim'])$(k).hidden=true;
    $('prev9').hidden=false;$('prev9').textContent='返回上一步';
    progress('');window.scrollTo(0,0);
  }
  function main(title,fn){
    const b=$('do9');b.hidden=false;b.textContent=title;b.onclick=fn;
  }
  function end(){
    stopCam();phase='idle';body=frame=null;kind='';points=[];
    $('wizard').hidden=true;$('home').classList.remove('capturing');window.captureStation=false;
  }
  window.stopWizard=end;
  function mark(){
    end();resetRoute();startRoute(null);window.captureStation=true;
    $('stage9').textContent='现场采集 · 第 2 步';
    $('step').textContent='标记我的位置';
    $('station').textContent='面向 '+focusId+'，点地图上你脚下的过道。橙点表示站位。';
  }
  $('stand').onclick=mark;
  window.chooseCapture=()=>{
    id=focusId;pos={...station};kind='';phase='choices';
    stage(3,'你要采集什么？','已标记站位 · '+id+'。拍书脊记录一层，或给整柜标四角。');
    $('choices').hidden=false;$('prev9').textContent='修改站位';
  };
  function layer(){
    stopCam();kind='layer';phase='level';
    stage(4,id+' · 选择书架层','站在正面，确保书脊和层板完整入镜。');
    $('layerChoice').hidden=false;
    const select=$('captureLevel');
    select.replaceChildren(...Array.from({length:shelfAt(id).levels},(_,i)=>new Option('第 '+(i+1)+' 层',String(i+1))));
    select.value=String(floorNo);
  }
  $('single').onclick=layer;
  $('startSingle').onclick=()=>{slot='L'+$('captureLevel').value;open();};
  $('four').onclick=()=>{kind='whole';slot='whole';open();};
  $('cover9').onclick=()=>{showTab('home');resetRoute();kind='cover';open();};
  const layerName=()=>id+' 第 '+slot.slice(1)+' 层';
  function snapshot(){
    const scale=Math.min(1,1800/Math.max(v.videoWidth,v.videoHeight));
    if(!v.videoWidth||!v.videoHeight)throw Error();
    frame=document.createElement('canvas');
    canvas.width=frame.width=Math.round(v.videoWidth*scale);
    canvas.height=frame.height=Math.round(v.videoHeight*scale);
    frame.getContext('2d').drawImage(v,0,0,frame.width,frame.height);
    stopCam();v.hidden=true;canvas.hidden=false;$('aim').hidden=true;
    ctx.drawImage(frame,0,0);
  }
  async function open(){
    stopCam();body=null;points=[];phase='opening';
    const seq=serial,whole=kind==='whole',cover=kind==='cover';
    stage(whole?4:5,cover?'拍摄图书封面':whole?id+' · 锚定书柜四角':layerName(),
      cover?'拍清书名、卷册、出版社，避免反光。':whole?'对准单柜，让四个角全部入镜。点左上角锁定画面，再顺时针标点。':'把准星对准这层的中心，锚定后保持手机不动。');
    progress('正在打开相机…');
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});
      if(seq!==serial){stream.getTracks().forEach(t=>t.stop());return;}
      cam=stream;v.srcObject=cam;$('finder').hidden=v.hidden=false;canvas.hidden=true;
      await v.play();if(seq!==serial)return;
      phase='live';$('aim').hidden=cover;$('aim').classList.remove('fixed');
      $('aim').textContent='⊕';progress('避开人脸和借阅信息。');
      if(whole)progress('第 1 / 4 点 · 轻触书柜左上角，锁定同一帧。');
      else if(cover)main('拍摄封面',take);
      else main('准星对准 '+layerName()+' 中心 · 锚定',()=>{
        phase='locked';$('aim').textContent='⊕';$('aim').classList.add('fixed');
        progress('✓ 已锚定中心 · 请保持手机不动，若已移动请重拍。',true);
        $('again9').hidden=false;main('下一步 · 拍摄单层',take);
      });
    }catch{if(seq===serial)cameraError();}
  }
  function cameraError(){
    stopCam();phase='error';$('finder').hidden=true;progress('相机不可用，请允许相机权限并关闭其他相机。');main('重试打开相机',open);
  }
  function draw(cursor){
    ctx.drawImage(frame,0,0);
    const w=canvas.width,h=canvas.height,r=Math.max(5,Math.min(w,h)/95);
    ctx.lineWidth=r*.45;ctx.strokeStyle='#00ffe4';ctx.fillStyle='#104b43';
    ctx.shadowColor='#002421';ctx.shadowBlur=r*.5;
    ctx.setLineDash([r*1.6,r]);ctx.beginPath();
    const path=cursor?[...points,cursor]:points;
    path.forEach((p,i)=>i?ctx.lineTo(p.x*w,p.y*h):ctx.moveTo(p.x*w,p.y*h));
    if(points.length===4)ctx.closePath();ctx.stroke();ctx.setLineDash([]);
    for(const p of points){
      const x=p.x*w,y=p.y*h;
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();ctx.stroke();
      ctx.beginPath();ctx.moveTo(x-r*2,y);ctx.lineTo(x+r*2,y);ctx.moveTo(x,y-r*2);ctx.lineTo(x,y+r*2);ctx.stroke();
    }
  }
  function valid(p){
    let area=0;
    for(let i=0;i<4;i++){
      const a=p[i],b=p[(i+1)%4],c=p[(i+2)%4];
      if((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)<.002)return false;
      area+=a.x*b.y-b.x*a.y;
    }
    return area>=.06&&p[0].y<p[3].y&&p[1].y<p[2].y&&p[0].x<p[1].x&&p[3].x<p[2].x;
  }
  function point(e){
    const rect=e.currentTarget.getBoundingClientRect(),clamp=x=>Math.max(0,Math.min(1,x));
    return {x:clamp((e.clientX-rect.left)/rect.width),y:clamp((e.clientY-rect.top)/rect.height)};
  }
  let time;
  v.onclick=e=>{
    if(kind!=='whole'||phase!=='live')return;
    const p=point(e);
    try{snapshot();}catch{cameraError();return;}
    time=new Date().toISOString();phase='corners';points=[p];cornerStep();
  };
  function cornerStep(){
    $('station').textContent='画面已锁定。按左上、右上、右下、左下顺序轻触四角。';
    draw();$('undo9').hidden=!points.length;$('again9').hidden=false;$('do9').hidden=true;
    progress('第 '+(points.length+1)+' / 4 点 · 点击'+steps[points.length]+'角。第四点自动闭合。');
  }
  canvas.onpointermove=e=>{if(phase==='corners')draw(point(e));};
  canvas.onpointerup=e=>{
    if(phase!=='corners')return;
    points.push(point(e));
    if(points.length===4&&!valid(points)){points.pop();draw();progress('边线交叉或范围过小。请重选左下角，或撤销后重标。');return;}
    if(points.length===4){draw();review();}else cornerStep();
  };
  $('again9').onclick=open;
  $('undo9').onclick=()=>{points.pop();body=null;phase='corners';cornerStep();};
  function take(){
    if(kind==='layer'&&phase!=='locked')return;
    try{snapshot();}catch{cameraError();return;}
    time=new Date().toISOString();points=kind==='cover'?[]:[{x:.5,y:.5}];draw();review();
  }
  function review(){
    phase='review';$('again9').hidden=false;
    if(kind==='cover'){progress('检查封面是否清晰。带入对话后，点发送才会提交。');main('用这张封面查书',discuss);return;}
    $('station').textContent='请确认编号正确、画面清楚且不含个人信息。';
    $('undo9').hidden=kind!=='whole';
    const photo=frame.toDataURL('image/jpeg',.86),overlay=canvas.toDataURL('image/jpeg',.86);
    if(photo.length+overlay.length>6100000||Math.max(photo.length,overlay.length)>3600000){progress('画面太大，请重拍。');$('do9').hidden=true;return;}
    body={shelf:id,slot,station:pos,points:[...points],photo,overlay,capturedAt:time,requestId:crypto.randomUUID(),confirmed:true};
    progress(kind==='whole'?'✓ 四角已闭合 · 请核对单柜编号和四条边。':'✓ 已锚定中心 · 请核对书脊与准星。',true);
    main('确认并上传 '+(kind==='whole'?id+' 整柜':layerName())+' 和锚点',upload);
  }
  function upload(){
    if(!body||uploading)return;
    if(!window.LibraryPortal?.anchorPhoto){progress('请使用新版 APP 上传。');return;}
    uploading=true;phase='upload';$('do9').hidden=$('again9').hidden=$('prev9').hidden=$('undo9').hidden=$('login9').hidden=true;
    progress('正在上传原图、标线图和站位…');
    window.LibraryPortal.anchorPhoto(JSON.stringify(body));
  }
  window.anchorResult=r=>{
    uploading=false;if(phase!=='upload')return;
    if(!r.success||r.requestId!==body.requestId||!/^[a-f0-9]{64}$/.test(r.anchorId)){
      phase='review';$('prev9').hidden=$('again9').hidden=false;
      $('login9').hidden=![401,403].includes(r.http);
      progress(({401:'请登录管理账号，登录返回后再上传。',403:'权限不足或会话过期，请核对管理员账号。',400:'锚点或拍摄时间无效，请核对时间并重拍。',413:'画面过大，请重拍。'})[r.http]||'未收到完整回执。画面已保留，可以重试。');
      main('重试上传',upload);return;
    }
    $('station').textContent='本次采集已完成。可继续采集，或查看 AI 分析。';phase='done';$('prev9').hidden=true;$('ask9').hidden=false;
    progress('✓ '+(kind==='whole'?id:layerName())+' 原图与锚点已保存 · 回执 '+r.anchorId.slice(0,8),true);
    main('选择下一个书柜',()=>{end();resetRoute();if(ready)$('reset').click();window.scrollTo(0,0);});
  };
  $('login9').onclick=()=>window.LibraryPortal.login();
  window.afterLogin=()=>{if(phase==='review'){progress('请点重试上传，服务器将核对权限。');$('login9').hidden=true;}else window.checkLogin();};
  function discuss(){
    const cover=kind==='cover',q=cover?'请辨认封面的《书名》、卷次与作者，给出馆藏检索题名。不清楚请追问，不要猜条码。':
      '请分析 '+id+' '+slot+' 的现场画面。手选站位 '+JSON.stringify(pos)+'，图像归一化锚点 '+JSON.stringify(points)+'。请评估拍摄角度与层位；不能据此推定世界坐标。';
    const seq=serial;
    canvas.toBlob(blob=>{
      if(seq!==serial)return;
      if(!blob){progress('无法生成图片，请重新拍摄。');return;}
      if(window.askPhoto(blob,q,cover?null:id))end();
    },'image/jpeg',.88);
  }
  $('ask9').onclick=discuss;
  function back(){
    if(uploading)return true;
    if(phase==='idle')return false;
    if(kind==='cover'){end();resetRoute();showTab('search');return true;}
    if(phase==='choices'){mark();return true;}
    if(phase==='done'){end();resetRoute();return true;}
    stopCam();if(kind==='layer'&&phase!=='level')layer();else window.chooseCapture();
    return true;
  }
  $('prev9').onclick=back;
  window.wizardBack=back;
  window.wizardBusy=()=>uploading;
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&['live','locked','opening'].includes(phase))cameraError();});
})();
