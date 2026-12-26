import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

function harness() {
  const state = { textContent: '' }, calls = [];
  const window = { LibraryPortal: { refreshPhotos: () => calls.push('refresh'), openCapture: (...args) => calls.push(args) } };
  const context = vm.createContext({ window, console, localStorage: { getItem: () => null },
    document: { getElementById: id => id === 'uploadBaseState' ? state : null } });
  const source = 'const $=id=>document.getElementById(id);const focusId=null;function shelfAt(){};'+readFileSync(new URL('../app/assets/www/app.js',import.meta.url),'utf8').split('initActions();')[0];
  vm.runInContext(source, context);
  return { context, window, state, calls };
}
test('APP forwards only shelf/slot to native HTTPS capture, no legacy raw-JPEG upload', () => {
  const h = harness(); vm.runInContext("openCapture('A12', 2)", h.context);
  assert.deepEqual(h.calls[0], ['A12', 'L2']);
  const source = readFileSync(new URL('../app/assets/www/app.js', import.meta.url), 'utf8');
  assert.ok(!source.includes('/api/photo/')); assert.ok(!source.includes("fetch(base + '/api/photos'"));
});
test('authoritative shared index distinguishes whole photos from layer photos and validates bounds', () => {
  const h = harness();
  h.window.onLibraryPhotoStatus({ photos: [{ shelfId: 'A01', slot: 'whole' }, { shelfId: 'A01', slot: 'L2' }, { shelfId: 'B27', slot: 'L6' }, { shelfId: 'A99', slot: 'L1' }] });
  assert.equal(vm.runInContext('doneWhole.size', h.context), 1);
  assert.equal(vm.runInContext('doneLayers.size', h.context), 1);
  h.window.onLibraryPhotoStatus({ error: '登录失效' });
  assert.equal(vm.runInContext('doneLayers.size', h.context), 1);
  assert.match(h.state.textContent, /保留上次状态/);
  h.window.onLibraryPhotoStatus({ photos: [] }); assert.equal(vm.runInContext('doneLayers.size', h.context), 0);
});
test('native bridge has fixed read destination, never returns session cookies to JS', () => {
  const main = readFileSync(new URL('../app/android/java/com/gddaojiao/shelfguide/MainActivity.java', import.meta.url), 'utf8');
  const portal = readFileSync(new URL('../app/android/java/com/gddaojiao/shelfguide/PortalActivity.java', import.meta.url), 'utf8');
  assert.ok(main.includes('https://gddaoist.org.cn/api/library/shelf-planning/photos'));
  assert.ok(main.includes('setInstanceFollowRedirects(false)'));
  assert.ok(main.includes('!localPage(webView.getUrl())'));
  assert.ok(!portal.includes('addJavascriptInterface'));
  assert.ok(portal.includes('MIXED_CONTENT_NEVER_ALLOW'));
  assert.ok(portal.includes('"gddaoist.org.cn".equals(u.getHost())'));
  assert.ok(portal.includes('setAcceptThirdPartyCookies(web, false)'));
});

