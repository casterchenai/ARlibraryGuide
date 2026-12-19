import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const Y = new THREE.Vector3(0, 1, 0);
const GOLD = 0xe2b34f;
const DONE = 0x5f8a6a;

let scene, camera, renderer, controls, raycaster, pointer;
let canvasEl, data = null;
let shelfGroups = new Map();
let layerMeshes = [];
let labels = new Map();
let haloes = new Map();
let layerLabels = [];
let doneLayers = new Set();
let doneWhole = new Set();
let selectedShelf = null;
let active = false;
let running = false;
let clock = new THREE.Clock();
let focusAnim = null;
let captureStream = null;
const uploadBase = 'https://gddaoist.org.cn';
let onlyMissing = false;

function toast(text, ms = 2200) {
  if (window.appToast) window.appToast(text, ms);
}

function deg(d) {
  return (Number(d) || 0) * Math.PI / 180;
}

function shelfLabel(shelf, missing) {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 320, 128);
  ctx.fillStyle = 'rgba(8,18,14,0.86)';
  ctx.strokeStyle = missing > 0 ? 'rgba(226,179,79,0.9)' : 'rgba(111,154,116,0.75)';
  ctx.lineWidth = 4;
  const r = 18;
  ctx.beginPath();
  ctx.moveTo(12 + r, 8);
  ctx.arcTo(308, 8, 308, 120, r);
  ctx.arcTo(308, 120, 12, 120, r);
  ctx.arcTo(12, 120, 12, 8, r);
  ctx.arcTo(12, 8, 308, 8, r);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f6e7cc';
  ctx.font = "700 46px 'Microsoft YaHei', sans-serif";
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(shelf.id, 26, 48);
  ctx.font = "500 25px 'Microsoft YaHei', sans-serif";
  ctx.fillStyle = missing > 0 ? '#e2b34f' : '#9fc7a9';
  ctx.fillText(missing > 0 ? `还缺 ${missing} 层` : '照片齐', 26, 91);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(246,231,204,0.62)';
  ctx.font = "500 22px 'Microsoft YaHei', sans-serif";
  ctx.fillText(shelf.zone + ' 区', 296, 91);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(0.82, 0.328, 1);
  return sp;
}

function layerDone(shelfId, level) {
  return doneLayers.has(`${shelfId}-L${level}`);
}

function missingLevels(shelf) {
  const out = [];
  for (let l = 1; l <= shelf.levels; l++) {
    if (!layerDone(shelf.id, l)) out.push(l);
  }
  return out;
}

function buildShelf(shelf) {
  const w = shelf.width / 1000;
  const h = shelf.height / 1000;
  const d = shelf.depth / 1000;
  const group = new THREE.Group();
  group.position.set(shelf.x, 0, shelf.z);
  group.rotation.y = deg(shelf.rot);
  group.userData = { type: 'shelf', shelfId: shelf.id };

  const boxMat = new THREE.MeshStandardMaterial({
    color: 0x7a4a2c,
    roughness: 0.74,
    metalness: 0.04,
    emissive: 0x2a170c,
    emissiveIntensity: 0.25,
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat);
  box.position.y = h / 2;
  box.userData = { type: 'shelf', shelfId: shelf.id };
  group.add(box);

  const back = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x24150d, roughness: 0.9 })
  );
  back.position.set(0, h / 2, -d / 2 - 0.015);
  group.add(back);

  const base = 0.1;
  const top = 0.06;
  const usable = Math.max(0.2, h - base - top);
  const levelH = usable / shelf.levels;
  const panelW = Math.max(0.15, w - 0.08);

  for (let l = 1; l <= shelf.levels; l++) {
    const done = layerDone(shelf.id, l);
    const mat = new THREE.MeshBasicMaterial({
      color: done ? DONE : GOLD,
      transparent: true,
      opacity: done ? 0.16 : 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(panelW, levelH * 0.78), mat);
    const y = base + (shelf.levels - l) * levelH + levelH * 0.56;
    panel.position.set(0, y, d / 2 + 0.012);
    panel.userData = { type: 'layer', shelfId: shelf.id, level: l };
    panel.name = `${shelf.id}-L${l}`;
    group.add(panel);
    layerMeshes.push(panel);

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.03, 0.025, d - 0.04),
      new THREE.MeshStandardMaterial({ color: 0x8a5834, roughness: 0.8 })
    );
    board.position.set(0, base + (l - 1) * levelH, 0);
    group.add(board);
  }

  if (shelf.levelBays && shelf.levelBays[0] === 1 && shelf.levelBays.slice(1).some(b => b === 2)) {
    const divider = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, usable, d - 0.05),
      new THREE.MeshStandardMaterial({ color: 0x6b3d22, roughness: 0.8 })
    );
    divider.position.set(0, base + usable / 2, 0);
    group.add(divider);
  }

  const missing = missingLevels(shelf).length;
  if (missing > 0) {
    const halo = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.1, h + 0.08, d + 0.1),
      new THREE.MeshBasicMaterial({
        color: GOLD,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.position.y = h / 2;
    halo.userData = { type: 'halo', shelfId: shelf.id };
    group.add(halo);
    haloes.set(shelf.id, halo);
  }

  const label = shelfLabel(shelf, missing);
  label.position.set(0, h + 0.22, 0);
  label.userData = { type: 'label', shelfId: shelf.id };
  group.add(label);
  labels.set(shelf.id, label);

  boxMat.emissiveIntensity = missing > 0 ? 0.55 : 0.16;
  shelfGroups.set(shelf.id, group);
  scene.add(group);
}

