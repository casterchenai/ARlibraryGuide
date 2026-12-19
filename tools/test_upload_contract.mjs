import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

function harness() {
  const state = { textContent: '' }, calls = [];
  const window = { LibraryPortal: { refreshPhotos: () => calls.push('refresh'), openCapture: (...args) => calls.push(args) } };
  const context = vm.createContext({ window, console, localStorage: { getItem: () => null },
    document: { getElementById: id => id === 'uploadBaseState' ? state : null } });
  const source = readFileSync(new URL('../app/assets/www/shelf3d.js', import.meta.url), 'utf8')
    .replace(/^import .*;$/gm, '')
    .replace("const Y = new THREE.Vector3(0, 1, 0);", "const THREE = { Clock: class {} }; const Y = {};");
  vm.runInContext(source, context);
  return { context, window, state, calls };
}
test('APP forwards only shelf/slot to native HTTPS capture, no legacy raw-JPEG upload', () => {
  const h = harness(); vm.runInContext("openCapture('A12', 2)", h.context);
  assert.deepEqual(h.calls[0], ['A12', 'L2']);
  const source = readFileSync(new URL('../app/assets/www/shelf3d.js', import.meta.url), 'utf8');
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

test('video discussion opens only fixed official activity and accepts content video URIs', () => {
  const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
  const main = read('../app/android/java/com/gddaojiao/shelfguide/MainActivity.java');
  const portal = read('../app/android/java/com/gddaojiao/shelfguide/PortalActivity.java');
  const html = read('../app/assets/www/index.html'), js = read('../app/assets/www/app.js');
  assert.ok(main.includes('@JavascriptInterface public void openScene()'));
  assert.ok(main.includes('!localPage(webView.getUrl())'));
  assert.ok(portal.includes('https://gddaoist.org.cn/library/scene?app=android'));
  assert.ok(portal.includes('MediaStore.ACTION_VIDEO_CAPTURE'));
  assert.ok(portal.includes('MediaStore.EXTRA_DURATION_LIMIT, 20'));
  assert.ok(portal.includes('!"content".equals(uri.getScheme())'));
  assert.ok(!portal.includes('RESOURCE_AUDIO_CAPTURE'));
  assert.ok(!portal.includes('addJavascriptInterface'));
  assert.ok(html.includes('id="btnSceneTop"')); assert.ok(js.includes('window.LibraryPortal.openScene()'));
  assert.ok(read('../app/android/AndroidManifest.xml').includes('android:versionCode="4"'));
});
