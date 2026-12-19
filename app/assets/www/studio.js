'use strict';
(()=>{
  let camera,recording,clock,task,epoch=0,media,scene='table',mode='idle';
  let failedCamera=false;
  let pending=false,unknown=false,turns=[],total=0,lastId=null,enabled=true;
  const uuid=()=>crypto.randomUUID?crypto.randomUUID():'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(+c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>+c/4).toString(16));
  let session=localStorage.getItem('discussion-v1')||uuid();
  const tip=t=>$('shootTip').textContent=t;
  const note=t=>$('chatState').textContent=t;
  function revoke(){$('consent').checked=false;render();}
  function render(){
    const live=mode==='live',busy=mode==='sampling'||mode==='opening',cameraOn=live||mode==='ready';
    const compose=!!media||mode==='text';
    $('outside').hidden=!failedCamera||cameraOn||busy||pending;
    $('viewfinder').hidden=!cameraOn;
    $('record').classList.toggle('live',live);
    $('record').classList.toggle('primary',!media||cameraOn);
    $('history').hidden=cameraOn||busy;
    $('record').hidden=busy;
    $('login').hidden=cameraOn||busy;
    $('refreshChat').hidden=cameraOn||busy||(!lastId&&!localStorage.getItem('discussion-v1'));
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
    $('send').disabled=pending||unknown||!enabled||!$('consent').checked||!text('question')||turns.length>=12||
      total+(media?.frames.length||0)>24||turns.some(t=>t.status==='pending');
    $('send').textContent=pending?'正在连接…':media?'发送 '+media.frames.length+' 张画面和问题':'发送问题';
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
      camera=input;$('preview').srcObject=input;mode='ready';render();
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
  $('onlyText').onclick=()=>{mode='text';render();$('question').focus();};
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
    const data=send?{action:'send',sessionId:session,requestId:uuid(),baseTurn:turns.length,scene,
      shelfId:scene==='cabinet'?text('sceneShelf'):null,message:text('question'),media:media||undefined,consentToConfiguredProvider:true}:null;
    if(send){lastId=data.requestId;unknown=true;}
    pending=true;localStorage.setItem('discussion-v1',session);
    note(send?'等待 AI 回答，请勿重复发送。':'正在读取本次对话…');render();
    window.LibraryPortal.scene(session,data?JSON.stringify(data):'');
  }
  window.sceneResult=result=>{
    pending=false;
    if(!Array.isArray(result.turns)||result.sessionId!==session){
      if([400,401,403,404,413].includes(result.http)){unknown=false;lastId=null;}
      note(({400:'内容格式有误，请核对问题和画面。',401:'请先登录，画面保留在本机。',403:'需要有效的超级管理员权限，请重新登录。',404:'服务尚未更新，请稍后再试。',413:'画面太大，请减少帧数。'})[result.http]||'结果未确认，请刷新对话核对，不会自动重发。');
      revoke();return;
    }
    turns=result.turns;total=result.frameTotal;enabled=result.ai.enabled;
    const received=turns.some(t=>t.requestId===lastId);
    if(received){media=null;strip();$('question').value='';mode='text';tip('可继续提问，或拍摄另一组画面。');}
    unknown=false;lastId=null;
    $('history').replaceChildren();
    for(const t of turns)$('history').append(el('div',t.message,'mine'),el('div',t.answer));
    $('history').scrollTop=$('history').scrollHeight;
    note(!enabled?'管理员尚未启用模型。':turns.some(t=>t.status==='pending')?'正在处理，稍后点刷新对话。':'已连接 · '+turns.length+'/12 轮 · '+total+'/24 张画面');
    revoke();
  };
  $('send').onclick=()=>{if(!$('send').disabled)request(true);};
  $('login').onclick=()=>{revoke();window.LibraryPortal.login();};
  $('refreshChat').onclick=window.checkLogin=()=>request(false);
  $('newChat').onclick=()=>{
    if(!confirm('另开对话？当前提问和画面会保留，但无法在此继续之前的讨论。'))return;
    session=uuid();localStorage.setItem('discussion-v1',session);turns=[];total=0;lastId=null;enabled=true;unknown=false;
    $('history').replaceChildren();note('已开始新对话。');revoke();
  };
  window.askBook=code=>{
    if(pending||unknown){showTab('studio');return;}
    if((media||text('question'))&&!confirm('替换当前提问并清除未发送的画面？'))return;
    showTab('studio');media=null;strip();mode='text';choose('table');
    $('question').value='馆藏条码：'+code+'。请核对位置与套书线索，建议如何排架。';revoke();
  };
  window.enterStudio=()=>{
    render();
    if(!pending&&!turns.length&&localStorage.getItem('discussion-v1'))request(false);
  };
  window.leaveStudio=()=>{if(['opening','live','ready','sampling'].includes(mode))cancel();$('consent').checked=false;};
  window.backInApp=()=>{
    if(tab==='home'){if(window.placing||station){resetRoute();return true;}return false;}
    if(tab==='studio'&&['opening','live','ready','sampling'].includes(mode)){cancel();return true;}
    showTab('home');return true;
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&tab==='studio')window.leaveStudio();});
})();