function refreshLabel(shelfId) {
  const shelf = data.shelves.find(s => s.id === shelfId);
  const group = shelfGroups.get(shelfId);
  if (!shelf || !group) return;
  const missing = missingLevels(shelf).length;
  const old = labels.get(shelfId);
  if (old) {
    group.remove(old);
    old.material.map?.dispose();
    old.material.dispose();
  }
  const label = shelfLabel(shelf, missing);
  label.position.set(0, shelf.height / 1000 + 0.22, 0);
  label.userData = { type: 'label', shelfId };
  group.add(label);
  labels.set(shelfId, label);
  const box = group.children.find(c => c.geometry && c.geometry.type === 'BoxGeometry');
  if (box && box.material) box.material.emissiveIntensity = missing > 0 ? 0.55 : 0.16;
  const halo = haloes.get(shelfId);
  if (halo) halo.visible = missing > 0;
  updateHud();
}

function markDone(shelfId, level) {
  doneLayers.add(`${shelfId}-L${level}`);
  const mesh = layerMeshes.find(m => m.userData.shelfId === shelfId && m.userData.level === level);
  if (mesh) {
    mesh.material.color.setHex(DONE);
    mesh.material.opacity = 0.16;
  }
  refreshLabel(shelfId);
  if (selectedShelf === shelfId) showLayerLabels(data.shelves.find(s => s.id === shelfId));
}

function initScene() {
  canvasEl = document.getElementById('shelf3dCanvas');
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f1714);
  scene.fog = new THREE.Fog(0x0f1714, 18, 42);

  camera = new THREE.PerspectiveCamera(100, 1, 0.1, 100);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(1, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  canvasEl.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 0.35;
  controls.maxDistance = 35;

  scene.add(new THREE.HemisphereLight(0xf2e7d2, 0x1a100b, 1.3));
  const dir = new THREE.DirectionalLight(0xffe4b0, 1.5);
  dir.position.set(4, 12, 6);
  scene.add(dir);
  const fill = new THREE.DirectionalLight(0x9fc7b0, 0.65);
  fill.position.set(-8, 7, -6);
  scene.add(fill);

  raycaster = new THREE.Raycaster();
  pointer = new THREE.Vector2();

  bindPointer();
  bindCapture();
  resize();
  if (window.ResizeObserver && canvasEl) {
    new ResizeObserver(() => resize()).observe(canvasEl);
  }
  running = true;
  animate();
}

