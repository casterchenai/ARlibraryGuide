'use strict';
let books=[],byCode=new Map(),zones={},shared=[],focusId='A01',floorNo=1,tab='home',loading=false,boardReady=false;
const area=id=>/^B(0[789]|1[0-3])$/.test(id)?'经书室':id[0]+' 区';
const shelfAt=id=>shelves.find(s=>s.id===id);
function el(tag,content,cls=''){
  const n=document.createElement(tag);n.textContent=content;n.className=cls;return n;
}
function action(label,fn){const b=el('button',label);b.onclick=fn;return b;}
function showTab(next){
  if(window.wizardBusy?.())return;
  if(next!=='guide')window.chatScan12=null;
  if(tab==='studio'&&next==='studio')return;
  if(tab==='home'&&!$('wizard').hidden){window.stopWizard();resetRoute();}
  if(tab==='home'&&next!=='home'&&next!=='guide'&&(window.placing||station||!$('aiCard').hidden))resetRoute();
  if(tab==='studio'&&next!=='studio')window.leaveStudio?.();
  window.endBearing?.();$('cal').hidden=$('cross').hidden=true;
  stop();$('live').srcObject=null;$('lens').append($('live'));
  $('collect').querySelector('section:nth-child(2)').prepend(video);
  say('');tab=next;
  $('reload').hidden=next==='studio'||next==='guide';
  if(next==='studio')window.enterStudio?.();
  for(const id of ['home','search','guide','collect','studio'])$(id).hidden=id!==next&&!(next==='records'&&id==='collect');
  for(const button of document.querySelectorAll('nav button'))button.classList.toggle('on',button.dataset.tab===next);
  for(const section of $('collect').children)section.hidden=(next==='records')!==section.contains($('count'));
  if(next==='home'){drawShelf();window.dispatchEvent(new Event('resize'));}
  if(next==='search'){$('resumeOld').hidden=!rows.length;searchBooks();}
  window.scrollTo(0,0);
  if(next==='records')$('count').scrollIntoView();
}
for(const b of document.querySelectorAll('nav button'))b.onclick=()=>showTab(b.dataset.tab);
function selectShelf(id,num=1){
  if(!shelfAt(id))return;
  resetRoute();focusId=id;floorNo=num;$('pick').value=id;drawShelf();
  window.dispatchEvent(new CustomEvent('shelfChosen',{detail:{id,num}}));
}
window.selectShelf=selectShelf;
$('pick').onchange=()=>selectShelf(text('pick'));
function visibleRows(){
  const local=new Map(rows.map(r=>[r.id,r]));
  const all=new Map(shared.map(r=>[r.id,r]));
  for(const [id,r] of local){
    if(r.status==='returned')all.delete(id);
    else if(r.status==='approved'||(r.status==='pending'&&!all.has(id)&&(!r.shared||!boardReady)))all.set(id,r);
  }
  return Array.from(all.values());
}
function drawShelf(){
  const s=shelfAt(focusId);if(!s)return;
  $('measureLevels').replaceChildren(...Array.from({length:s.levels},(_,i)=>{
    const b=action((i+1)+'层',()=>selectShelf(s.id,i+1));b.classList.toggle('active',i+1===floorNo);return b;
  }));
  $('mark').textContent=area(focusId)+' · '+focusId;
  $('place').textContent=focusId+' · 第 '+floorNo+' 层';
  $('levels').replaceChildren();$('shelfBooks').replaceChildren();
  const states={};
  for(const r of visibleRows())if(r.kind!=='未上架图书'&&states[r.location]!=='pending')states[r.location]=r.status;
  window.dispatchEvent(new CustomEvent('boardChanged',{detail:states}));
  const items=visibleRows().filter(r=>r.kind!=='未上架图书'&&r.location.startsWith(focusId+'-L'));
  for(let i=1;i<=s.levels;i++){
    const group=items.filter(r=>r.location===focusId+'-L'+i);
    const b=action(i+' 层',()=>selectShelf(focusId,i));
    if(i===floorNo)b.classList.add('on');
    if(group.length){const pending=group.some(r=>r.status==='pending');b.classList.add(pending?'pending':'approved');b.append(el('i',pending?'未核验':'已核验'));}
    $('levels').append(b);
    if(i===floorNo)for(const r of group)$('shelfBooks').append(entry(byCode.get(r.barcode),r));
  }
}
function register(layer=false,book=null){
  if(picture||['title','barcode','note','volume','pages'].some(k=>text(k))){showTab('collect');say('请先处理当前未保存的资料，再切换位置。');return;}
  showTab('collect');$('kind').selectedIndex=layer?2:0;$('shelf').value=focusId;levels();$('level').value='L'+floorNo;
  if(book){$('barcode').value=book.i;fillTitle();}
  update();if(layer)start(false);
}
$('addHere').onclick=()=>register();$('snapHere').onclick=()=>register(true);
function fillTitle(){
  const book=byCode.get(text('barcode'));
  if(book){$('title').value=book.t.length<=100?book.t:'';$('pages').value='';$('pages').placeholder=book.g?'原 '+book.g+' 页':'页数';}
  else {$('title').value='';$('pages').value='';}
}
$('barcode').onchange=()=>{if(byCode.has(text('barcode')))fillTitle();};
function entry(book,r){
  const card=el('div','','entry'),status=r?r.status:'approved';
  card.append(el('span',status==='pending'?'未核验':r?'已核验':'馆藏',status),el('b',r?.title||book?.t||r?.barcode||r?.kind));
  const data=[r?.barcode||book?.i,book?.a,book?.p,book?.y,book?.c,book?.n,r?.volume];
  const pages=r?.pages||book?.g;if(pages)data.push(pages+' 页');
  card.append(el('p',data.filter(Boolean).join(' · ')));
  if(r)card.append(el('p',r.kind+' · '+r.location));
  if(r&&book&&r.title&&r.title!==book.t)card.append(el('p','原馆藏：'+book.t));
  const bar=el('div','','row');
  if(r&&r.kind!=='未上架图书'){
    const [id,l]=r.location.split('-L');
    if(tab==='search')bar.append(action('3D 查看',()=>{showTab('home');selectShelf(id,+l);}));
    const records=visibleRows().filter(x=>x.barcode&&x.barcode===r.barcode);
    if(book && boardReady && !loading && r.status==='approved' && records.every(x=>x.status==='approved'&&(!x.title||x.title===book.t)&&x.kind===r.kind&&x.location===r.location))
      bar.append(action('按核验架位找书',()=>{
        if(loading||!boardReady)return say('请同步后重查');
        showTab('home');selectShelf(id,+l);startRoute(r);
      }));
    else card.append(el('p','请先同步并核对单册，待审、离线或位置冲突不自动指路。'));
  }else if(!r&&book){
    const zone=zones[book.zone];
    if(/中华续道藏/.test(book.t))card.append(el('p','加工完成后入经书室 · 非实测位置'));
    else if(zone?.[1]?.length){
      card.append(el('p','分类参考 · '+zone[0]+'（非实测架位）'));
      for(const id of zone[1].slice(0,3))bar.append(action(id,()=>{showTab('home');selectShelf(id);}));
    }else card.append(el('p','尚无实测位置'));

  }
  if(book){
    bar.append(action('请 AI 排架',()=>askBook(book.i)),action('核对台账',()=>openLedger(book.i)));
    if(!r||r.kind==='未上架图书')bar.append(action('拟上架',()=>{
      showTab('home');resetRoute();$('home').classList.add('route9');$('stage9').textContent='拟上架';$('proposed').hidden=false;$('stand').hidden=true;
      $('proposedTitle').textContent=book.i+' · '+book.t+'。请选目标柜、层和站位。手选仅为计划，不改台账。';
      $('cancelGoal').onclick=()=>{$('proposed').hidden=true;resetRoute();};
      $('confirmGoal').onclick=()=>{
        if(confirm('已核实全套、卷序与净空，前往 '+focusId+' 第'+floorNo+'层？')){
          $('proposed').hidden=true;startRoute(null);
        }
      };
    }));
  }
  card.append(bar);return card;
}
$('resumeOld').onclick=()=>showTab('records');
let forceCopy=false;
function searchBooks(){
  const q=text('lookup').toLowerCase().replace(/[-\s]/g,'');
  const exact=forceCopy||/^[0-9]+$/.test(q)&&!/^97[89][0-9]{10}$/.test(q);
  const matches=(code,...parts)=>exact?code===q:/^97[89]\d{10}$/.test(q)?String(parts[parts.length-1]||"").replace(/[-\s]/g,"")===q:[code,...parts].some(x=>x&&String(x).toLowerCase().replace(/[-\s]/g,'').includes(q));
  const found=[],located=new Set();
  for(const r of visibleRows()){
    const b=byCode.get(r.barcode);
    if(!q||matches(r.barcode,r.title,r.volume,r.location,b?.t,b?.a,b?.c,b?.n)){
      found.push([b,r]);if(b&&(!r.title||r.title===b.t))located.add(b.i);
    }
  }
  if(q)for(const b of books)if(!located.has(b.i)&&matches(b.i,b.t,b.a,b.c,b.n))found.push([b,null]);
  $('total').textContent=`馆藏 ${books.length.toLocaleString()} 册 · ${q?'匹配':'现场登记'} ${found.length} 条`;
  $('results').replaceChildren();let page=0;
  function more(){for(const args of found.slice(page,page+20))$('results').append(entry(...args));page+=20;
    if(page<found.length){const b=action('显示更多',()=>{b.remove();more();});$('results').append(b);}}
  more();
  if(!found.length)$('results').append(el('p',q?'未找到。请在桌面 RFID 读写器完成磁条、ISBN 和馆藏条码绑定，等待书目更新。':'输入书名或扫描条码查找馆藏，也可输入架号。'));
}
$('lookup').oninput=()=>{forceCopy=false;searchBooks();};
function lookupCode(code,copy=false){if(window.chatScan12&&tab==='guide'){window.chatScan12(code);return;}forceCopy=copy;$('lookup').value=code;showTab('search');}
$('findScan').onclick=()=>scanSearch(false);
$('isbnScan').onclick=()=>scanSearch(true);
function scanSearch(isbn){
  showTab('guide');$('guideTitle').textContent='扫码查书';$('lens').prepend(video);$('live').hidden=true;
  $('target').textContent=isbn?'对准 ISBN · 仅查版本':'对准馆藏一维条码 · 避开 ISBN';$('direction').textContent='保持光线充足，或返回手动输入。';
  $('arrive').hidden=true;$('backMap').textContent='返回检索';$('backMap').onclick=()=>showTab('search');start(true,true,isbn);
};
async function guide(r){
  showTab('guide');$('live').hidden=false;$('guideTitle').textContent='对准已知柜 · 目标 '+focusId+' / '+floorNo+' 层';
  $('target').textContent=`${focusId}　从上往下第 ${floorNo} 层`;
  $('target').className='';
  if(r)$('target').append(el('div',r.status==='pending'?'未核验':'已核验',r.status));
  $('direction').textContent='相机叠加提示，不自动定位。请核对架签 '+focusId+'，再从上往下数层。';
  $('backMap').textContent='返回书架';$('backMap').onclick=()=>showTab('home');$('arrive').textContent='返回书柜';$('arrive').hidden=false;$('arrive').onclick=()=>showTab('home');
  $('arrive').hidden=true;window.beginBearing?.(r);
  const id=token;
  try{const cam=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(token!==id){cam.getTracks().forEach(t=>t.stop());return;}
    stream=cam;$('live').srcObject=cam;await $('live').play();
  }catch{if(token===id){$('cal').hidden=true;$('direction').textContent='相机未开启。可在系统设置中授权，或返回地图核对柜号。';}}
}

