'use strict';
(()=>{
  const canvas=$('trace'),v=$('cam9'),ctx=canvas.getContext('2d');
  let phase='idle',kind='',id='',slot='',pos,cam,serial=0,points=[],frame,body,uploading=false;
  const steps=['左上','右上','右下','左下'];
  const progress=(t,good=false)=>{$('progress9').textContent=t;$('progress9').classList.toggle('good',good);};
  const probe=document.createElement('canvas'),sample=probe.getContext('2d',{willReadFrequently:true});
  let last=null,loop=0,cursor=null,weak=false,shape='',lens='';
  function immersive(on){
    document.body.classList.toggle('shoot10',on);
    window.LibraryPortal?.immersive?.(on);
    if(!on){cancelAnimationFrame(loop);$('wide10').hidden=true;}
  }
  function resetMarks(){
    points=[];last=null;cursor=null;weak=false;shape='';
  }
  // WebView usually supplies upright video. Correct only unswapped sensor buffers.
  function rotation(){
    const landscape=innerWidth>innerHeight;
    if((v.videoWidth>v.videoHeight)===landscape)return 0;
    return landscape?(screen.orientation?.angle===270?1:-1):1;
  }
  function size(){
    return rotation()?[v.videoHeight,v.videoWidth]:[v.videoWidth,v.videoHeight];
  }
  function oriented(c,w,h){
    const turn=rotation();
    c.save();c.translate(w/2,h/2);c.rotate(turn*Math.PI/2);
    const a=turn?h:w,b=turn?w:h;
    c.drawImage(v,-a/2,-b/2,a,b);c.restore();
  }
  function advance(){
    if(!cam||!v.videoWidth||v.readyState<2)return;
    const [vw,vh]=size(),token=vw+'x'+vh+':'+rotation();
    if(shape&&shape!==token&&points.length){
      resetMarks();progress('画面方向改变，请重新点左上角。');
    }
    shape=token;
    const k=300/Math.max(v.videoWidth,v.videoHeight);
    const w=Math.round(k*vw),h=Math.round(k*vh);
    if(probe.width!==w||probe.height!==h){probe.width=w;probe.height=h;last=null;}
    oriented(sample,w,h);
    const rgba=sample.getImageData(0,0,w,h).data,next=new Uint8Array(w*h);
    for(let i=0;i<next.length;i++)next[i]=rgba[i*4+1];
    if(last&&points.length){
      points=points.map(p=>{
        const tracked=LiveCorners.follow(last,next,w,h,p);
        if(!tracked){weak=true;return p;}
        return tracked;
      });
    }
    last=next;
  }
  function paintLive(){
    if(!cam||kind!=='whole')return;
    if(points.length)advance();
    const [vw,vh]=size();
    if(canvas.width!==vw||canvas.height!==vh){
      canvas.width=vw;canvas.height=vh;fitFrame();
    }
    draw(cursor||(points.length?{x:.5,y:.5}:null));
    if(weak)$('progress9').textContent='跟踪不稳，请核对标点 · 下一点：'+steps[points.length];
    loop=requestAnimationFrame(paintLive);
  }
  async function lensOptions(stream,button,swap){
    button.hidden=true;
    const track=stream.getVideoTracks()[0],range=track.getCapabilities?.().zoom;
    if(range&&range.min<1&&range.max>=1){
      const update=()=>button.textContent=track.getSettings().zoom<1?'恢复 1×':'广角 '+Number(range.min.toFixed(2))+'×';
      update();button.hidden=false;
      button.onclick=async()=>{
        try{
          const before=track.getSettings().zoom??1;
          await track.applyConstraints({advanced:[{zoom:before<1?1:range.min}]});
          if((track.getSettings().zoom??1)===before)await track.applyConstraints({zoom:{exact:before<1?1:range.min}});
          if((track.getSettings().zoom??1)===before)throw Error();
          update();
        }catch{fallback();}
      };return;
    }
    const devices=await navigator.mediaDevices.enumerateDevices().catch(()=>[]);
    if(track.readyState==='ended'||(swap===true&&(cam!==stream||phase!=='live'||points.length)))return;
    const id=track.getSettings().deviceId;
    const list=devices.filter(d=>d.kind==='videoinput'&&d.deviceId&&!/front|user|前置/i.test(d.label)
      &&/back|rear|environment|后置|wide|广角|0[.,][56]x/i.test(d.label));
    const wide=d=>/ultra[ -]?wide|超广角|0[.,][56]x/i.test(d.label);
    list.sort((a,b)=>Number(wide(b))-Number(wide(a)));
    const index=list.findIndex(d=>d.deviceId===id);
    const next=list[(index+1)%list.length];
    button.hidden=false;
    if(next&&next.deviceId!==id&&(id||wide(next))&&list.length>0){
      button.textContent=wide(next)?'切换超广角':'试后摄 '+((index+1)%list.length+1)+' / '+list.length;
      button.onclick=()=>{if(swap===true){lens=next.deviceId;open();}else swap(next.deviceId);};
    }else fallback();
    function fallback(){
      button.textContent='广角帮助';button.hidden=false;
      button.onclick=()=>alert('当前相机接口没有可切换的广角。请用手机自带相机选广角拍摄，再到问排架 → ＋ → 相册导入。实时四角锚定请后退取景，不能用旧图代替。');
    }
  }
  window.videoLens=(stream,swap)=>lensOptions(stream,$('videoWide'),swap);

  function fitFrame(){
    const [w,h]=v.hidden?[canvas.width,canvas.height]:size();
    if(!w||!h)return;
    const scale=Math.min($('finder').clientWidth/w,$('finder').clientHeight/h);
    if(!v.hidden){
      v.style.width=v.videoWidth*scale+'px';v.style.height=v.videoHeight*scale+'px';
      v.style.transform='translate(-50%,-50%) rotate('+rotation()*90+'deg)';
    }
    $('frame10').style.width=w*scale+'px';$('frame10').style.height=h*scale+'px';
  }
  new ResizeObserver(fitFrame).observe($('finder'));
  v.onresize=fitFrame;
  function stopCam(){
    cancelAnimationFrame(loop);
    serial++;cam?.getTracks().forEach(t=>t.stop());cam=null;v.srcObject=null;
  }
  function stage(step,title,desc){
    immersive(false);$('home').classList.add('capturing');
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
    immersive(false);stopCam();phase='idle';body=frame=null;kind='';points=[];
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
    const [vw,vh]=size();
    canvas.width=frame.width=Math.round(vw*scale);
    canvas.height=frame.height=Math.round(vh*scale);
    oriented(frame.getContext('2d'),frame.width,frame.height);
    stopCam();v.hidden=true;canvas.hidden=false;$('aim').hidden=true;
    ctx.drawImage(frame,0,0);fitFrame();
  }
  async function open(){
    stopCam();body=frame=null;resetMarks();phase='opening';$('turn10').hidden=true;
    const seq=serial,whole=kind==='whole',cover=kind==='cover';
    stage(whole?4:5,cover?'拍摄图书封面':whole?id+' · 锚定书柜四角':layerName(),
      cover?'拍清书名、卷册、出版社，避免反光。':whole?'对准单柜，让四个角全部入镜。点左上角开始，顺时针标点。':'把准星对准这层的中心，锚定后保持手机不动。');
    $('name10').textContent=cover?'拍封面':whole?id+' · 四角':layerName();
    progress('正在打开相机…');
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{...(lens?{deviceId:{exact:lens}}:{facingMode:{ideal:'environment'}}),width:{ideal:1920},height:{ideal:1080}},audio:false});
      if(seq!==serial){stream.getTracks().forEach(t=>t.stop());return;}
      cam=stream;v.srcObject=cam;$('finder').hidden=v.hidden=false;canvas.hidden=true;
      await v.play();if(seq!==serial)return;
      immersive(true);fitFrame();lensOptions(cam,$('wide10'),true);
      phase='live';$('aim').hidden=cover;$('aim').classList.remove('fixed');
      $('aim').textContent='⊕';progress('避开人脸和借阅信息。');
      if(whole){
        progress('1 / 4 · 点左上角，保持整柜在画面内');
        canvas.hidden=false;paintLive();
      }
      else if(cover)main('拍摄封面',take);
      else main('准星对准 '+layerName()+' 中心 · 锚定',()=>{
        $('wide10').hidden=true;phase='locked';$('aim').textContent='⊕';$('aim').classList.add('fixed');
        progress('✓ 已锚定中心 · 请保持手机不动，若已移动请重拍。',true);
        $('again9').hidden=false;main('下一步 · 拍摄单层',take);
      });
    }catch{if(seq===serial)cameraError();}
  }
  function cameraError(){
    lens='';immersive(false);stopCam();phase='error';$('finder').hidden=true;progress('相机不可用，请允许相机权限并关闭其他相机。');main('重试打开相机',open);
  }
  function draw(cursor){
    ctx.shadowBlur=0;ctx.clearRect(0,0,canvas.width,canvas.height);
    if(frame)ctx.drawImage(frame,0,0);
    const w=canvas.width,h=canvas.height,r=Math.max(5,Math.min(w,h)/63);
    ctx.lineWidth=r*.52;ctx.strokeStyle='#00ffe4';ctx.fillStyle='#104b43';
    ctx.shadowColor='#002421';ctx.shadowBlur=r*.8;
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
  function cornerStep(){
    $('undo9').hidden=!points.length;$('again9').hidden=!points.length;$('do9').hidden=true;
    $('wide10').hidden=!!points.length;
    if(!points.length){weak=false;last=null;lensOptions(cam,$('wide10'),true);}
    progress((points.length+1)+' / 4 · 点击'+steps[points.length]+'角，保持整柜入镜');
  }
  canvas.onpointerdown=e=>{
    if(kind!=='whole'||phase!=='live'||!e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);cursor=point(e);
  };
  canvas.onpointermove=e=>{
    if(kind==='whole'&&phase==='live'&&e.isPrimary&&e.buttons)cursor=point(e);
  };
  canvas.onpointercancel=()=>{cursor=null;};
  canvas.onpointerup=e=>{
    if(kind!=='whole'||phase!=='live'||!e.isPrimary||!cursor)return;
    cursor=null;advance();points.push(point(e));
    if(points.length<4){cornerStep();return;}
    if(!valid(points)){points.pop();progress('四边交叉或太小，重选左下角或撤销。');return;}
    try{snapshot();}catch{cameraError();return;}
    time=new Date().toISOString();draw();review();
  };
  $('again9').onclick=open;
  $('undo9').onclick=()=>{if(phase==='live'){points.pop();cornerStep();}};
  $('turn10').onclick=()=>{
    if(!frame||phase!=='review')return;
    const next=document.createElement('canvas');
    next.width=frame.height;next.height=frame.width;
    const c=next.getContext('2d');c.translate(next.width,0);c.rotate(Math.PI/2);c.drawImage(frame,0,0);
    frame=next;canvas.width=frame.width;canvas.height=frame.height;
    points=points.map(LiveCorners.rotate);
    if(points.length===4)points.unshift(points.pop());
    draw();fitFrame();review();
  };
  function take(){
    if(kind==='layer'&&phase!=='locked')return;
    try{snapshot();}catch{cameraError();return;}
    time=new Date().toISOString();points=kind==='cover'?[]:[{x:.5,y:.5}];draw();review();
  }
  function review(){
    phase='review';$('again9').hidden=false;$('wide10').hidden=true;$('turn10').hidden=false;
    $('undo9').hidden=true;
    if(kind==='cover'){progress('检查封面是否清晰。带入对话后，点发送才会提交。');main('用这张封面查书',discuss);return;}
    $('station').textContent='请确认编号正确、画面清楚且不含个人信息。';
    if(kind==='whole'&&!valid(points)){body=null;$('do9').hidden=true;progress('角点不正确，请重拍。');return;}
    const photo=frame.toDataURL('image/jpeg',.86),overlay=canvas.toDataURL('image/jpeg',.86);
    if(photo.length+overlay.length>6100000||Math.max(photo.length,overlay.length)>3600000){progress('画面太大，请重拍。');$('do9').hidden=true;return;}
    body={shelf:id,slot,station:pos,points:[...points],photo,overlay,capturedAt:time,requestId:crypto.randomUUID(),confirmed:true};
    progress(kind==='whole'?'✓ 四角已闭合 · 请核对单柜编号和四条边。':'✓ 已锚定中心 · 请核对书脊与准星。',true);
    if(weak)progress('跟踪不稳，请核对四条边。不贴合请重拍。');
    main('确认并上传 '+(kind==='whole'?id+' 整柜':layerName())+' 和锚点',upload);
  }
  function upload(){
    if(!body||uploading)return;
    if(!window.LibraryPortal?.anchorPhoto){progress('请使用新版 APP 上传。');return;}
    $('turn10').hidden=true;uploading=true;phase='upload';$('do9').hidden=$('again9').hidden=$('prev9').hidden=$('undo9').hidden=$('login9').hidden=true;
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
    immersive(false);$('finder').hidden=true;$('station').textContent='本次采集已完成。可继续采集，或查看 AI 分析。';phase='done';$('prev9').hidden=true;$('ask9').hidden=false;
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
  $('close10').onclick=$('prev9').onclick=back;
  window.wizardBack=back;
  window.wizardBusy=()=>uploading;
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&['live','locked','opening'].includes(phase))cameraError();});
})();