function addFloor() {
  const xs = data.shelves.map(s => s.x);
  const zs = data.shelves.map(s => s.z);
  const minX = Math.min(...xs) - 2;
  const maxX = Math.max(...xs) + 2;
  const minZ = Math.min(...zs) - 2;
  const maxZ = Math.max(...zs) + 2;
  const w = maxX - minX;
  const d = maxZ - minZ;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 8, d + 8),
    new THREE.MeshStandardMaterial({ color: 0x17120e, roughness: 0.95 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((minX + maxX) / 2, -0.01, (minZ + maxZ) / 2);
  scene.add(floor);
  const grid = new THREE.GridHelper(Math.max(w, d) + 8, Math.round(Math.max(w, d) + 8), 0x4b3827, 0x2a2018);
  grid.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  scene.add(grid);
  controls.target.set((minX + maxX) / 2, 1.0, (minZ + maxZ) / 2);
  camera.position.set((minX + maxX) / 2 + 8, 14, (minZ + maxZ) / 2 + 15);
  controls.update();
}

async function load() {
  try {
    const [layout, status] = await Promise.all([
      fetch('./data/shelves.json', { cache: 'no-store' }).then(r => r.json()),
      fetch('./data/photo-status.json', { cache: 'no-store' }).then(r => r.json()).catch(() => ({})),
    ]);
    data = layout;
    doneWhole = new Set(status.whole || []);
    doneLayers = new Set(status.layers || []);
    for (const shelf of data.shelves) buildShelf(shelf);
    addFloor();
    updateHud();
    await loadServerStatus();
  } catch (e) {
    console.error(e);
    const hud = document.getElementById('shelf3dProgress');
    if (hud) hud.textContent = '书架数据加载失败：' + e.message;
  }
}

async function loadServerStatus() {
  if (window.LibraryPortal) window.LibraryPortal.refreshPhotos();
}
window.onLibraryPhotoStatus = result => {
  const state = document.getElementById('uploadBaseState');
  if (result.error) { if (state) state.textContent = result.error + '；保留上次状态，不视为实时结果'; return; }
  if (!Array.isArray(result.photos)) return;
  doneLayers.clear(); doneWhole.clear();
  for (const p of result.photos) {
    if (!/^(A(0[1-9]|[1-3][0-9]|40)|B(0[1-9]|1[0-9]|2[0-7]))$/.test(p.shelfId)) continue;
    if (p.slot === 'whole') doneWhole.add(p.shelfId);
    else if (/^L[1-6]$/.test(p.slot) && !(p.shelfId.startsWith('B') && p.slot === 'L6')) doneLayers.add(`${p.shelfId}-${p.slot}`);
  }
  for (const mesh of layerMeshes) {
    const done = layerDone(mesh.userData.shelfId, mesh.userData.level);
    mesh.material.color.setHex(done ? DONE : GOLD); mesh.material.opacity = done ? 0.16 : 0.65;
  }
  for (const shelf of shelfGroups.keys()) refreshLabel(shelf);
  if (selectedShelf && data) showLayerLabels(data.shelves.find(s => s.id === selectedShelf));
  updateHud();
  if (state) state.textContent = `已从省道协同步：整架 ${doneWhole.size} 张，层照 ${doneLayers.size} 张`;
};

function updateHud() {
  if (!data) return;
  const total = data.shelves.reduce((n, s) => n + s.levels, 0);
  const done = doneLayers.size;
  const missing = Math.max(0, total - done);
  const p = document.getElementById('shelf3dProgress');
  if (p) p.textContent = `${data.shelves.length} 架 · ${total} 层 · 已补 ${done} · 还缺 ${missing}`;
  const banner = document.getElementById('shelf3dBanner');
  if (banner) {
    const needsServer = false;
    banner.textContent = missing > 0
      ? `金色发光的书架还缺层照片：还有 ${missing} 层需要补拍，点击书架进入正面${needsServer ? '' : '；拍照上传需登录省道协账号'}`
      : '所有书架层照片已补齐，可回到馆藏检索核对其余资料';
    banner.style.background = missing > 0 ? 'rgba(201,154,59,.92)' : 'rgba(79,124,92,.92)';
    banner.style.color = missing > 0 ? '#241b0e' : '#f5efe4';
  }
  const batch = document.getElementById('btnShelf3dBatch');
  if (batch) batch.textContent = onlyMissing ? '显示全部书架' : '只看缺照片的书架';
}

function clearLayerLabels() {
  for (const sprite of layerLabels) {
    if (sprite.parent) sprite.parent.remove(sprite);
    sprite.material.map?.dispose();
    sprite.material.dispose();
  }
  layerLabels = [];
}

function layerTag(text, done) {
  const c = document.createElement('canvas');
  c.width = 220;
  c.height = 88;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 220, 88);
  ctx.fillStyle = done ? 'rgba(55,90,70,.88)' : 'rgba(12,24,18,.88)';
  ctx.strokeStyle = done ? 'rgba(159,199,169,.8)' : 'rgba(226,179,79,.9)';
  ctx.lineWidth = 4;
  const r = 14;
  ctx.beginPath();
  ctx.moveTo(8 + r, 6);
  ctx.arcTo(212, 6, 212, 82, r);
  ctx.arcTo(212, 82, 8, 82, r);
  ctx.arcTo(8, 82, 8, 6, r);
  ctx.arcTo(8, 6, 212, 6, r);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = done ? '#c9e3cf' : '#f6e7cc';
  ctx.font = "700 40px 'Microsoft YaHei', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 110, 46);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(0.34, 0.136, 1);
  return sp;
}