window.addEventListener('mapReady',drawShelf);
async function syncBoard(){
  if(loading)return;
  loading=true;$('reload').disabled=true;
  try{
    const next=[];let after='';
    do{
      const res=await fetch('https://gddaoist.org.cn/api/library-board'+(after?'?after='+after:''),{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout?.(18000)});
      if(!res.ok)throw Error();const data=await res.json();next.push(...data.rows);
      if(data.next&&data.next<=after)throw Error();after=data.next;
    }while(after);
    boardReady=true;shared=next;$('network').textContent='已同步 · 橙色为未核验，绿色为已核验';
  }catch{boardReady=false;$('network').textContent='架位同步失败 · 当前为本机资料或上次同步结果';}
  finally{loading=false;$('reload').disabled=false;drawShelf();if(tab==='search')searchBooks();}
}
$('reload').onclick=syncBoard;
(async()=>{
  [books,zones]=await Promise.all(['books','zones'].map(n=>fetch(n+'.json').then(r=>r.json())));
  byCode=new Map(books.map(b=>[b.i,b]));
  if(!shelves.length)shelves=(await (await fetch('shelves.json')).json()).shelves;
  for(const s of shelves){$('pick').add(new Option(s.id,s.id));$('sceneShelf').add(new Option(s.id,s.id));}
  drawShelf();window.drawPlan();if(tab==='search')searchBooks();syncBoard();
})().catch(()=>say('馆藏加载失败，请重启应用'));
