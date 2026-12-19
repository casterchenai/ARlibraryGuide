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
  assert.ok(studio.includes('audio:false')&&studio.includes("!$('consent').checked"));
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
  assert.ok(read('../app/android/AndroidManifest.xml').includes('android:versionCode="7"'));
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