function showLayerLabels(shelf) {
  clearLayerLabels();
  const group = shelfGroups.get(shelf.id);
  if (!group) return;
  const h = shelf.height / 1000;
  const d = shelf.depth / 1000;
  const base = 0.1;
  const usable = Math.max(0.2, h - base - 0.06);
  const levelH = usable / shelf.levels;
  for (let l = 1; l <= shelf.levels; l++) {
    const done = layerDone(shelf.id, l);
    const sp = layerTag(`第${l}层${done ? ' ✓' : ''}`, done);
    sp.position.set(0, base + (shelf.levels - l) * levelH + levelH * 0.5, d / 2 + 0.035);
    sp.userData = { type: 'layerLabel', shelfId: shelf.id, level: l };
    group.add(sp);
    layerLabels.push(sp);
  }
}

function focusShelf(shelfId) {
  const shelf = data.shelves.find(s => s.id === shelfId);
  const group = shelfGroups.get(shelfId);
  if (!shelf || !group) return;
  selectedShelf = shelfId;
  document.getElementById('shelfView')?.classList.add('focused');
  document.getElementById('app')?.classList.add('shelf-focus');
  const nav = document.querySelector('.bottom-nav');
  if (nav) nav.style.display = 'none';
  const missing = missingLevels(shelf);
  showLayerLabels(shelf);
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(group.quaternion).normalize();
  const targetPos = new THREE.Vector3(shelf.x, shelf.height / 2000, shelf.z);
  const camPos = targetPos.clone().addScaledVector(front, 1.05);
  camPos.y = Math.max(1.05, shelf.height / 1000 * 0.55);
  focusAnim = {
    t: 0,
    cam0: camera.position.clone(),
    cam1: camPos,
    target0: controls.target.clone(),
    target1: new THREE.Vector3(shelf.x, shelf.height / 2000, shelf.z),
  };
  const hint = document.getElementById('shelf3dHint');
  if (hint) {
    hint.textContent = missing.length
      ? `${shelf.id} · ${shelf.levels} 层 · 还缺 ${missing.length} 层：点击金色闪烁的层拍照`
      : `${shelf.id} · 照片已齐，可返回全景或补拍其他架`;
  }
}

function resetView() {
  selectedShelf = null;
  document.getElementById('shelfView')?.classList.remove('focused');
  document.getElementById('app')?.classList.remove('shelf-focus');
  const nav = document.querySelector('.bottom-nav');
  if (nav) nav.style.display = 'flex';
  clearLayerLabels();
  if (!data) return;
  const xs = data.shelves.map(s => s.x);
  const zs = data.shelves.map(s => s.z);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const cam1 = new THREE.Vector3(cx + 8, 14, cz + 15);
  focusAnim = {
    t: 0,
    cam0: camera.position.clone(),
    cam1,
    target0: controls.target.clone(),
    target1: new THREE.Vector3(cx, 1.0, cz),
  };
  const hint = document.getElementById('shelf3dHint');
  if (hint) hint.textContent = '点击书架 → 正面镜头 → 点击闪烁的层';
}

function bindPointer() {
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, t: Date.now() };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const dt = Date.now() - down.t;
    down = null;
    if (moved > 9 || dt > 650) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects([...layerMeshes, ...layerLabels], false);
    if (hits.length) {
      const { shelfId, level } = hits[0].object.userData;
      if (selectedShelf !== shelfId) {
        focusShelf(shelfId);
        return;
      }
      if (layerDone(shelfId, level)) {
        toast(`${shelfId} 第 ${level} 层照片已上传`);
        return;
      }
      openCapture(shelfId, level);
      return;
    }
    const all = [];
    for (const group of shelfGroups.values()) {
      for (const child of group.children) {
        if (child.userData && child.userData.type === 'shelf') all.push(child);
      }
    }
    const shelfHits = raycaster.intersectObjects(all, false);
    if (shelfHits.length) focusShelf(shelfHits[0].object.userData.shelfId);
  });
}