test('APP owns camera, review, chat and content picker; portal only handles sign-in and survey', () => {
  const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
  const main = read('../app/android/java/com/gddaojiao/shelfguide/MainActivity.java');
  const portal = read('../app/android/java/com/gddaojiao/shelfguide/PortalActivity.java');
  const html = read('../app/assets/www/index.html'), js = read('../app/assets/www/app.js');
  const studio=read('../app/assets/www/studio.js');
  const client=read('../app/android/java/com/gddaojiao/shelfguide/SceneClient.java');
  assert.ok(main.includes('@JavascriptInterface public void scene('));
  assert.ok(studio.includes('new MediaRecorder(')&&studio.includes('sampleSceneFile('));
  assert.ok(read('../app/assets/www/wizard.js').includes('audio:false')&&studio.includes("if($('send').disabled)return")&&studio.includes("(media||!chatConsent)&&!confirm(")&&studio.includes("按次计费。"));
  assert.ok(client.includes('setInstanceFollowRedirects(false)')&&client.includes('x-policy-csrf'));
  assert.ok(client.includes('https://gddaoist.org.cn/api/library/shelf-planning'));
  assert.ok(main.includes('Intent.ACTION_OPEN_DOCUMENT')&&main.includes('"content".equals(uri.getScheme())'));
  assert.ok(main.includes('!localPage(webView.getUrl())'));
  assert.ok(!portal.includes('/library/scene')&&!studio.includes('location.href'));
  assert.ok(portal.includes('MediaStore.ACTION_VIDEO_CAPTURE'));
  assert.ok(portal.includes('MediaStore.EXTRA_DURATION_LIMIT, 20'));
  assert.ok(portal.includes('!"content".equals(uri.getScheme())'));
  assert.ok(!portal.includes('RESOURCE_AUDIO_CAPTURE'));
  assert.ok(!portal.includes('addJavascriptInterface'));
  assert.ok(html.includes('data-tab="studio"')); assert.ok(!js.includes('openScene()'));
  assert.ok(read('../app/android/AndroidManifest.xml').includes('android:versionCode="14"'));
});

test('Code 39 optical decode preserves zeros and matches one catalog copy', async () => {
  const {default:z}=await import('../app/assets/www/zxing.min.js');
  const sym={'*':0x094,'0':0x034,'3':0x160,'7':0x025};
  const line=Array(40).fill(255);
  for (const char of '*0000037*') {
    for(let i=8;i>=0;i--) line.push(...Array(sym[char]&(1<<i)?9:3).fill(i%2?255:0));
    line.push(255,255,255);
  }
  line.push(...Array(40).fill(255));
  const image=new Uint8ClampedArray(Array(100).fill(line).flat());
  const result=new z.MultiFormatReader().decode(new z.BinaryBitmap(new z.HybridBinarizer(new z.RGBLuminanceSource(image,line.length,100))),
    new Map([[z.DecodeHintType.POSSIBLE_FORMATS,[z.BarcodeFormat.CODE_39]]]));
  assert.equal(result.getText(),'0000037');
  const data=name=>JSON.parse(readFileSync(new URL('../app/assets/www/'+name+'.json',import.meta.url)));
  assert.equal(data('books').filter(b=>b.i===result.getText()).length,1);
  const shelves=data('shelves').shelves;
  assert.equal(new Set(shelves.map(s=>s.id)).size,67);
  assert.equal(shelves.reduce((n,s)=>n+s.levels,0),375);
});

