(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const views = ["scanView", "resultView", "arView", "shelfView", "mapView", "aboutView"];
  const nav = document.querySelector(".bottom-nav");

  let catalogMap = new Map();
  let zones = null;
  let currentBook = null;
  let currentGroup = null;
  let stream = null;
  let scanVideo = null;
  let arVideo = null;
  let scanTimer = null;
  let scanReader = null;
  let scanCanvas = document.createElement("canvas");
  let scanning = false;
  let lastCode = "";
  let lastCodeAt = 0;

  function toast(text, ms = 2400) {
    const el = $("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), ms);
  }

  function showView(name) {
    views.forEach(id => {
      const el = $(id);
      if (!el) return;
      el.hidden = id !== name;
      if (id === name) el.scrollTop = 0;
    });
    const key = name === "scanView" ? "scan"
      : name === "shelfView" ? "shelf"
      : name === "mapView" ? "map"
      : name === "aboutView" ? "about" : "";
    document.querySelectorAll(".bottom-nav button").forEach(b => {
      b.classList.toggle("active", b.dataset.view === key);
    });
    nav.style.display = name === "arView" ? "none" : "flex";
    $("app").classList.toggle("ar-mode", name === "arView");
    if (name !== "scanView" && name !== "arView") stopCamera();
    if (name === "shelfView") {
      window.Shelf3D?.activate?.();
      setTimeout(() => window.Shelf3D?.resize?.(), 60);
    } else {
      document.getElementById("shelfView")?.classList.remove("focused");
      document.getElementById("app")?.classList.remove("shelf-focus");
      window.Shelf3D?.deactivate?.();
    }
    if (name === "aboutView") loadUploadSettings();
  }

  function normalizeIsbn(raw) {
    let s = String(raw || "").toUpperCase().replace(/[^0-9X]/g, "");
    if (s.length === 10) {
      let core = "978" + s.slice(0, 9);
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 ? 3 : 1);
      const check = (10 - (sum % 10)) % 10;
      return core + check;
    }
    return s;
  }

  function validIsbn13(s) {
    if (!/^\d{13}$/.test(s)) return false;
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
    return (10 - (sum % 10)) % 10 === Number(s[12]);
  }

  function lookup(raw) {
    const isbn = normalizeIsbn(raw);
    if (!isbn) return null;
    if (catalogMap.has(isbn)) return catalogMap.get(isbn);
    if (isbn.length === 13 && isbn.startsWith("978")) {
      const core = isbn.slice(3, 12);
      let sum = 0;
      for (let i = 0; i < 9; i++) sum += Number(core[i]) * (10 - i);
      const check = (11 - (sum % 11)) % 11;
      const isbn10 = core + (check === 10 ? "X" : check);
      if (catalogMap.has(isbn10)) return catalogMap.get(isbn10);
    }
    return null;
  }

  async function loadData() {
    try {
      const [c, z] = await Promise.all([
        fetch("./data/catalog.json").then(r => r.json()),
        fetch("./data/zones.json").then(r => r.json()),
      ]);
      zones = z;
      catalogMap = new Map();
      for (const b of (c.books || [])) {
        if (b.i) {
          catalogMap.set(b.i, b);
          if (b.i.length === 10) {
            const n = normalizeIsbn(b.i);
            if (n) catalogMap.set(n, b);
          }
        }
      }
    } catch (e) {
      console.error(e);
      toast("数据加载失败：" + e.message, 5000);
    }
  }

  function stopCamera() {
    if (scanTimer) {
      clearTimeout(scanTimer);
      scanTimer = null;
    }
    scanning = false;
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    [scanVideo, arVideo].forEach(v => {
      if (v) v.srcObject = null;
    });
  }

  async function startCamera(video, placeholderId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("当前 WebView 不支持摄像头，请用「手动输入」");
    }
    stopCamera();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
    video.srcObject = stream;
    await video.play();
    if (placeholderId) {
      const p = $(placeholderId);
      if (p) p.classList.add("hidden");
    }
    return stream;
  }

  function initReader() {
    if (scanReader) return scanReader;
    try {
      const hints = new Map();
      hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [
        ZXing.BarcodeFormat.EAN_13,
        ZXing.BarcodeFormat.EAN_8,
        ZXing.BarcodeFormat.CODE_128,
        ZXing.BarcodeFormat.QR_CODE,
      ]);
      hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
      scanReader = new ZXing.MultiFormatReader();
      scanReader.setHints(hints);
    } catch (e) {
      console.error("ZXing init failed", e);
      throw new Error("条码识别库未加载");
    }
    return scanReader;
  }

  function scanTick() {
    if (!scanning) return;
    if (scanVideo && scanVideo.readyState >= 2 && scanVideo.videoWidth) {
      const vw = scanVideo.videoWidth;
      const vh = scanVideo.videoHeight;
      const scale = Math.min(1, 900 / vw);
      const w = Math.max(1, Math.round(vw * scale));
      const h = Math.max(1, Math.round(vh * scale));
      if (scanCanvas.width !== w || scanCanvas.height !== h) {
        scanCanvas.width = w;
        scanCanvas.height = h;
      }
      const ctx = scanCanvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(scanVideo, 0, 0, w, h);
      try {
        const image = ctx.getImageData(0, 0, w, h);
        const source = new ZXing.RGBLuminanceSource(image.data, w, h);
        const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(source));
        const result = initReader().decode(bitmap);
        if (result && result.getText()) {
          onCode(result.getText());
        }
      } catch (e) {
        // NotFoundException is normal; ignore all decode failures silently.
      }
    }
    scanTimer = setTimeout(scanTick, 180);
  }

  function onCode(text) {
    const now = Date.now();
    if (text === lastCode && now - lastCodeAt < 2500) return;
    lastCode = text;
    lastCodeAt = now;
    const isbn = normalizeIsbn(text);
    $("scanStatus").textContent = "识别：" + isbn;
    if (navigator.vibrate) navigator.vibrate(60);
    const book = lookup(isbn);
    if (book) {
      stopCamera();
      currentBook = book;
      currentGroup = (zones && zones.groups && zones.groups[book.g]) || null;
      renderResult(book, isbn);
      showView("resultView");
    } else {
      toast("未找到：" + isbn + "，可能未录入或条码损坏", 4200);
      $("scanError").className = "status-line err";
      $("scanError").innerHTML = "<i></i><span>未找到该书；可手动核对，或先在电脑端补录。</span>";
    }
  }

  function shelfInfo(id) {
    return (zones && zones.shelves && zones.shelves[id]) || { label: "", free: 0 };
  }

  function recommend(groupCode) {
    const rule = (zones && zones.groups && zones.groups[groupCode]) || zones.groups.OTHER;
    const seen = new Set();
    const candidates = [];
    const add = (ids, priority) => {
      for (const id of (ids || [])) {
        if (seen.has(id)) continue;
        seen.add(id);
        const s = shelfInfo(id);
        candidates.push({ id, ...s, priority });
      }
    };
    add(rule.primary, "主区");
    add(rule.buffers, "缓冲");
    add(rule.other, "经书室/其他");
    candidates.sort((a, b) => {
      const sa = a.free + (a.priority === "主区" ? 0.15 : a.priority === "缓冲" ? 0.05 : 0);
      const sb = b.free + (b.priority === "主区" ? 0.15 : b.priority === "缓冲" ? 0.05 : 0);
      return sb - sa;
    });
    return { rule, candidates: candidates.filter(c => c.free > 0.05).slice(0, 4), all: candidates };
  }

  function renderResult(book, isbn) {
    const rec = recommend(book.g);
    const rule = rec.rule;
    const groupName = rule ? rule.name : (book.g || "待分类");
    const color = rule ? rule.color : "#8A837A";
    const area = rule ? rule.area : "缓冲区";
    const first = rec.candidates[0];
    const shelvesHtml = rec.candidates.length
      ? rec.candidates.map((s, i) => `<div class="shelf-item">
          <div class="code">${s.id}</div>
          <div class="desc"><b>${escapeHtml(s.label || "书架")}</b><br>${s.priority}${i === 0 ? " · 首选" : ""}</div>
          <div class="free">空 ${s.free.toFixed(1)}m</div>
        </div>`).join("")
      : `<div class="shelf-item"><div class="code">!</div><div class="desc">该系列架位已满，建议先用缓冲区，或联系馆员调整。</div></div>`;

    $("resultBody").innerHTML = `
      <div class="book-hero">
        <div class="kicker">SCAN RESULT · ${escapeHtml(normalizeIsbn(isbn))}</div>
        <h2>${escapeHtml(book.t || "未题名")}</h2>
        <div class="meta">${escapeHtml(book.a || "作者未录入")}<br>ISBN ${escapeHtml(normalizeIsbn(isbn))}</div>
        <span class="tag"><i style="background:${color}"></i>${escapeHtml(groupName)}</span>
        ${book.c ? `<span class="tag">${escapeHtml(book.c)}</span>` : ""}
      </div>
      <div class="card">
        <div class="zone-line">
          <div class="zone-icon">▥</div>
          <div><b>${escapeHtml(area)}</b><span>${escapeHtml(first ? "优先架 " + first.id + " · " + (first.label || "") : "先用缓冲区")}</span></div>
        </div>
        <div class="shelf-list">${shelvesHtml}</div>
        <div class="micro" style="margin-top:9px">推荐按“大类—系列—卷次”；同一系列不拆。当前为区/架级指引，精确到层需等逐层清点完成。</div>
      </div>
      <div class="stack" style="margin-top:10px">
        <button id="btnAr" class="btn primary block">AR 找架 · 相机叠加指引</button>
        <div class="row">
          <button id="btnShowMap" class="btn ghost" style="flex:1">看分区图</button>
          <button id="btnRescan" class="btn ghost" style="flex:1">扫下一本</button>
        </div>
      </div>
      <div class="card">
        <div class="micro" style="margin-bottom:6px"><b style="color:var(--ink)">放书顺序</b></div>
        <ol class="steps">${(rule && rule.steps ? rule.steps : ["先放缓冲区", "补录后再上架"]).map(s => `<li>${escapeHtml(s)}</li>`).join("")}</ol>
      </div>
    `;
    $("btnAr").addEventListener("click", () => openAr(book, rec));
    $("btnShowMap").addEventListener("click", () => { renderMap(book.g); showView("mapView"); });
    $("btnRescan").addEventListener("click", () => { resetScan(); showView("scanView"); });
  }

  async function openAr(book, rec) {
    const rule = rec.rule;
    const first = rec.candidates[0];
    currentBook = book;
    $("arTarget").innerHTML = `<div class="k">TARGET · ${escapeHtml(rule ? rule.short : "架")}</div>
      <b>${escapeHtml(first ? first.id : "缓冲区")}</b>
      <span>${escapeHtml(rule ? rule.area : "缓冲区")}</span>`;
    $("arTitle").textContent = first ? `前往 ${first.id} · ${first.label || ""}` : "前往缓冲区";
    $("arSteps").innerHTML = (rule && rule.steps ? rule.steps : ["先放缓冲区"]).map(s => `<li>${escapeHtml(s)}</li>`).join("");
    showView("arView");
    try {
      await startCamera($("arVideo"));
    } catch (e) {
      toast("相机启动失败：" + e.message, 3500);
    }
  }

  function renderMap(hitGroup) {
    const blocks = [
      { title: "A01–A08", sub: "政治党史 / 艺术 / 历史 / 理论", groups: ["POL", "ART", "HIS", "LIT"], side: "A 区前部" },
      { title: "A09–A20", sub: "道教 / 道藏 / 道医 / 中医 / 易学", groups: ["DAO", "MED", "RU"], side: "A 区中部" },
      { title: "A21–A26", sub: "乾隆大藏经 / 佛教", groups: ["FO", "REL"], side: "A 区后部" },
      { title: "A27–A28", sub: "全馆周转缓冲 · 不排满", groups: [], side: "缓冲区" },
      { title: "A29–A36", sub: "文史 / 社科 / 大套 / 儒学候选", groups: ["LIT", "HIS", "PHI", "RU"], side: "A 区后部" },
      { title: "A37–A40", sub: "线装古籍 / 国学经典", groups: [], side: "线装区" },
      { title: "B01–B06", sub: "小区域：道教研究 + 中华续道藏", groups: ["DAO"], side: "B 区前部" },
      { title: "B07–B13", sub: "经书室：经书 + 中华道藏", groups: ["DAO", "FO"], side: "B 区前部" },
      { title: "B14–B27", sub: "后库大套经书", groups: ["FO", "REL"], side: "B 区后部" },
    ];
    $("mapBody").innerHTML = `<div class="zone-map">${blocks.map(b => {
      const hit = hitGroup && b.groups.includes(hitGroup);
      return `<div class="zone-block${hit ? " hit" : ""}">
        <div class="bar"></div>
        <div class="txt"><b>${b.title}</b><span>${b.sub}</span></div>
        <div class="side">${hit ? "目标区" : b.side}</div>
      </div>`;
    }).join("")}</div>
    <div class="map-arrow"><div class="big">↗</div><div>从入口进入后，先看墙上的 A/B 区牌；A 区按前部→中部→后部走，B 区先小区域、再经书室、最后后库。</div></div>
    <div class="legend"><span>A 区 40 架</span><span>B 区 27 架</span><span>架顶为二级缓冲</span><span>先找区，再找架</span></div>`;
  }

  function resetScan() {
    stopCamera();
    lastCode = "";
    lastCodeAt = 0;
    $("scanPlaceholder").classList.remove("hidden");
    $("scanStatus").textContent = "待扫描";
    $("scanError").className = "status-line";
    $("scanError").innerHTML = "<i></i><span>相机权限被拒绝时，可用手动输入。</span>";
    $("btnStartScan").textContent = "开始扫码";
  }

  async function startScan() {
    try {
      $("scanError").className = "status-line";
      $("scanError").innerHTML = "<i></i><span>正在启动相机…</span>";
      await startCamera($("scanVideo"), "scanPlaceholder");
      initReader();
      scanning = true;
      $("btnStartScan").textContent = "停止扫码";
      $("scanStatus").textContent = "扫描中…";
      $("scanError").className = "status-line ok";
      $("scanError").innerHTML = "<i></i><span>已启动，请把书背条码放进框内。</span>";
      scanTick();
    } catch (e) {
      console.error(e);
      $("scanError").className = "status-line err";
      $("scanError").innerHTML = "<i></i><span>相机启动失败：" + escapeHtml(e.message) + "。可用手动输入。</span>";
      toast("相机不可用，请手动输入 ISBN", 3500);
    }
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function uploadBase() {
    return 'https://gddaoist.org.cn';
  }

  function loadUploadSettings() {
    const input = $("uploadBase");
    if (input) input.value = uploadBase();
    const stateEl = $("uploadBaseState");
    if (stateEl) stateEl.textContent = '';
  }

  function testUploadSettings() {
    const state = $("uploadBaseState");
    if (window.LibraryPortal) { window.LibraryPortal.refreshPhotos(); if (state) state.textContent = '正在同步省道协照片状态…'; }
    else if (state) state.textContent = '请在新版 Android APP 中使用正式上传功能';
  }

  function bind() {
    window.appToast = toast;
    window.appUploadBase = uploadBase;
    document.querySelectorAll(".bottom-nav button").forEach(b => {
      b.addEventListener("click", () => {
        const v = b.dataset.view;
        if (v === "map") renderMap(currentBook ? currentBook.g : null);
        if (v === "shelf") {
          showView("shelfView");
          return;
        }
        showView(v === "scan" ? "scanView" : v === "map" ? "mapView" : "aboutView");
      });
    });
    $("btnStartScan").addEventListener("click", () => {
      if (scanning) {
        stopCamera();
        $("btnStartScan").textContent = "开始扫码";
        $("scanStatus").textContent = "已停止";
      } else {
        startScan();
      }
    });
    $("btnManual").addEventListener("click", () => $("manualBox").classList.toggle("show"));
    $("btnManualGo").addEventListener("click", () => {
      const v = $("manualInput").value.trim();
      if (!v) return toast("请输入 ISBN");
      const isbn = normalizeIsbn(v);
      if (!validIsbn13(isbn) && !lookup(v)) {
        toast("ISBN 格式不正确");
        return;
      }
      const book = lookup(v);
      if (!book) return toast("未找到这本书，可能未录入");
      currentBook = book;
      currentGroup = zones.groups[book.g] || null;
      renderResult(book, isbn);
      showView("resultView");
    });
    $("manualInput").addEventListener("keydown", e => { if (e.key === "Enter") $("btnManualGo").click(); });
    $("btnResultBack").addEventListener("click", () => { resetScan(); showView("scanView"); });
    $("btnArClose").addEventListener("click", () => { stopCamera(); showView("resultView"); });
    $("btnArDone").addEventListener("click", () => {
      stopCamera();
      toast("已到架位，按架标签核对后放书");
      showView("resultView");
    });
    $("btnArMap").addEventListener("click", () => { stopCamera(); renderMap(currentBook ? currentBook.g : null); showView("mapView"); });
    $("btnSaveUploadBase").addEventListener("click", () => {
      if (window.LibraryPortal) window.LibraryPortal.openCapture('A01', 'whole');
      else toast('请在新版 Android APP 中登录上传，或打开省道协书架规划页');
    });
      $("btnSceneTalk").addEventListener("click", () => {
        if (window.LibraryPortal && window.LibraryPortal.openScene) window.LibraryPortal.openScene();
        else toast('请升级至v0.4，或在官网图书馆打开“现场视频／AI对话”');
      });
      $("btnSceneTop").addEventListener("click", () => {
        stopCamera();
        if (window.LibraryPortal && window.LibraryPortal.openScene) window.LibraryPortal.openScene();
        else toast('请升级至v0.4，或在官网图书馆打开“现场视频／AI对话”');
      });
  }

  async function main() {
    bind();
    scanVideo = $("scanVideo");
    arVideo = $("arVideo");
    await loadData();
    renderMap(null);
    $("scanStatus").textContent = catalogMap.size ? "待扫描 · " + catalogMap.size.toLocaleString() + " 条" : "数据未加载";
  }

  main();
})();