function resize() {
  if (!renderer || !canvasEl) return;
  const w = canvasEl.clientWidth || window.innerWidth;
  const h = canvasEl.clientHeight || window.innerHeight;
  if (w < 2 || h < 2) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function animate() {
  if (!running) return;
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  if (focusAnim) {
    focusAnim.t = Math.min(1, focusAnim.t + dt * 1.7);
    const e = 1 - Math.pow(1 - focusAnim.t, 3);
    camera.position.lerpVectors(focusAnim.cam0, focusAnim.cam1, e);
    controls.target.lerpVectors(focusAnim.target0, focusAnim.target1, e);
    if (focusAnim.t >= 1) focusAnim = null;
  }
  controls.update();
  for (const mesh of layerMeshes) {
    const done = layerDone(mesh.userData.shelfId, mesh.userData.level);
    if (!done) {
      mesh.material.opacity = 0.48 + 0.4 * (0.5 + 0.5 * Math.sin(t * 3.6 + mesh.userData.level));
    }
  }
  for (const [shelfId, halo] of haloes) {
    if (!halo.visible) continue;
    halo.material.opacity = 0.08 + 0.14 * (0.5 + 0.5 * Math.sin(t * 2.8 + shelfId.charCodeAt(1)));
  }
  renderer.render(scene, camera);
}

function openCapture(shelfId, level) {
  if (window.LibraryPortal) window.LibraryPortal.openCapture(shelfId, `L${level}`);
  else toast('正式拍照上传请在新版 Android APP 中使用，或打开省道协书架规划页');
}

async function startCaptureCamera() {
  const video = document.getElementById('captureVideo');
  const err = document.getElementById('captureError');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前 WebView 不支持相机');
    if (captureStream) captureStream.getTracks().forEach(t => t.stop());
    captureStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 }, height: { ideal: 1200 } },
    });
    video.srcObject = captureStream;
    await video.play();
  } catch (e) {
    err.textContent = '相机启动失败：' + e.message;
    err.className = 'micro err';
  }
}

function closeCapture() {
  const sheet = document.getElementById('captureSheet');
  if (sheet) sheet.classList.add('hidden');
  const video = document.getElementById('captureVideo');
  if (video) video.srcObject = null;
  if (captureStream) {
    captureStream.getTracks().forEach(t => t.stop());
    captureStream = null;
  }
}


function bindCapture() {
  document.getElementById('btnCaptureClose').addEventListener('click', closeCapture);
  document.getElementById('btnCaptureShoot').addEventListener('click', () => toast('请使用正式拍照上传页'));
  document.getElementById('btnShelf3dReset').addEventListener('click', resetView);
  document.getElementById('btnShelf3dReset2').addEventListener('click', resetView);
  document.getElementById('btnShelf3dBatch').addEventListener('click', () => {
    onlyMissing = !onlyMissing;
    for (const [id, group] of shelfGroups) {
      const shelf = data.shelves.find(s => s.id === id);
      const miss = shelf ? missingLevels(shelf).length : 0;
      group.visible = !onlyMissing || miss > 0;
    }
    updateHud();
    const first = data.shelves.find(s => missingLevels(s).length > 0);
    if (onlyMissing && first) focusShelf(first.id);
  });
}

async function activate() {
  if (!scene) {
    initScene();
    await load();
  }
  setTimeout(() => {
    resize();
    controls.update();
  }, 80);
}

function deactivate() {
  // Keep WebGL context; just stop the RAF loop to save battery.
  if (running) {
    running = false;
  }
}

window.Shelf3D = {
  activate() {
    try {
      if (!scene) {
        initScene();
        load().catch((e) => {
          console.error('[Shelf3D] load failed', e);
          const el = document.getElementById('shelf3dProgress');
          if (el) el.textContent = '书架数据加载失败：' + e.message;
        });
      }
      if (!running) {
        running = true;
        clock.getDelta();
        animate();
      }
      resize();
    } catch (e) {
      console.error('[Shelf3D] activate failed', e);
      const el = document.getElementById('shelf3dProgress');
      if (el) el.textContent = '3D 启动失败：' + e.message;
    }
  },
  deactivate,
  resize,
  setUploadBase(value) {
    // Formal upload origin is fixed; legacy LAN settings cannot redirect authentication.
    void value;
    void loadServerStatus();
  },
};

// Defer first initialization until the shelf view is opened.
if (document.getElementById('shelfView') && !document.getElementById('shelfView').hidden) {
  setTimeout(() => window.Shelf3D?.activate?.(), 0);
}