test('optional ARCore requires tracking and falls back without a fabricated location',()=>{
  const read=file=>readFileSync(new URL('../app/android/'+file,import.meta.url),'utf8');
  const walk=read('java/com/gddaojiao/shelfguide/WalkActivity.java');
  assert.match(read('AndroidManifest.xml'),/com.google.ar.core" android:value="optional"/);
  for(const step of ['checkAvailability','requestInstall','new Session','createAnchor','TrackingState.TRACKING','origin.getPose().inverse().compose','setResult(2)','session.close()'])assert.ok(walk.includes(step));
});

import adviser from '../app/assets/www/adviser.js';
test('single span and height required with 10% reserve',()=>{
  assert.match(adviser.fit(110,201,100,200),/通过/);
  assert.match(adviser.fit(109,201,100,200),/不拆套/);
  assert.match(adviser.fit(110,200,100,200),/不足/);
  assert.equal(adviser.fit(-1,201,100,200),'');
});
test('local evidence preserves copy identity, treats ISBN as clue and rejects duplicate barcodes',()=>{
  const books=['0000037','0000038'].map(i=>({i,t:'书名',c:'',n:'123'}));
  const d={schema:'library.field.v1',date:'2026-12-19',books,observations:[],
    desks:['T01','T02'].map(id=>({id,x:1,z:1})),shelves:Array.from({length:67},(_,i)=>({
      id:(i<40?'A':'B')+String(i<40?i+1:i-39).padStart(2,'0'),x:i,z:0,rot:0,levels:i<40?6:5,content:'',freeM:1,spaces:[]}))};
  const out=adviser.evidence(adviser.validate(d),'条码：0000037 B03','全馆',[]);
  for(const value of ['0000037','0000038','线索','非连续空位','暂无分格测量'])assert.ok(out.includes(value));
  assert.ok(!adviser.evidence(null,'000037','全馆',books).includes('书名'));
  assert.throws(()=>adviser.validate({...d,books:[books[0],books[0]]}));
  assert.throws(()=>adviser.validate({...d,shelves:d.shelves.slice(1)}));
});

import planner from '../app/assets/www/placement.js';
const asset=name=>JSON.parse(readFileSync(new URL('../app/assets/www/'+name+'.json',import.meta.url)));
const layout=asset('shelves').shelves;
test('Blender geometry agrees with navigation IDs and layer order; no photo or metadata',()=>{
  const {parts,pillars}=asset('navigation');
  assert.equal(pillars.length,4);
  for(const [id,...numbers] of parts){
    assert.ok(!id||layout.some(s=>s.id===id));
    assert.ok(numbers.every(Number.isFinite));
  }
  for(const s of layout){
    const boards=parts.filter(([id,l,,,,,h])=>id===s.id&&l>0&&h===22);
    assert.equal(boards.length,s.levels);
    boards.forEach((b,i)=>{
      assert.equal(b[1],i+1);
      assert.equal(b[2],Math.round(s.x*1000));
      assert.equal(b[4],Math.round(s.z*1000));
      if(i)assert.ok(b[3]<boards[i-1][3]);
    });
  }
});
const span={id:'A01',level:2,slot:'左',width:220,height:240,date:planner.day()};
test('spaces exclude split, stale, pending and moved cabinet; manual closing overrides imported measurement',()=>{
  const choices=(local,pack=null,rows=[])=>planner.options(layout,pack,local,200,239,rows);
  assert.deepEqual(choices([span]),[span]);
  for(const change of [{width:219},{height:239},{height:2300},{slot:'整'},{date:'2000-01-01'},{level:7},{width:880}]){
    assert.deepEqual(choices([{...span,...change}]),[]);
  }
  const pack={shelves:[{...layout[0],spaces:[span]}]};
  assert.equal(choices([],pack).length,1);
  assert.deepEqual(choices([{...span,closed:true}],pack),[]);
  assert.deepEqual(choices([span],null,[{status:'pending',location:'A01-L2'}]),[]);
  pack.shelves[0].x+=1;assert.deepEqual(choices([],pack),[]);
});
test('AI selection must be one exact final marker tied to a candidate or a survey-only point',()=>{
  const parse=t=>planner.parse(t,[span],layout);
  assert.equal(parse('理由\n【建议:A01-L2左】'),span);
  assert.ok(parse('【核查：B27-L5】').survey);
  for(const t of ['【建议:A01-L2右】','【核查:B27-L6】','【核查:A41-L1】','【建议:A01-L2左】\n其他','【待核】\n【建议:A01-L2左】','A01-L2左']){
    assert.equal(parse(t),null);
  }
});

test('guided photo uses a fixed first-party endpoint with verified upload response',()=>{
  const read=file=>readFileSync(new URL('../app/'+file,import.meta.url),'utf8');
  const wizard=read('assets/www/wizard.js');
  const client=read('android/java/com/gddaojiao/shelfguide/SceneClient.java');
  assert.ok(client.includes('BASE+"/mobile"')&&client.includes('setInstanceFollowRedirects(false)'));
  for(const s of ['station:pos','points:[...points]','photo,overlay','r.requestId!==body.requestId','选择下一个书柜','ctx.closePath()'])assert.ok(wizard.includes(s));
  assert.ok(!read('assets/www/index.html').includes('data-tab="collect"'));
  assert.ok(!read('assets/www/studio.js').includes('changePack('));
});

import live from '../app/assets/www/live-corners.js';
test('normalized corners rotate with the image and return after four rotations',()=>{
  let p={x:.25,y:.75};
  assert.deepEqual(live.rotate(p),{x:.25,y:.25});
  for(let i=0;i<4;i++)p=live.rotate(p);
  assert.deepEqual(p,{x:.25,y:.75});
});
test('small image movements track locally; uniform and off-frame patches are not reliable',()=>{
  const a=new Uint8Array(10000),b=new Uint8Array(10000);
  const point={x:.5,y:.5};
  assert.equal(live.follow(a,b,100,100,point),null);
  for(let k=200;k<9500;k++){a[k]=(k*37+k%13*19)%255;b[k+303]=a[k];}
  assert.deepEqual(live.follow(a,b,100,100,point),{x:.53,y:.53});
  assert.equal(live.follow(a,b,100,100,{x:0,y:0}),null);
});

test('shared shelf evidence only with media and explicit cabinet layer; separate physical confirmation',()=>{
  const src=readFileSync(new URL('../app/assets/www/studio.js',import.meta.url),'utf8');
  assert.ok(src.includes("shareLevel:media&&scene==='cabinet'&&text('shareLevel')"));
  assert.ok(src.includes("new Option('仅私聊，不更新照片','')"));
  assert.ok(src.includes('physicallyChecked:true')&&src.includes('baseRevision:d.revision'));
});

test('chat composer and rear camera selection',()=>{
 const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
 const html=read('../app/assets/www/index.html'),js=read('../app/assets/www/studio.js');
 for(const id of ['plus12','old12','isbn12','copy12','snap12','video12','cover12','place12','album12']){
   assert.ok(html.includes('id="'+id+'"')&&js.includes(id));
 }
 assert.ok(js.includes('doneLayers.has')&&js.includes('window.chatScan12'));
});

test('v0.13 camera and draft actions have unique element ids',()=>{
 const html=readFileSync(new URL('../app/assets/www/index.html',import.meta.url),'utf8');
 const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(match=>match[1]);
 for(const id of ['discard','discardDraft','system9','ready13','native9','preview','nativePhoto'])assert.equal(ids.filter(x=>x===id).length,1,id);
 assert.deepEqual(ids.filter((id,i)=>ids.indexOf(id)!==i),[]);
});

test('portrait sensor frames rotate once, preserving both axes and imported landscape photos',()=>{
 const src=readFileSync(new URL('../app/assets/www/sample.js',import.meta.url),'utf8');
 let angle,box;
 const canvas={getContext:()=>({translate(){},rotate(a){angle=a},drawImage(_v,...args){box=args}}),toDataURL:()=> 'data:image/jpeg;base64,test'};
 const context={document:{createElement:()=>canvas}};vm.runInNewContext(src,context);
 context.jpeg({},1280,720,1);
 assert.deepEqual([angle,canvas.width,canvas.height,...box],[Math.PI/2,720,1280,-640,-360,1280,720]);
 context.jpeg({},1280,720);
 assert.deepEqual([angle,canvas.width,canvas.height,...box],[0,1280,720,-640,-360,1280,720]);
});

test('v0.14 shared field is HTTPS-only and transfers a draft, not approval',()=>{
 const read=f=>readFileSync(new URL('../app/'+f,import.meta.url),'utf8');
 const js=read('assets/www/studio.js'),portal=read('android/java/com/gddaojiao/shelfguide/PortalActivity.java');
 assert.match(js,/bridge.openField\(focusId,floorNo,side,width,height\)/);
 assert.match(js,/useLibraryEvidence:true/);
 assert.ok(portal.includes('https://gddaoist.org.cn/library/shelf-planning/field'));
 assert.ok(!portal.includes('addJavascriptInterface')&&!portal.includes('android.publish'));
 assert.match(portal,/appendQueryParameter\("slot"/);
});

test('no routing from collection approval; consult shared ledger first',()=>{
 const code=readFileSync(new URL('../app/assets/www/library.js',import.meta.url),'utf8');
 assert.ok(!code.includes('startRoute(r)')&&!code.includes('按核验架位找书'));
 assert.ok(code.includes("action('查正式架位',()=>openLedger(book.i))"));
});
