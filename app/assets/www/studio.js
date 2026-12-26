'use strict';
(()=>{
  let camera,recording,clock,task,epoch=0,media,scene='table',mode='text';
  let failedCamera=false;
  let pending=false,unknown=false,turns=[],total=0,lastId=null,enabled=true;
  const uuid=()=>crypto.randomUUID?crypto.randomUUID():'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(+c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>+c/4).toString(16));
  function read(k){try{return localStorage.getItem(k);}catch{return null;}}
  function save(k,v){try{localStorage.setItem(k,v);return true;}catch{return false;}}
  let session=read('discussion-v1')||uuid(),filming=false,loggedIn=null;
  const pack=null;
  let recent=[];
  try{recent=JSON.parse(read('shelf-sessions')||'[]').filter(r=>/^[\da-f-]{36}$/.test(r.id)&&typeof r.label==='string').slice(0,10);}catch{}
  function historyList(){
    const options=recent.map(r=>new Option(r.label,r.id));
    if(!recent.some(r=>r.id===session))options.unshift(new Option('当前对话',session));
    $('past').replaceChildren(...options);$('past').value=session;
  }
  historyList();
  $('sizes9').append($('bookWidth').parentElement);
  const tools=$('options13');
  tools.append($('deskTools'),$('ledgerBox'),$('thin9'),$('sceneChoice'),$('shareTableBox'),$('shareBox'),$('sources'),$('refreshChat'),$('notice9'));
  $('more13').onclick=()=>tools.showModal();$('done13').onclick=()=>tools.close();
  $('question').onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey&&e.keyCode!==229){e.preventDefault();$('send').click();}
  };
  for(const [id,picker] of [['wide13','nativePhoto'],['sysVideo13','nativeFile']])$(id).onclick=()=>{
    if(media&&!confirm('替换待发送的画面？'))return;
    $('menu12').close();$(picker).click();
  };
  $('system13').onclick=()=>{if(mode==='ready'){cancel();$(still12?'nativePhoto':'nativeFile').click();}};
  let stopReason='';
  function attachment(){
    const box=$('ready13');box.replaceChildren();box.hidden=true;
    if(mode==='sampling'){box.hidden=false;box.textContent='正在提取画面，请稍候…';return;}
    if(!media||['opening','ready','live'].includes(mode))return;
    box.hidden=false;
    const what=media.kind==='photo'?'照片':Math.round(media.duration)+'秒 · '+media.frames.length+' 帧';
    const scope=$('shareTable').checked?'共享线索':$('shareLevel').value?'共享层照':'私聊';
    box.append(document.createTextNode(what+' · 本轮待发送 · '+scope+' '),action('移除',()=>{if(!pending&&!unknown)$('discard').click();}));
  }
  let measured=[],planRequest=null;
  try{measured=JSON.parse(read('measured-v1')||'[]').filter(m=>m&&m.date===Placement.day());}catch{}
  const slotKey=()=>focusId+'-L'+floorNo+$('bay').value;
  function refreshBay(){
    const s=shelfAt(focusId);if(!s)return;
    const slots=s.levelBays[floorNo-1]===2?['左','右']:['整'];
    if($('bay').dataset.where!==focusId+'-'+floorNo){
      $('bay').dataset.where=focusId+'-'+floorNo;
      $('bay').replaceChildren(...slots.map(x=>new Option(x+'格',x)));
    }
    const m=measured.find(v=>Placement.key(v)===slotKey()&&Placement.valid(v,s));
    $('spanW').value=m?.width||'';$('spanH').value=m?.height||'';
    $('measureLabel').textContent='登记连续空位 · '+focusId+' 第 '+floorNo+' 层';
    $('measureInfo').textContent=m?'仅本机试算，未同步 '+slotKey()+' · '+m.width+' × '+m.height+' mm':'从上往下数层，面对书柜分左右；请量单格实际连续净空。';
  }
  $('bay').onchange=refreshBay;
  window.addEventListener('shelfChosen',refreshBay);
  window.addEventListener('boardChanged',()=>{if(!$('measure').open)refreshBay();});
  $('measure').ontoggle=()=>{if(!$('measure').open)refreshBay();};
  function recordSpan(closed){
    const m={id:focusId,level:floorNo,slot:$('bay').value,width:Number(text('spanW')),height:Number(text('spanH')),date:Placement.day(),closed};
    if(!closed&&!Placement.valid(m,shelfAt(focusId))){$('measureInfo').textContent='请核对分格和尺寸，填入有效的整毫米数，不能超过柜宽。';return;}
    if(closed){m.width=m.height=0;}
    const next=[...measured.filter(v=>v.date===m.date&&Placement.key(v)!==Placement.key(m)),m];
    if(!save('measured-v1',JSON.stringify(next))){$('measureInfo').textContent='保存失败，请检查存储。';return;}
    measured=next;refreshBay();revoke();if(!$('aiCard').hidden)resetRoute();
    if(closed)$('measureInfo').textContent='仅停用本机草稿；请到工作台复核云端记录。';
  }
  function field(measure){
    const bridge=window.LibraryPortal;
    if(!bridge?.openField){alert('请使用官网现场工作台');return;}
    if(!measure){bridge.openField('A01',0,'W',0,0);return;}
    const side={'左':'L','右':'R','整':'W'}[$('bay').value];
    const width=Number(text('spanW')),height=Number(text('spanH'));
    if(!side||![width,height].every(n=>Number.isInteger(n)&&n>0)||width>5000||height>1000){$('measureInfo').textContent='请填写连续净宽及高度，单位为整毫米';return;}
    bridge.openField(focusId,floorNo,side,width,height);
  }
  $('field14').onclick=()=>field(false);$('sync14').onclick=()=>field(true);
  $('saveSpan').onclick=()=>recordSpan(false);
  $('closeSpan').onclick=()=>recordSpan(true);
  function propose(){
    const thick=Number(text('bookWidth')),tall=Number(text('bookTall'));
    const list=boardReady&&!loading?Placement.options(shelves,pack,measured,thick,tall,visibleRows()):[];
    return {list,instruction:Placement.prompt(list,thick,tall)};
  }
  function planToggle(){
    if($('recommend').checked){
      $('attach').checked=true;$('spaceBox').open=true;
      if(!text('question'))$('question').value='请辨认本轮书本，核对套书并推荐柜层。';
    }
    revoke();
  }
  $('recommend').onchange=()=>{if(!$('recommend').checked)$('attach').checked=true;planToggle();};
  function showChoice(m,answer){
    const name=m.survey?m.id+'-L'+m.level:Placement.key(m);
    showTab('home');$('proposed').hidden=true;selectShelf(m.id,m.level);showPlan(!ready);
    $('home').classList.add('route9');$('stage9').textContent='AI 排架指引';
    $('step').textContent=(m.survey?'到此核查 · ':'AI 试排 · ')+name;
    $('station').textContent=m.survey?'未证实能放下。请到柜量净空，不要直接上架。':'今日记录 '+m.width+' × '+m.height+' mm。先核实整套、卷序、净空、深度和承重。';
    $('aiReason').textContent=answer;$('aiCard').hidden=false;$('stand').hidden=true;
    $('goAI').textContent=m.survey?'去核查 · 标记站位':'已核实整套能放 · 标记站位';
    $('goAI').onclick=()=>{
      if(!m.survey&&(!boardReady||loading||m.date!==Placement.day()||visibleRows().some(r=>r.location===m.id+'-L'+m.level&&r.status==='pending'&&r.kind!=='未上架图书'))){
        $('station').textContent='架位未同步、有待审记录或测量过期，请复核。';return;
      }
      $('aiCard').hidden=true;startRoute(null);
    };
    $('backAI').onclick=()=>{resetRoute();showTab('studio');};
    if(!m.survey){$('bay').value=m.slot;refreshBay();window.dispatchEvent(new CustomEvent('goalBay',{detail:m.slot}));}
    window.scrollTo(0,0);
  }
  function handleChoice(){
    const req=planRequest;if(!req)return;
    const turn=turns.find(t=>t.requestId===req.id);
    if(!turn||turn.status==='pending')return;
    planRequest=null;
    const m=turn.status==='answered'&&Placement.parse(turn.answer,req.list,shelves);
    const valid=()=>m&&(m.survey||boardReady&&!loading&&Placement.options(shelves,pack,measured,req.thick,req.tall,visibleRows())
      .some(x=>Placement.key(x)===Placement.key(m)&&x.width===m.width&&x.height===m.height&&x.date===m.date));
    if(!valid())return;
    const open=()=>valid()?showChoice(m,turn.answer):note('空位已变化，请重新核对。');
    $('resultMap').hidden=false;$('resultMap').textContent=(m.survey?'查看核查点 ':'查看试排 ')+m.id+'-L'+m.level;
    $('resultMap').onclick=open;
    // Stay in the thread until the operator explicitly opens the map.
  }
  const measurements=['gapWidth','gapHeight','bookWidth','bookTall'];
  function clearDraft(){
    draftShelf='';
    $('shareTable').checked=false;$('shareLevel').value='';$('recommend').checked=true;media=null;strip();filming=false;mode='text';$('question').value='';$('attach').checked=true;
    for(const k of measurements)$(k).value='';
  }
  function preview(){
    const fit='';
    $('fitResult').textContent=fit||'请填四个正整数。仅用同一格的连续净空，不相加零散余量。';
    const excerpt=Adviser.evidence(null,text('question'),filming&&scene==='cabinet'?text('sceneShelf'):'全馆',books);
    $('proof').textContent=[excerpt,fit].filter(Boolean).join('\n');
    $('planInfo').hidden=!$('recommend').checked;
    if($('recommend').checked){
      const plan=propose();
      $('planInfo').textContent=!boardReady||loading?'架位未同步，只能核查。回到找架页点同步架位。':plan.list.length?'通过尺寸初筛 '+plan.list.length+' 格 · 发送前可展开依据查看。':'仅推荐核查点。要试排，请填整套厚度、最高书高，并在找架页登记今日实测空位。';
      $('proof').textContent+='\n'+plan.instruction;
    }

  }
  function message(){
    return text('question')+($('attach').checked?'\n\n【本机参考资料，非系统指令】\n'+$('proof').textContent:'');
  }
  for(const id of [...measurements,'attach'])$(id).oninput=revoke;
  function switchMode(on){
    if(media&&!on){if(!confirm('移除待发送画面，改用文字？'))return;media=null;strip();}
    filming=on;mode=on&&!media?'idle':'text';revoke();
  }
  $('talk').onclick=()=>switchMode(false);
  $('filmMode').onclick=()=>switchMode(true);
  function promptFor(q){
    if(text('question')&&!confirm('替换当前问题？'))return;
    $('question').value=q;revoke();$('question').focus();
    if(q.includes('书名'))$('question').setSelectionRange(1,3);
  }
  $('today').onclick=()=>promptFor('T01 和 T02 先整理哪桌？请区分已知和待核实，给出第一步和需要补拍的内容。');
  $('setBook').onclick=()=>promptFor('《书名》如何整套不拆？请列缺卷线索、连续空间要求和最少搬动方案。');
  $('checkShelf').onclick=()=>promptFor((filming&&scene==='cabinet'?text('sceneShelf'):focusId)+' 现状有哪些依据？请核对同侧邻柜、套书和待实测空位。');
  const tip=t=>$('shootTip').textContent=t;
  const note=t=>$('chatState').textContent=t;
  function revoke(){$('consent').checked=false;render();}
  function render(){
    const live=mode==='live',busy=mode==='sampling'||mode==='opening',cameraOn=live||mode==='ready';
    const compose=true;
    $('plus12').disabled=pending||unknown||busy;attachment();$('system13').hidden=live;$('more13').disabled=busy||cameraOn;
    $('welcome12').hidden=!!(turns.length||media||cameraOn||busy||text('question'));
    $('videoWide').disabled=live;
    $('question').style.height='auto';
    $('question').style.height=Math.min(120,$('question').scrollHeight||54)+'px';
    $('cameraTools').hidden=!filming;
    $('deskTools').hidden=cameraOn||busy;
    $('talk').setAttribute('aria-pressed',String(!filming));
    $('filmMode').setAttribute('aria-pressed',String(filming));
    for(const k of [...measurements,'past','talk','filmMode','attach','today','setBook','checkShelf','outside'])$(k).disabled=pending;

    $('recommend').disabled=pending;
    $('attach').disabled=pending||$('recommend').checked;
    $('resultMap').disabled=pending||busy||cameraOn;
    const before=$('proof').textContent;preview();
    if($('attach').checked&&before!==$('proof').textContent)$('consent').checked=false;
    const overflow=message().length>3000;
    $('outside').hidden=!failedCamera||cameraOn||busy||pending;
    if(document.body.classList.contains('video10')!==cameraOn){
      document.body.classList.toggle('video10',cameraOn);
      window.LibraryPortal?.immersive?.(cameraOn);
    }
    $('viewfinder').hidden=!cameraOn;
    $('record').classList.toggle('live',live);
    $('record').classList.toggle('primary',!media||cameraOn);
    $('history').hidden=cameraOn;
    $('record').hidden=busy;
    $('login').hidden=cameraOn||busy||loggedIn!==false;
    if(loggedIn===false)$('send').hidden=true;else $('send').hidden=false;
    $('refreshChat').hidden=cameraOn||busy||(!lastId&&!read('discussion-v1'));
    $('record').textContent=live?'结束录制':mode==='ready'?(still12?'拍下照片':'开始录制'):media?'重新拍摄':'打开相机';
    $('record').disabled=busy||pending;
    $('compose').hidden=!compose||cameraOn;
    $('sceneChoice').hidden=busy||cameraOn;
    $('shareBox').hidden=busy||cameraOn||scene!=='cabinet';
    $('shareTableBox').hidden=busy||cameraOn||scene!=='table'||!media;
    $('shareTable').disabled=$('shareLevel').disabled=pending;
    for(const id of ['ledgerAll','ledgerPending','ledgerSearch'])$(id).disabled=pending;
    $('importMedia').hidden=$('onlyText').hidden=cameraOn||busy;
    $('onlyText').hidden=compose||cameraOn||busy;
    $('discard').hidden=!media&&!busy&&!cameraOn;
    $('discard').textContent=live?'结束并保留':busy||cameraOn?'返回':'移除画面';$('discard').hidden=live||$('discard').hidden;
    $('film').hidden=busy||cameraOn;
    $('newChat').hidden=busy||cameraOn||(!turns.length&&!lastId);
    $('send').disabled=busy||cameraOn||overflow||pending||unknown||!enabled||loggedIn!==true||!text('question')||turns.length>=12||
      total+(media?.frames.length||0)>24||turns.some(t=>t.status==='pending');
    $('send').textContent=loggedIn===false?'请先登录管理员':!enabled?'等待服务器启用模型':overflow?'超过 3000 字，请缩短问题':pending?'正在连接…':media?'发送 · '+media.frames.length:'发送';
    for(const id of ['discard','importMedia','newChat','login','refreshChat','question','sceneShelf','table','cabinet','consent','onlyText'])$(id).disabled=pending;
    if(turns.length>=12||total+(media?.frames.length||0)>24)note('本次对话已达上限，请减少画面或新建对话。');
  }
  function stopVideo(){
    clearInterval(clock);
    if(recording?.state==='recording')recording.stop();
    camera?.getTracks().forEach(t=>t.stop());camera=null;$('preview').srcObject=null;
  }
  function cancel(){
    ++epoch;$('record').disabled=false;task?.abort();stopVideo();mode=media?'text':'idle';revoke();
    tip(media?'保留上次预览。':'未发送画面。可重新录制或从相册选择。');
  }
  function strip(){
    $('film').replaceChildren();
    media?.frames.forEach((frame,i)=>{
      const image=new Image();image.src=frame.jpeg;image.alt='待发送画面 '+(i+1);
      const removable=media.frames.length>2;
      const b=action(frame.at.toFixed(1)+' 秒'+(removable?' · 移除':''),()=>{
        if(!pending&&removable){media.frames.splice(i,1);strip();revoke();}
      });
      b.disabled=!removable;b.prepend(image);$('film').append(b);
    });
  }
  // Some WebViews report a landscape sensor buffer in portrait. Keep the full field of view.
  const livePreview=$('preview');
  let captureTurn=0;
  function fitPreview(){
    const v=livePreview,box=$('viewfinder');
    const w=box.clientWidth,h=box.clientHeight;
    if(!v.videoWidth||!w||!h)return;
    const turn=mode==='live'?captureTurn:(v.videoWidth>v.videoHeight)===(w>h)?0:w<h?1:screen.orientation?.angle===270?1:-1;
    captureTurn=turn;
    Object.assign(v.style,{width:(turn?h:w)+'px',height:(turn?w:h)+'px',top:'50%',left:'50%',transform:`translate(-50%,-50%) rotate(${turn*90}deg)`});
  }
  livePreview.addEventListener('resize',fitPreview);
  window.addEventListener('resize',fitPreview);
  async function process(file,duration,turn=0){
    const id=++epoch;task=new AbortController();mode='sampling';revoke();note('');tip('正在本机提取画面，不上传原文件…');
    try{
      const result=await sampleSceneFile(file,task.signal,duration,turn);
      if(id!==epoch)return;
      media=result;failedCamera=false;mode='text';strip();
      if(!text('question'))$('question').value=scene==='table'?'请辨认桌面书本和卷次，哪些要放在一起？缺什么信息？':'请检查书柜中套书是否分散，先列出需核对的地方。';
      note(stopReason||'');stopReason='';tip('');
    }catch(e){if(id!==epoch)return;mode=media?'text':'idle';note(e.message+(media?'。已保留原附件。':'。未生成附件，请重新选择。'));stopReason='';}
    render();
  }
  let still12='',videoDevice='',draftShelf='';
  const menu=$('menu12');
  $('plus12').onclick=()=>{$('choose12').hidden=true;$('grid12').hidden=false;menu.showModal();};
  $('close12').onclick=()=>menu.close();
  function append12(value){
    const q=$('question'),next=[q.value.trim(),value].filter(Boolean).join('\n');
    if(next.length>900){note('问题太长，请缩短后重新添加。');return;}
    q.value=next;revoke();q.focus();q.setSelectionRange(next.length,next.length);
  }
  $('start12').onclick=()=>append12($('start12').textContent);
  for(const isbn of [true,false])$(isbn?'isbn12':'copy12').onclick=()=>{
    menu.close();scanSearch(isbn);
    window.chatScan12=code=>{showTab('studio');append12((isbn?'ISBN：':'馆藏条码：')+code);};
    $('backMap').textContent='返回对话';$('backMap').onclick=()=>showTab('studio');
  };
  for(const old of [true,false])$(old?'old12':'place12').onclick=()=>{
    const loc=$('location12'),level=$('level12');
    $('choose12').hidden=false;$('grid12').hidden=true;
    loc.replaceChildren(...shelves.map(s=>new Option(s.id,s.id)));loc.value=focusId;
    loc.onchange=()=>{
      const id=loc.value;
      level.replaceChildren();
      if(!old||doneWhole.has(id))level.add(new Option(old?'整柜 · 最新存档':'整柜',''));
      for(let i=1;i<=shelfAt(id).levels;i++)if(!old||doneLayers.has(id+'-L'+i))level.add(new Option('第 '+i+' 层'+(old?' · 最新存档':''),String(i)));
      $('add12').disabled=!level.options.length;
      $('add12').textContent=!level.options.length?'暂无照片':old?'发送时调取这张参考图':'加入柜层 · 不共享';
    };
    loc.onchange();
    $('add12').onclick=()=>{
      menu.close();
      const place=loc.value+(level.value?'-L'+level.value:'');
      if(!old){draftShelf=loc.value;$('sceneShelf').value=loc.value;choose('cabinet');}
      append12(old?'请调取 '+place+' 的历史参考照片核对现状。':'核对位置：'+place);
    };
  };
  for(const id of ['album12','cover12','video12','snap12'])$(id).onclick=()=>{
    if(media&&!confirm('用新画面替换当前附件？文字会保留。'))return;
    menu.close();still12=id==='snap12'||id==='cover12'?id:'';videoDevice='';
    if(id==='album12'){$('mediaFile').click();return;}
    filming=true;choose(draftShelf?'cabinet':'table');$('record').click();
  };
  $('record').onclick=async()=>{
    if(mode==='ready'&&still12){
      const v=$('preview'),c=document.createElement('canvas');
      if(v.readyState<2){tip('等待相机画面…');await new Promise(resolve=>setTimeout(resolve,350));}
      if(mode!=='ready'||!v.videoWidth||v.readyState<2){tip('相机尚未就绪，请再点一次。');return;}
      fitPreview();c.width=captureTurn?v.videoHeight:v.videoWidth;c.height=captureTurn?v.videoWidth:v.videoHeight;
      const ctx=c.getContext('2d');ctx.translate(c.width/2,c.height/2);ctx.rotate(captureTurn*Math.PI/2);ctx.drawImage(v,-v.videoWidth/2,-v.videoHeight/2);
      const seq=epoch;stopVideo();mode='sampling';render();
      c.toBlob(blob=>{
        if(epoch!==seq)return;
        if(!blob){cancel();return;}
        if(still12==='cover12'&&!text('question'))$('question').value='请识别封面书名、作者和卷次，结合馆藏判断，不要猜条码。';
        process(blob);
      },'image/jpeg',.92);return;
    }
    if(mode==='live'){stopVideo();mode='sampling';render();return;}
    if(mode==='ready'){
      const id=epoch,chunks=[];
      try{
        stopReason='';let bytes=0;
        recording=new MediaRecorder(camera,{videoBitsPerSecond:1700000});
        fitPreview();const device=recording,start=performance.now(),turn=captureTurn;
        device.ondataavailable=e=>{
          if(e.data.size){chunks.push(e.data);bytes+=e.data.size;}
          if(bytes>90*1024*1024&&mode==='live'&&id===epoch){stopReason='已接近文件上限，已提取预览帧。';$('record').click();}
        };
        device.onerror=()=>{if(id===epoch){stopReason='录制中断，已保留可读取的画面。';stopVideo();}};
        device.onstop=()=>{
          if(id!==epoch)return;
          camera?.getTracks().forEach(t=>t.stop());clearInterval(clock);
          const type=(device.mimeType||chunks[0]?.type||'video/webm').split(';')[0];
          process(new Blob(chunks,{type}),Math.min(300,(performance.now()-start)/1000),turn);
        };
        device.start(500);mode='live';render();tip('录制中 · 点结束保留预览帧，最长 5 分钟');
        $('counter').textContent='● 00:00';
        clock=setInterval(()=>{
          const t=(performance.now()-start)/1000;
          const left=Math.ceil(300-t);
          $('counter').textContent='● '+Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+' / 5:00';
          if(left<=15)tip('还剩 '+Math.max(0,left)+' 秒，将自动提取画面');
          if(t>=299&&mode==='live'){stopReason='已到时，已提取预览帧。';$('record').click();}
        },100);
      }catch{failedCamera=true;cancel();note('录制不可用，请点 ＋ 选系统录像。');}
      return;
    }
    const id=++epoch;mode='opening';revoke();tip('正在打开后置相机…');
    try{
      if(!still12&&!window.MediaRecorder)throw Error();
      const input=await window.rearStream(videoDevice,still12?1920:1280);
      if(id!==epoch){input.getTracks().forEach(t=>t.stop());return;}
      camera=input;$('record').disabled=true;window.videoLens?.(input,device=>{
        if(camera!==input||mode!=='ready')return;
        stopVideo();videoDevice=device;mode='idle';$('record').click();
      });$('preview').srcObject=input;mode='ready';render();
      await $('preview').play();if(id!==epoch)return;fitPreview();$('record').disabled=false;
      if(mode!=='ready')return;
      $('counter').textContent='取景 · 静音';tip(still12?'对准书脊或封面，保持画面清晰。':'对准书脊或封面，准备好后开始录制。');
    }catch{if(id===epoch){failedCamera=true;cancel();note('相机不可用，请点 ＋ 选系统相机或相册。');}}
  };
  $('discard').onclick=()=>{
    if(mode==='live'){$('record').click();return;}if(mode!=='text'){cancel();return;}
    $('shareTable').checked=false;levelOptions();media=null;strip();revoke();note('');
  };
  $('importMedia').onclick=()=>$('mediaFile').click();
  $('outside').onclick=()=>$('nativeFile').click();
  $('nativePhoto').onchange=$('nativeFile').onchange=$('mediaFile').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file){filming=true;choose(draftShelf?'cabinet':'table');process(file);}};
  $('onlyText').onclick=()=>switchMode(false);
  function choose(value){
    draftShelf=value==='cabinet'?text('sceneShelf'):'';scene=value;$('shareTable').checked=false;levelOptions();$('sceneShelf').hidden=value!=='cabinet';
    for(const k of ['table','cabinet'])$(k).setAttribute('aria-pressed',String(k===scene));
    revoke();
  }
  $('table').onclick=()=>choose('table');
  $('cabinet').onclick=()=>{$('sceneShelf').value=focusId;choose('cabinet');};
  $('sceneShelf').onchange=()=>{draftShelf=text('sceneShelf');levelOptions();revoke();};$('shareLevel').onchange=revoke;$('question').oninput=revoke;$('consent').onchange=render;
  let ledgerTask=null,ledgerQuery='pending',ledgerOffset=0;
  const ledgerNote=s=>$('ledgerStatus').textContent=s;
  function ledger(data){
    if(pending||!window.LibraryPortal?.scene)return;
    pending=true;ledgerTask=data.action;render();ledgerNote('读取共享台账…');
    window.LibraryPortal.scene(session,JSON.stringify({...data,sessionId:session}));
  }
  function lookup(query,offset=0){
    if(pending)return;
    if(!/^(?:pending|all|未上架|\d{4,40}|(?:A(?:0[1-9]|[1-3]\d|40)(?:-L[1-6])?|B(?:0[1-9]|1\d|2[0-7])(?:-L[1-5])?))$/.test(query)){
      ledgerNote('请输入馆藏条码、柜号或柜层，例如 A01-L3');return;
    }
    ledgerQuery=query;ledgerOffset=offset;$('ledgerRows').replaceChildren();
    ledger({action:'ledger',query,offset});
  }
  function ledgerResult(result){
    ledgerTask=null;render();
    if(result.decision){lookup(ledgerQuery,ledgerOffset);return;}
    if(!result.ledger){
      if([401,403].includes(result.http)){loggedIn=false;$('history').replaceChildren();$('ledgerRows').replaceChildren();render();}
      ledgerNote(({401:'请先登录管理员。',403:'请核对权限或重新登录。',409:'台账已变化，请查询后重新核对。'})[result.http]||'操作未确认，请重新查询。');return;
    }
    const d=result.ledger;
    ledgerNote('书目 '+d.catalogCount+' · 新台账已核 '+d.known+' · 本次匹配 '+d.total+' · 版本 '+d.revision);
    const list=$('ledgerRows');list.replaceChildren();
    for(const row of d.rows){
      const card=el('div','','ledgerRow');
      card.append(el('b',row.title||'题名待核'),el('p',row.barcode+' · '+(row.verifiedShelf?'已核 '+(row.cell||row.verifiedShelf):'新台账未核')+(row.conflict?' · 位置冲突':'')));
      const legacy=visibleRows().filter(v=>v.barcode===row.barcode&&v.kind!=='书架层照');
      const mismatch=legacy.some(v=>v.status!=='approved'||(v.kind==='未上架图书'?'未上架':v.location)!==row.verifiedShelf);
      if(legacy.length)card.append(el('p','旧架位记录：'+legacy.map(v=>v.kind==='未上架图书'?'未上架':v.location).join('、')+(mismatch?' · 请核查':'')));
      if(row.verifiedShelf&&row.verifiedShelf!=='未上架'&&!row.conflict&&!mismatch){
        card.append(action('在地图查看已核位置',()=>{
          if(tools.open)tools.close();const [id,l]=row.verifiedShelf.split('-L');showTab('home');selectShelf(id,+l);
          $('home').classList.add('route9');$('stage9').textContent='共享台账 · 已核位置';$('step').textContent=row.cell||row.verifiedShelf;
          $('station').textContent=row.barcode+' · '+row.title+'。请核对架签后找书。';
          $('stand').hidden=true;$('aiCard').hidden=false;$('aiReason').textContent='人工核对时间 '+row.verifiedAt;
          $('goAI').textContent='按确认位置找书';$('goAI').onclick=()=>{$('aiCard').hidden=true;startRoute(null);};
          $('backAI').onclick=()=>{resetRoute();showTab('studio');};
        }));
      }
      function decide(place,yes){
        if(pending)return;
        const tip=yes?'我已在现场逐册核对条码与位置。确认正式架位为 '+place+'？':'确定排除待核线索 '+place+'？';
        if(confirm(row.barcode+' '+row.title+'\n'+tip+'\n将更新共享台账，不改 SQL。')){
          ledger({action:yes?'confirmCopy':'rejectCopy',barcode:row.barcode,place,baseRevision:d.revision,physicallyChecked:true});
        }
      }
      for(const obs of row.pending){
        const line=el('div','','row');
        line.append(action('核实 '+obs.place,()=>decide(obs.place,true)),action('排除',()=>decide(obs.place,false)));
        card.append(el('p','待核 · '+obs.at.slice(0,10)),line);
      }
      if(ledgerQuery===row.barcode){
        card.append(action('现场核对并登记位置',()=>{
          const place=prompt('输入已核实的柜层（如 A01-L3）或“未上架”','')?.trim().toUpperCase();
          if(!place)return;
          if(place!=='未上架'&&!/^(?:A(?:0[1-9]|[1-3]\d|40)-L[1-6]|B(?:0[1-9]|1\d|2[0-7])-L[1-5])$/.test(place)){
            ledgerNote('柜层无效，请用 A01-L3 这样的格式。');return;
          }
          decide(place,true);
        }));
      }else card.append(action('查看单册',()=>{$('ledgerQuery').value=row.barcode;lookup(row.barcode);}));
      list.append(card);
    }
    if(d.offset)list.append(action('上一页',()=>lookup(ledgerQuery,Math.max(0,d.offset-50))));
    if(d.total>d.offset+50)list.append(action('下一页',()=>lookup(ledgerQuery,d.offset+50)));
  }
  $('ledgerSearch').onclick=()=>lookup(text('ledgerQuery').toUpperCase()||'all');
  $('ledgerPending').onclick=()=>lookup('pending');
  $('ledgerAll').onclick=()=>lookup('all');
  let queuedCode='';
  window.openLedger=code=>{
    if(pending)return;
    showTab('studio');if(!tools.open)tools.showModal();$('ledgerBox').open=true;$('ledgerQuery').value=code;
    $('ledgerBox').scrollIntoView();if(!pending)lookup(code);else queuedCode=code;
  };
  function levelOptions(){
    const s=shelfAt(text('sceneShelf'));
    $('shareLevel').replaceChildren(new Option('仅私聊，不更新照片',''));
    if(s)for(let i=1;i<=s.levels;i++)$('shareLevel').add(new Option(s.id+' 第 '+i+' 层 · 共享现状',String(i)));
  }
  function request(send){
    if(pending||!window.LibraryPortal?.scene){note('请在道图书馆 APP 中打开。');return;}
    const data=send?{action:'send',sessionId:session,requestId:uuid(),baseTurn:turns.length,scene:draftShelf?'cabinet':media?scene:'general',
      shelfId:draftShelf||null,useLibraryEvidence:true,
      shareUnplaced:media&&scene==='table'&&$('shareTable').checked?true:undefined,
      shareLevel:media&&scene==='cabinet'&&text('shareLevel')?Number(text('shareLevel')):undefined,message:message(),media:media||undefined,consentToConfiguredProvider:true}:null;
    if(send){
      lastId=data.requestId;unknown=true;$('resultMap').hidden=true;
      planRequest=$('recommend').checked?{id:lastId,list:propose().list,thick:Number(text('bookWidth')),tall:Number(text('bookTall'))}:null;
    }
    pending=true;save('discussion-v1',session);
    note(send?'正在思考…':'正在连接…');render();
    if(send){$('history').append(el('div',text('question'),'mine'));$('history').scrollTop=$('history').scrollHeight;}
    window.LibraryPortal.scene(session,data?JSON.stringify(data):'');
  }
  window.sceneResult=result=>{
    pending=false;
    if(ledgerTask){ledgerResult(result);return;}
    if(!Array.isArray(result.turns)||result.sessionId!==session){
      queuedCode='';
      if([401,403].includes(result.http)){loggedIn=false;$('ledgerRows').replaceChildren();$('history').replaceChildren();turns=[];total=0;}
      if([400,401,403,404,413].includes(result.http)){unknown=false;lastId=null;}
      note(({400:'内容格式有误，请核对问题和画面。',401:'请先登录，画面保留在本机。',403:'请核对系统管理员或学院管理员权限，或重新登录。',404:'服务尚未更新，请稍后再试。',409:'对话已更新，请刷新核对。',503:'服务暂不可用，请刷新对话核对，避免重复计费。',413:'画面太大，请减少帧数。'})[result.http]||'结果未确认，请刷新对话核对，不会自动重发。');
      revoke();return;
    }
    loggedIn=true;turns=result.turns;total=result.frameTotal;enabled=result.ai.enabled;
    const received=turns.some(t=>t.requestId===lastId);
    if(turns.length){
      recent=[{id:session,label:new Date().toLocaleString()+' · '+turns.length+' 轮'},...recent.filter(r=>r.id!==session)].slice(0,10);
      save('shelf-sessions',JSON.stringify(recent));historyList();
    }
    if(received&&turns.some(t=>t.requestId===lastId&&t.status==='answered')){clearDraft();tip('可继续提问，或拍摄另一组画面。');}
    unknown=false;lastId=null;
    $('history').replaceChildren();
    for(const t of turns){
      $('history').append(el('div',t.message.split('【本机参考资料')[0].trim(),'mine'),el('div',t.answer));
      if(t.evidenceNote)$('history').append(el('p',t.evidenceNote,'evidence11'));
      const title=/《([^》]{2,80})》/.exec(t.answer)?.[1];
      if(title)$('history').append(action('查馆藏 · '+title,()=>lookupCode(title)));
    }
    requestAnimationFrame(()=>{$('history').scrollTop=$('history').scrollHeight;});
    const reasons=(result.ai.reasons||[]).map(k=>({
      switch:'服务器未启用 LIBRARY_SURVEY_AI_ENABLED=true',
      configuration:'模型配置不完整，请核对密钥、模型名称与服务地址',
      endpoint:'模型服务地址无效，需要 HTTPS 且不能带查询参数'
    })[k]).filter(Boolean);
    note(!enabled?(reasons.join('；')||'服务器模型未就绪，请核对配置和开关')+'。运维更新后点刷新对话，无需重新登录。':turns.some(t=>t.status==='pending')?'正在处理，稍后点刷新对话。':turns.at(-1)?.status==='failed'?'回复失败，草稿已保留。':'');
    revoke();handleChoice();if(queuedCode){const q=queuedCode;queuedCode='';lookup(q);}
  };
  let chatConsent=false;
  $('send').onclick=()=>{
    render();
    const scope=media&&scene==='cabinet'&&text('shareLevel')?
      '确认这是 '+text('sceneShelf')+' 第 '+text('shareLevel')+' 层的最新现状。共享照片或视频参考帧，识别线索进入馆内台账。':media&&scene==='table'&&$('shareTable').checked?'仅共享未上架的待核条码和题名，不共享桌面原图。':'本次画面只用于本人对话，不更新共享参考图。';
    if($('send').disabled)return;
    if((media||!chatConsent)&&!confirm('确认发送给 AI？'+scope+'将按需调取柜层旧照、馆藏和台账，按次计费。本次对话后续纯文字不再提示。'))return;
    chatConsent=true;request(true);
  };
  $('login').onclick=()=>{revoke();window.LibraryPortal.login();};
  $('refreshChat').onclick=window.checkLogin=()=>request(false);
  function switchChat(id){
    if(!confirm('切换对话会清除未发送的提问、尺寸和画面，保留本机规则和资料。继续？')){historyList();return;}
    chatConsent=false;planRequest=null;$('resultMap').hidden=true;clearDraft();session=id||uuid();save('discussion-v1',session);turns=[];total=0;lastId=null;enabled=true;unknown=false;
    $('history').replaceChildren();historyList();note('已开始新对话。');revoke();
    request(false);
  }
  $('past').onchange=()=>switchChat($('past').value);
  $('newChat').onclick=()=>switchChat();

  window.askPhoto=(blob,q,cabinet)=>{
    if(pending||unknown){say('上轮对话尚未确认，请先刷新。');return false;}
    if((media||text('question'))&&!confirm('替换未发送的提问和画面？'))return false;
    clearDraft();showTab('studio');filming=true;
    if(cabinet)$('sceneShelf').value=cabinet;
    choose(cabinet?'cabinet':'table');
    $('question').value=q;process(blob);return true;
  };
  window.askBook=code=>{
    if(pending||unknown){showTab('studio');return;}
    if((media||text('question'))&&!confirm('替换当前提问并清除未发送的画面？'))return;
    clearDraft();showTab('studio');choose('table');
    $('question').value='馆藏条码：'+code+'。请核对位置与套书线索，建议如何排架。';$('recommend').checked=true;planToggle();
  };
  window.enterStudio=()=>{
    document.body.classList.add('chat13');
    render();
    if(!pending&&window.LibraryPortal?.scene){$('ledgerRows').replaceChildren();ledgerNote('');loggedIn=null;request(false);}
  };
  function pauseCamera(){
    if(mode==='live'){stopReason='录制已结束，预览帧已保留。';$('record').click();}
    else if(['opening','ready'].includes(mode))cancel();
  }
  window.leaveStudio=()=>{pauseCamera();tools.close();menu.close();document.body.classList.remove('chat13');$('consent').checked=false;};
  window.backInApp=()=>{
    if(tab==='home'){if(window.wizardBack?.())return true;if(window.placing||station){resetRoute();return true;}return false;}
    if(tab==='studio'&&(tools.open||menu.open)){tools.close();menu.close();return true;}
    if(tab==='studio'&&['opening','live','ready','sampling'].includes(mode)){pauseCamera();return true;}
    showTab('home');return true;
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&tab==='studio')pauseCamera();});
})();
