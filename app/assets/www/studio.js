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
    $('measureInfo').textContent=m?'本机已登记 '+slotKey()+' · '+m.width+' × '+m.height+' mm':'从上往下数层，面对书柜分左右；请量单格实际连续净空。';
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
    if(closed)$('measureInfo').textContent='已停用该空位，复测后可重新登记。';
  }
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
    if(tab==='studio'&&!document.hidden&&!media&&!text('question')&&!turn.message.includes('封面的《书名》'))open();
  }
  const measurements=['gapWidth','gapHeight','bookWidth','bookTall'];
  function clearDraft(){
    $('recommend').checked=true;media=null;strip();filming=false;mode='text';$('question').value='';$('attach').checked=true;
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
    const compose=!!media||mode==='text';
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
    $('history').hidden=cameraOn||busy;
    $('record').hidden=busy;
    $('login').hidden=cameraOn||busy||loggedIn!==false;
    if(loggedIn===false)$('send').hidden=true;else $('send').hidden=false;
    $('refreshChat').hidden=cameraOn||busy||(!lastId&&!read('discussion-v1'));
    $('record').textContent=live?'结束录制':mode==='ready'?'开始录制':media?'重新拍摄':'打开相机';
    $('record').disabled=busy||pending;
    $('compose').hidden=!compose||busy||cameraOn;
    $('sceneChoice').hidden=busy||cameraOn;
    $('importMedia').hidden=$('onlyText').hidden=cameraOn||busy;
    $('onlyText').hidden=compose||cameraOn||busy;
    $('discard').hidden=!media&&!busy&&!cameraOn;
    $('discard').textContent=busy||cameraOn?'取消拍摄':'移除画面';
    $('film').hidden=busy||cameraOn;
    $('newChat').hidden=busy||cameraOn||(!turns.length&&!lastId);
    $('send').disabled=overflow||pending||unknown||!enabled||loggedIn!==true||!text('question')||turns.length>=12||
      total+(media?.frames.length||0)>24||turns.some(t=>t.status==='pending');
    $('send').textContent=loggedIn===false?'请先登录管理员':!enabled?'等待服务器启用模型':overflow?'超过 3000 字，请缩短问题':pending?'正在连接…':media?'发送 '+media.frames.length+' 张画面和问题':'发送问题';
    for(const id of ['discard','importMedia','newChat','login','refreshChat','question','sceneShelf','table','cabinet','consent','onlyText'])$(id).disabled=pending;
    if(turns.length>=12||total+(media?.frames.length||0)>24)note('本次对话已达上限，请减少画面或新建对话。');
  }
  function stopVideo(){
    clearInterval(clock);
    if(recording?.state==='recording')recording.stop();
    camera?.getTracks().forEach(t=>t.stop());camera=null;$('preview').srcObject=null;
  }
  function cancel(){
    ++epoch;task?.abort();stopVideo();mode=media?'text':'idle';revoke();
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
  async function process(file,duration){
    const id=++epoch;task=new AbortController();mode='sampling';revoke();tip('正在本机提取画面，不上传原文件…');
    try{
      const result=await sampleSceneFile(file,task.signal,duration);
      if(id!==epoch)return;
      media=result;failedCamera=false;mode='text';strip();
      if(!text('question'))$('question').value=scene==='table'?'请辨认桌面书本和卷次，哪些要放在一起？缺什么信息？':'请检查书柜中套书是否分散，先列出需核对的地方。';
      tip('检查下方画面，去掉模糊或含个人信息的帧，再提问。');
    }catch(e){if(id!==epoch)return;mode=media?'text':'idle';tip(e.message+'。可从相册选择其他视频。');}
    render();
  }
  $('record').onclick=async()=>{
    if(mode==='live'){stopVideo();mode='sampling';render();return;}
    if(mode==='ready'){
      const id=epoch,chunks=[];
      try{
        recording=new MediaRecorder(camera,{videoBitsPerSecond:3500000});
        const device=recording,start=performance.now();
        device.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        device.onerror=()=>{if(id===epoch){failedCamera=true;cancel();tip('录制中断，请从相册选择视频。');}};
        device.onstop=()=>{
          if(id!==epoch)return;
          camera?.getTracks().forEach(t=>t.stop());clearInterval(clock);
          const type=(device.mimeType||chunks[0]?.type||'video/webm').split(';')[0];
          process(new Blob(chunks,{type}),Math.min(20,(performance.now()-start)/1000));
        };
        device.start(500);mode='live';render();tip('录制中 · 保持手机平稳，20 秒自动结束');
        $('counter').textContent='● 00:00';
        clock=setInterval(()=>{
          const t=(performance.now()-start)/1000;
          $('counter').textContent='● 00:'+String(Math.floor(t)).padStart(2,'0');
          if(t>=19.8)$('record').click();
        },100);
      }catch{failedCamera=true;cancel();tip('系统不支持应用内录制，请从相册选择视频。');}
      return;
    }
    const id=++epoch;mode='opening';revoke();tip('正在打开后置相机…');
    try{
      if(!window.MediaRecorder)throw Error();
      const input=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false});
      if(id!==epoch){input.getTracks().forEach(t=>t.stop());return;}
      camera=input;window.videoLens?.(input);$('preview').srcObject=input;mode='ready';render();
      await $('preview').play();if(id!==epoch)return;
      if(mode!=='ready')return;
      $('counter').textContent='取景 · 静音';tip('对准书脊或封面，准备好后开始录制。');
    }catch{if(id===epoch){failedCamera=true;cancel();tip('无法打开相机，请检查相机权限或选择相册视频。');}}
  };
  $('discard').onclick=()=>{
    if(mode!=='text'){cancel();return;}
    media=null;strip();revoke();tip('画面已移除，可继续文字讨论。');
  };
  $('importMedia').onclick=()=>$('mediaFile').click();
  $('outside').onclick=()=>$('nativeFile').click();
  $('nativeFile').onchange=$('mediaFile').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)process(file);};
  $('onlyText').onclick=()=>switchMode(false);
  function choose(value){
    scene=value;$('sceneShelf').hidden=value!=='cabinet';
    for(const k of ['table','cabinet'])$(k).setAttribute('aria-pressed',String(k===scene));
    revoke();
  }
  $('table').onclick=()=>choose('table');
  $('cabinet').onclick=()=>{$('sceneShelf').value=focusId;choose('cabinet');};
  $('sceneShelf').onchange=revoke;$('question').oninput=revoke;$('consent').onchange=render;
  function request(send){
    if(pending||!window.LibraryPortal?.scene){note('请在道图书馆 APP 中打开。');return;}
    const data=send?{action:'send',sessionId:session,requestId:uuid(),baseTurn:turns.length,scene:media?scene:'general',
      shelfId:media&&scene==='cabinet'?text('sceneShelf'):null,message:message(),media:media||undefined,consentToConfiguredProvider:true}:null;
    if(send){
      lastId=data.requestId;unknown=true;$('resultMap').hidden=true;
      planRequest=$('recommend').checked?{id:lastId,list:propose().list,thick:Number(text('bookWidth')),tall:Number(text('bookTall'))}:null;
    }
    pending=true;save('discussion-v1',session);
    note(send?'等待 AI 回答，请勿重复发送。':'正在读取本次对话…');render();
    window.LibraryPortal.scene(session,data?JSON.stringify(data):'');
  }
  window.sceneResult=result=>{
    pending=false;
    if(!Array.isArray(result.turns)||result.sessionId!==session){
      if([401,403].includes(result.http)){loggedIn=false;$('history').replaceChildren();turns=[];total=0;}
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
    if(received){clearDraft();tip('可继续提问，或拍摄另一组画面。');}
    unknown=false;lastId=null;
    $('history').replaceChildren();
    for(const t of turns){
      $('history').append(el('div',t.message.split('【本机参考资料')[0].trim(),'mine'),el('div',t.answer));
      const title=/《([^》]{2,80})》/.exec(t.answer)?.[1];
      if(title)$('history').append(action('查馆藏 · '+title,()=>lookupCode(title)));
    }
    $('history').scrollTop=$('history').scrollHeight;
    const reasons=(result.ai.reasons||[]).map(k=>({
      switch:'服务器未启用 LIBRARY_SURVEY_AI_ENABLED=true',
      configuration:'模型配置不完整，请核对密钥、模型名称与服务地址',
      endpoint:'模型服务地址无效，需要 HTTPS 且不能带查询参数'
    })[k]).filter(Boolean);
    note(!enabled?(reasons.join('；')||'服务器模型未就绪，请核对配置和开关')+'。运维更新后点刷新对话，无需重新登录。':turns.some(t=>t.status==='pending')?'正在处理，稍后点刷新对话。':'已连接 · '+turns.length+'/12 轮 · '+total+'/24 张画面');
    revoke();handleChoice();
  };
  $('send').onclick=()=>{render();if(!$('send').disabled&&confirm('确认发送给 AI？将提交问题、所选画面和相关馆藏依据，按次计费。'))request(true);};
  $('login').onclick=()=>{revoke();window.LibraryPortal.login();};
  $('refreshChat').onclick=window.checkLogin=()=>request(false);
  function switchChat(id){
    if(!confirm('切换对话会清除未发送的提问、尺寸和画面，保留本机规则和资料。继续？')){historyList();return;}
    planRequest=null;$('resultMap').hidden=true;clearDraft();session=id||uuid();save('discussion-v1',session);turns=[];total=0;lastId=null;enabled=true;unknown=false;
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
    render();
    if(!pending&&window.LibraryPortal?.scene){loggedIn=null;request(false);}
  };
  window.leaveStudio=()=>{if(['opening','live','ready','sampling'].includes(mode))cancel();$('consent').checked=false;};
  window.backInApp=()=>{
    if(tab==='home'){if(window.wizardBack?.())return true;if(window.placing||station){resetRoute();return true;}return false;}
    if(tab==='studio'&&['opening','live','ready','sampling'].includes(mode)){cancel();return true;}
    showTab('home');return true;
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&tab==='studio')window.leaveStudio();});
})();
