/* ============================================================================
 * mario-stage-3d.js
 * 零外部 .glb / 零 Sculta MCP 之輕量 Three.js 程式化 3D 關卡引擎
 * - 3 款日式瑪利歐風格低面數 3D 物件：
 *   1. normal : 金黃色問號方塊（一般關卡）
 *   2. castle : 紅磚城堡塔樓（期中／期末重點關卡）
 *   3. star   : 旋轉金屬星星獎盃（100 分 5/5 完美通關標記）
 * - 跨裝置低記憶體防崩潰：
 *   - 全域單一 WebGL Context（切換頁面／隱藏分頁確實 dispose 幾何、材質、貼圖與渲染器）
 *   - 若不支援 WebGL、效能受限或離線載入失敗，自動無縫切換為純 CSS 3D ＋ 像素風 SVG
 * ============================================================================ */
(function (global) {
  'use strict';

  var THREE_CDN_URL = 'https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js';
  var THREE_LOAD_TIMEOUT_MS = 2500;
  var VIEW_W = 360;
  var VIEW_H = 196;

  var state = {
    hostEl: null,
    mode: 'idle', // 'idle' | 'webgl' | 'css3d'
    nodes: [],
    onNodeClick: null,
    renderer: null,
    scene: null,
    camera: null,
    canvas: null,
    entries: [],
    rafId: null,
    lastTime: 0,
    paused: false,
    activeWebGLContexts: 0,
    disposedCount: 0,
    mountToken: 0,
    sharedTextures: [],
    resizeObserver: null,
    pointerHandler: null,
    contextLostHandler: null,
    threeLoading: null,
    threeFailed: false,
    gfxTier: 'lite'
  };

  function isReducedMotion() {
    try {
      return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function isLowMemoryDevice() {
    try {
      var mem = (typeof navigator !== 'undefined' && typeof navigator.deviceMemory === 'number')
        ? navigator.deviceMemory : null;
      if (mem !== null && mem <= 2) return true;
      var saveData = !!(typeof navigator !== 'undefined' && navigator.connection && navigator.connection.saveData);
      if (saveData) return true;
    } catch (e) {}
    return false;
  }

  var webglSupportCache = null;

  function probeWebGLSupport() {
    if (webglSupportCache !== null) return webglSupportCache;
    try {
      var testCanvas = document.createElement('canvas');
      var gl = testCanvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
               testCanvas.getContext('experimental-webgl');
      if (!gl) {
        webglSupportCache = false;
        return false;
      }
      var ext = gl.getExtension && gl.getExtension('WEBGL_lose_context');
      if (ext && typeof ext.loseContext === 'function') {
        try { ext.loseContext(); } catch (e) {}
      }
      webglSupportCache = true;
      return true;
    } catch (e) {
      webglSupportCache = false;
      return false;
    }
  }

  function shouldUseWebGL(gfxTier) {
    if (gfxTier !== 'full') return false;
    if (isReducedMotion() || isLowMemoryDevice()) return false;
    if (state.threeFailed) return false;
    return probeWebGLSupport();
  }

  function loadThreeAsync() {
    if (global.THREE && typeof global.THREE.WebGLRenderer === 'function') {
      return Promise.resolve(global.THREE);
    }
    if (state.threeFailed) return Promise.resolve(null);
    if (state.threeLoading) return state.threeLoading;

    state.threeLoading = new Promise(function (resolve) {
      if (typeof document === 'undefined' || !document.head) {
        state.threeFailed = true;
        resolve(null);
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        state.threeFailed = true;
        resolve(null);
        return;
      }
      var settled = false;
      var script = document.createElement('script');
      script.src = THREE_CDN_URL;
      script.async = true;
      script.crossOrigin = 'anonymous';

      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        state.threeFailed = true;
        resolve(null);
      }, THREE_LOAD_TIMEOUT_MS);

      script.onload = function () {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        if (global.THREE && typeof global.THREE.WebGLRenderer === 'function') {
          resolve(global.THREE);
        } else {
          state.threeFailed = true;
          resolve(null);
        }
      };
      script.onerror = function () {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        state.threeFailed = true;
        resolve(null);
      };
      document.head.appendChild(script);
    });
    return state.threeLoading;
  }

  // ---------- 像素風 SVG（CSS 3D 降級與零延遲首屏顯示） ----------
  function pixelQuestionBlockSvg(variant) {
    var locked = variant === 'locked';
    var topBg = locked ? '#64748b' : '#facc15';
    var midBg = locked ? '#475569' : '#f59e0b';
    var border = locked ? '#1e293b' : '#92400e';
    var hi = locked ? '#94a3b8' : '#fef08a';
    var qColor = locked ? '#cbd5e1' : '#ffffff';
    return '<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" aria-hidden="true">' +
      '<rect x="2" y="2" width="28" height="28" fill="' + border + '"/>' +
      '<rect x="4" y="4" width="24" height="24" fill="' + midBg + '"/>' +
      '<rect x="4" y="4" width="22" height="22" fill="' + topBg + '"/>' +
      '<rect x="4" y="4" width="22" height="2" fill="' + hi + '"/>' +
      '<rect x="4" y="4" width="2" height="22" fill="' + hi + '"/>' +
      // 四角鉚釘
      '<rect x="6" y="6" width="2" height="2" fill="' + border + '"/>' +
      '<rect x="24" y="6" width="2" height="2" fill="' + border + '"/>' +
      '<rect x="6" y="24" width="2" height="2" fill="' + border + '"/>' +
      '<rect x="24" y="24" width="2" height="2" fill="' + border + '"/>' +
      // 陰影與像素「?」
      '<path d="M12 9h8v2h2v5h-2v2h-3v3h-3v-4h3v-2h2v-3h-5v2h-3v-3h1zM14 23h4v3h-4z" fill="' + border + '" transform="translate(1 1)"/>' +
      '<path d="M12 9h8v2h2v5h-2v2h-3v3h-3v-4h3v-2h2v-3h-5v2h-3v-3h1zM14 23h4v3h-4z" fill="' + qColor + '"/>' +
    '</svg>';
  }

  function pixelBrickCastleSvg() {
    return '<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" aria-hidden="true">' +
      // 旗桿與紅旗
      '<rect x="17" y="2" width="2" height="10" fill="#e2e8f0"/>' +
      '<rect x="16" y="1" width="4" height="2" fill="#facc15"/>' +
      '<polygon points="19,3 28,6 19,9" fill="#ef4444"/>' +
      // 上層塔樓與城垛
      '<rect x="10" y="9" width="4" height="4" fill="#dc2626"/>' +
      '<rect x="16" y="9" width="4" height="4" fill="#dc2626"/>' +
      '<rect x="22" y="9" width="4" height="4" fill="#dc2626"/>' +
      '<rect x="10" y="13" width="16" height="8" fill="#b91c1c"/>' +
      '<rect x="11" y="14" width="6" height="2" fill="#ef4444"/>' +
      '<rect x="19" y="14" width="6" height="2" fill="#ef4444"/>' +
      '<rect x="15" y="16" width="6" height="4" fill="#1e293b"/>' +
      // 主城牆與城垛
      '<rect x="4" y="18" width="4" height="4" fill="#dc2626"/>' +
      '<rect x="10" y="18" width="4" height="4" fill="#dc2626"/>' +
      '<rect x="22" y="18" width="4" height="4" fill="#dc2626"/>' +
      '<rect x="28" y="18" width="4" height="4" fill="#dc2626"/>' +
      '<rect x="4" y="21" width="28" height="13" fill="#b91c1c"/>' +
      // 像素磚縫
      '<rect x="5" y="22" width="7" height="3" fill="#ef4444"/>' +
      '<rect x="14" y="22" width="8" height="3" fill="#ef4444"/>' +
      '<rect x="24" y="22" width="7" height="3" fill="#ef4444"/>' +
      '<rect x="5" y="27" width="6" height="3" fill="#dc2626"/>' +
      '<rect x="25" y="27" width="6" height="3" fill="#dc2626"/>' +
      // 城門拱門
      '<path d="M13 34V26h2v-2h6v2h2v8z" fill="#0f172a"/>' +
      '<rect x="15" y="26" width="6" height="8" fill="#1e293b"/>' +
    '</svg>';
  }

  function pixelStarTrophySvg() {
    return '<svg viewBox="0 0 34 34" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" aria-hidden="true">' +
      // 獎盃底座
      '<rect x="10" y="28" width="14" height="4" fill="#92400e"/>' +
      '<rect x="11" y="27" width="12" height="2" fill="#f59e0b"/>' +
      '<rect x="15" y="23" width="4" height="4" fill="#d97706"/>' +
      // 金屬五角星
      '<polygon points="17,2 21,10 30,11 23,17 25,25 17,21 9,25 11,17 4,11 13,10" fill="#facc15" stroke="#92400e" stroke-width="1.8" stroke-linejoin="miter"/>' +
      // 高光與經典雙眼
      '<polygon points="17,5 19.5,10.5 25,11.5 17,14" fill="#fef9c3" opacity=".85"/>' +
      '<rect x="14" y="13" width="2" height="4" fill="#1e293b"/>' +
      '<rect x="18" y="13" width="2" height="4" fill="#1e293b"/>' +
    '</svg>';
  }

  function escAttr(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function normalizeObjectType(raw) {
    return (raw === 'castle' || raw === 'star' || raw === 'normal') ? raw : 'normal';
  }

  function renderCss3DFallback(hostEl, nodes, onNodeClick) {
    if (!hostEl) return;
    state.mode = 'css3d';
    var html = '<div class="stage-3d-css-layer" data-render-mode="css3d">';
    (nodes || []).forEach(function (n, idx) {
      var leftPct = ((n.x / VIEW_W) * 100).toFixed(3);
      var topPct = ((n.y / VIEW_H) * 100).toFixed(3);
      var type = normalizeObjectType(n.objectType);
      var variant = n.locked ? 'locked' : (n.current ? 'current' : 'ready');
      var svgMarkup = type === 'castle'
        ? pixelBrickCastleSvg()
        : (type === 'star' ? pixelStarTrophySvg() : pixelQuestionBlockSvg(variant));

      var cls = 'stage-3d-css-node stage-type-' + type + ' stage-state-' + variant;
      html += '<button type="button" class="' + cls + '" data-stage3d-idx="' + idx + '" ' +
        'style="left:' + leftPct + '%;top:' + topPct + '%" ' +
        'aria-label="' + escAttr(n.label || ('關卡 ' + (idx + 1))) + '">' +
        '<span class="stage-3d-css-body">' + svgMarkup + '</span>' +
        '</button>';
    });
    html += '</div>';
    hostEl.innerHTML = html;

    var layer = hostEl.querySelector('.stage-3d-css-layer');
    if (layer) {
      layer.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-stage3d-idx]') : null;
        if (!btn) return;
        var idx = Number(btn.getAttribute('data-stage3d-idx'));
        bounceNode(idx);
        if (typeof onNodeClick === 'function') onNodeClick(idx, btn);
      });
    }
  }

  // ---------- Three.js 程式化紋理與低面數幾何產生器（零外部 GLB） ----------
  function createToonGradientMap(THREE) {
    if (!THREE || typeof THREE.DataTexture !== 'function') return null;
    try {
      var data = new Uint8Array([
        96, 96, 96, 255,
        184, 184, 184, 255,
        255, 255, 255, 255
      ]);
      var tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      state.sharedTextures.push(tex);
      return tex;
    } catch (e) {
      return null;
    }
  }

  function makeCartoonMat(THREE, opts, toonGrad) {
    var cfg = Object.assign({}, opts || {});
    if (toonGrad && typeof THREE.MeshToonMaterial === 'function') {
      cfg.gradientMap = toonGrad;
      delete cfg.roughness;
      delete cfg.metalness;
      return new THREE.MeshToonMaterial(cfg);
    }
    delete cfg.roughness;
    delete cfg.metalness;
    cfg.flatShading = true;
    return new THREE.MeshLambertMaterial(cfg);
  }

  function createQuestionTexture(THREE, locked) {
    var c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    var g = c.getContext('2d');
    g.fillStyle = locked ? '#475569' : '#f59e0b';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = locked ? '#64748b' : '#facc15';
    g.fillRect(4, 4, 56, 56);
    g.fillStyle = locked ? '#94a3b8' : '#fef08a';
    g.fillRect(4, 4, 56, 4);
    g.fillRect(4, 4, 4, 56);
    g.fillStyle = locked ? '#1e293b' : '#92400e';
    g.fillRect(0, 0, 64, 4);
    g.fillRect(0, 60, 64, 4);
    g.fillRect(0, 0, 4, 64);
    g.fillRect(60, 0, 4, 64);
    // 四角鉚釘
    [[8, 8], [50, 8], [8, 50], [50, 50]].forEach(function (pt) {
      g.fillRect(pt[0], pt[1], 6, 6);
    });
    // 像素「?」陰影與主體
    function drawQ(ox, oy, color) {
      g.fillStyle = color;
      g.fillRect(20 + ox, 14 + oy, 24, 6);
      g.fillRect(16 + ox, 18 + oy, 8, 10);
      g.fillRect(38 + ox, 18 + oy, 8, 14);
      g.fillRect(28 + ox, 28 + oy, 12, 6);
      g.fillRect(28 + ox, 32 + oy, 8, 8);
      g.fillRect(28 + ox, 44 + oy, 8, 8);
    }
    drawQ(3, 3, locked ? '#0f172a' : '#78350f');
    drawQ(0, 0, locked ? '#e2e8f0' : '#ffffff');

    var tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    state.sharedTextures.push(tex);
    return tex;
  }

  function createBrickTexture(THREE) {
    var c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    var g = c.getContext('2d');
    g.fillStyle = '#fef3c7'; // 磚縫灰漿
    g.fillRect(0, 0, 64, 64);
    var rowH = 16;
    for (var row = 0; row < 4; row++) {
      var offset = (row % 2) * 16;
      for (var col = -1; col < 3; col++) {
        var bx = col * 32 + offset;
        var by = row * rowH;
        g.fillStyle = ((row + col) % 2 === 0) ? '#dc2626' : '#b91c1c';
        g.fillRect(bx + 2, by + 2, 28, rowH - 4);
        g.fillStyle = '#f87171';
        g.fillRect(bx + 2, by + 2, 28, 3);
      }
    }
    var tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    state.sharedTextures.push(tex);
    return tex;
  }

  function createQuestionBlockMesh(THREE, locked, isCurrent, toonGrad, sharedCache) {
    var group = new THREE.Group();
    var texKey = locked ? 'qLocked' : 'qOpen';
    var tex = (sharedCache && sharedCache[texKey])
      ? sharedCache[texKey]
      : createQuestionTexture(THREE, locked);
    if (sharedCache && !sharedCache[texKey]) sharedCache[texKey] = tex;
    var geom = (sharedCache && sharedCache.qBoxGeom)
      ? sharedCache.qBoxGeom
      : new THREE.BoxGeometry(19, 19, 19);
    if (sharedCache && !sharedCache.qBoxGeom) sharedCache.qBoxGeom = geom;
    var mat = makeCartoonMat(THREE, {
      map: tex,
      emissive: isCurrent ? 0xb45309 : 0x000000,
      emissiveIntensity: isCurrent ? 0.28 : 0
    }, toonGrad);
    var cube = new THREE.Mesh(geom, mat);
    group.add(cube);

    if (isCurrent) {
      var ringGeom = new THREE.TorusGeometry(13.5, 1.3, 6, 18);
      var ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 });
      var ring = new THREE.Mesh(ringGeom, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -9;
      group.add(ring);
    }
    return group;
  }

  function createBrickCastleMesh(THREE, toonGrad) {
    var group = new THREE.Group();
    var brickTex = createBrickTexture(THREE);
    var brickMat = makeCartoonMat(THREE, { map: brickTex }, toonGrad);
    var darkMat = makeCartoonMat(THREE, { color: 0x0f172a }, toonGrad);
    var poleMat = makeCartoonMat(THREE, { color: 0xe2e8f0 }, toonGrad);
    var goldMat = makeCartoonMat(THREE, { color: 0xfacc15, emissive: 0x92400e, emissiveIntensity: 0.22 }, toonGrad);
    var flagMat = makeCartoonMat(THREE, { color: 0xef4444, side: THREE.DoubleSide }, toonGrad);

    // 主城牆
    var base = new THREE.Mesh(new THREE.BoxGeometry(24, 15, 18), brickMat);
    base.position.y = -2;
    group.add(base);

    // 上層塔樓
    var tower = new THREE.Mesh(new THREE.BoxGeometry(14, 11, 13), brickMat);
    tower.position.y = 9.5;
    group.add(tower);

    // 城垛（低面數方塊齒）
    var merlonGeom = new THREE.BoxGeometry(4.2, 3.6, 4.2);
    [[-9.5, 7, 6.5], [9.5, 7, 6.5], [-9.5, 7, -6.5], [9.5, 7, -6.5],
     [-4.8, 16.5, 4.2], [4.8, 16.5, 4.2], [-4.8, 16.5, -4.2], [4.8, 16.5, -4.2]].forEach(function (p) {
      var m = new THREE.Mesh(merlonGeom, brickMat);
      m.position.set(p[0], p[1], p[2]);
      group.add(m);
    });

    // 城門
    var door = new THREE.Mesh(new THREE.BoxGeometry(7, 9, 2), darkMat);
    door.position.set(0, -5, 8.6);
    group.add(door);

    // 旗桿＋金球＋紅旗
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 13, 6), poleMat);
    pole.position.set(0, 21.5, 0);
    group.add(pole);

    var ball = new THREE.Mesh(new THREE.SphereGeometry(1.7, 8, 6), goldMat);
    ball.position.set(0, 28.2, 0);
    group.add(ball);

    var flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0);
    flagShape.lineTo(9.5, -2.8);
    flagShape.lineTo(0, -5.8);
    flagShape.closePath();
    var flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), flagMat);
    flag.position.set(0.6, 27.2, 0);
    group.add(flag);

    group.position.y = -3;
    return group;
  }

  function createStarTrophyMesh(THREE, toonGrad) {
    var group = new THREE.Group();
    var goldMat = makeCartoonMat(THREE, {
      color: 0xffd700,
      emissive: 0x92400e,
      emissiveIntensity: 0.3
    }, toonGrad);
    var pedMat = makeCartoonMat(THREE, {
      color: 0xd97706
    }, toonGrad);
    var eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

    // 獎盃圓形底座與支架（低面數）
    var ped = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 9, 4.5, 10), pedMat);
    ped.position.y = -11;
    group.add(ped);

    var stem = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, 4.5, 8), goldMat);
    stem.position.y = -7;
    group.add(stem);

    // 五角星星幾何（ExtrudeGeometry 低分段）
    var starShape = new THREE.Shape();
    var outerR = 11.2;
    var innerR = 5.0;
    for (var i = 0; i < 10; i++) {
      var r = (i % 2 === 0) ? outerR : innerR;
      var a = (i * Math.PI) / 5 + Math.PI / 2;
      var sx = Math.cos(a) * r;
      var sy = Math.sin(a) * r;
      if (i === 0) starShape.moveTo(sx, sy);
      else starShape.lineTo(sx, sy);
    }
    starShape.closePath();

    var starGeom = new THREE.ExtrudeGeometry(starShape, {
      depth: 3.6,
      bevelEnabled: true,
      bevelThickness: 0.9,
      bevelSize: 0.7,
      bevelSegments: 1,
      curveSegments: 1
    });
    starGeom.center();
    var starMesh = new THREE.Mesh(starGeom, goldMat);
    starMesh.position.y = 4.2;
    group.add(starMesh);

    // 經典瑪利歐星星雙眼
    var eyeGeom = new THREE.BoxGeometry(1.4, 3.6, 0.8);
    var eyeL = new THREE.Mesh(eyeGeom, eyeMat);
    eyeL.position.set(-2.3, 4.8, 2.75);
    var eyeR = new THREE.Mesh(eyeGeom, eyeMat);
    eyeR.position.set(2.3, 4.8, 2.75);
    group.add(eyeL);
    group.add(eyeR);

    return group;
  }

  function buildWebGLScene(THREE, hostEl, nodes, onNodeClick, gfxTier) {
    disposeWebGLOnly();
    if (!hostEl) return false;

    var rect = hostEl.getBoundingClientRect();
    var width = Math.max(240, Math.round(rect.width || VIEW_W));
    var height = Math.max(120, Math.round(rect.height || VIEW_H));
    var dpr = Math.min(global.devicePixelRatio || 1, gfxTier === 'full' ? 1.5 : 1.25);

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: dpr <= 1.25,
        depth: true,
        stencil: false,
        powerPreference: 'low-power',
        preserveDrawingBuffer: false
      });
    } catch (e) {
      return false;
    }

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = false;
    if (typeof renderer.setClearColor === 'function') {
      renderer.setClearColor(0x000000, 0);
    }

    var canvas = renderer.domElement;
    canvas.className = 'stage-3d-webgl-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';

    var scene = new THREE.Scene();
    var camera = new THREE.OrthographicCamera(0, VIEW_W, 0, -VIEW_H, -200, 200);
    camera.position.set(0, 0, 100);
    camera.lookAt(0, 0, 0);

    // 均勻明亮玩具日光三點打光（無即時陰影貼圖，維持低記憶體）
    var hemi = new THREE.HemisphereLight(0xffffff, 0x2563eb, 1.32);
    scene.add(hemi);
    var keyLight = new THREE.DirectionalLight(0xfffef0, 1.15);
    keyLight.position.set(120, 170, 140);
    scene.add(keyLight);
    var rimLight = new THREE.DirectionalLight(0xfde047, 0.5);
    rimLight.position.set(-100, -70, 95);
    scene.add(rimLight);

    var toonGrad = createToonGradientMap(THREE);
    var sharedCache = {};
    var entries = [];
    (nodes || []).forEach(function (n, idx) {
      var type = normalizeObjectType(n.objectType);
      var meshGroup = type === 'castle'
        ? createBrickCastleMesh(THREE, toonGrad)
        : (type === 'star' ? createStarTrophyMesh(THREE, toonGrad) : createQuestionBlockMesh(THREE, !!n.locked, !!n.current, toonGrad, sharedCache));

      meshGroup.position.set(n.x, -n.y, 0);
      meshGroup.rotation.x = type === 'castle' ? 0.24 : 0.28;
      meshGroup.rotation.y = type === 'castle' ? -0.32 : (idx * 0.45);
      meshGroup.userData = { nodeIdx: idx, objectType: type };
      scene.add(meshGroup);

      entries.push({
        idx: idx,
        type: type,
        baseX: n.x,
        baseY: -n.y,
        current: !!n.current,
        locked: !!n.locked,
        group: meshGroup,
        bounceT: 0,
        phase: idx * 0.9
      });
    });

    hostEl.innerHTML = '';
    hostEl.appendChild(canvas);

    state.renderer = renderer;
    state.scene = scene;
    state.camera = camera;
    state.canvas = canvas;
    state.entries = entries;
    state.mode = 'webgl';
    state.activeWebGLContexts = 1;
    state.paused = false;

    // 觸控與滑鼠點擊偵測（Raycaster）
    var raycaster = new THREE.Raycaster();
    var pointer = new THREE.Vector2();
    state.pointerHandler = function (ev) {
      if (!state.canvas || !state.camera) return;
      var r = state.canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      pointer.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
      pointer.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
      raycaster.setFromCamera(pointer, state.camera);
      var targets = state.entries.map(function (it) { return it.group; });
      var hits = raycaster.intersectObjects(targets, true);
      if (hits && hits.length) {
        var obj = hits[0].object;
        while (obj && (obj.userData == null || obj.userData.nodeIdx == null) && obj.parent) {
          obj = obj.parent;
        }
        if (obj && obj.userData && typeof obj.userData.nodeIdx === 'number') {
          var hitIdx = obj.userData.nodeIdx;
          bounceNode(hitIdx);
          if (typeof onNodeClick === 'function') onNodeClick(hitIdx, state.canvas);
        }
      }
    };
    canvas.addEventListener('click', state.pointerHandler);

    // WebGL Context Lost 自動無縫降級，絕不崩潰
    state.contextLostHandler = function (ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      disposeWebGLOnly();
      renderCss3DFallback(state.hostEl, state.nodes, state.onNodeClick);
    };
    canvas.addEventListener('webglcontextlost', state.contextLostHandler, false);

    // 響應式尺寸追蹤
    if (typeof ResizeObserver !== 'undefined') {
      state.resizeObserver = new ResizeObserver(function () {
        if (!state.renderer || !state.hostEl) return;
        var nr = state.hostEl.getBoundingClientRect();
        if (nr.width > 10 && nr.height > 10) {
          state.renderer.setSize(Math.round(nr.width), Math.round(nr.height), false);
        }
      });
      state.resizeObserver.observe(hostEl);
    }

    // 動畫主迴圈（lite 級節流至 ~30fps、full 級 60fps，暫停或切背景時真停 rAF 零空轉）
    var minFrameMs = gfxTier === 'full' ? 16 : 33;
    state.lastTime = 0;
    function tick(now) {
      if (state.mode !== 'webgl' || !state.renderer || !state.scene || !state.camera) {
        state.rafId = null;
        return;
      }
      if (state.paused || (typeof document !== 'undefined' && document.hidden)) {
        state.rafId = null;
        return;
      }
      state.rafId = global.requestAnimationFrame(tick);
      if (state.lastTime && (now - state.lastTime) < minFrameMs) return;
      var dt = state.lastTime ? Math.min(0.05, (now - state.lastTime) / 1000) : 0.016;
      state.lastTime = now;
      var tSec = now * 0.001;

      for (var i = 0; i < state.entries.length; i++) {
        var e = state.entries[i];
        var g = e.group;
        if (e.type === 'star') {
          g.rotation.y += dt * 1.45;
          g.position.y = e.baseY + Math.sin(tSec * 2.6 + e.phase) * 2.2;
        } else if (e.type === 'castle') {
          g.rotation.y = -0.32 + Math.sin(tSec * 0.9) * 0.16;
          g.position.y = e.baseY;
        } else {
          g.rotation.y += dt * (e.current ? 0.95 : 0.52);
          g.position.y = e.baseY + (e.current ? Math.sin(tSec * 3.1 + e.phase) * 2.4 : 0);
        }

        // 點擊彈跳回饋（卡通 Squash & Stretch 彈性頂磚塊）
        if (e.bounceT > 0) {
          e.bounceT = Math.max(0, e.bounceT - dt * 2.5);
          var p = 1 - e.bounceT;
          var hop = Math.sin(p * Math.PI) * 11.5;
          var stretch = Math.sin(p * Math.PI * 2) * 0.16;
          var sy = 1 + Math.max(-0.14, stretch);
          var sxz = 1 - stretch * 0.55;
          g.position.y += hop;
          g.scale.set(sxz, sy, sxz);
          g.rotation.y += dt * 4.5;
        } else {
          g.scale.set(1, 1, 1);
        }
      }
      state.renderer.render(state.scene, state.camera);
    }
    state.tickFn = tick;
    state.rafId = global.requestAnimationFrame(tick);
    return true;
  }

  function disposeMaterial(mat) {
    if (!mat) return;
    if (Array.isArray(mat)) {
      mat.forEach(disposeMaterial);
      return;
    }
    try {
      if (mat.map && typeof mat.map.dispose === 'function') mat.map.dispose();
      if (typeof mat.dispose === 'function') mat.dispose();
    } catch (e) {}
  }

  function disposeWebGLOnly() {
    if (state.rafId != null) {
      try { global.cancelAnimationFrame(state.rafId); } catch (e) {}
      state.rafId = null;
    }
    if (state.resizeObserver) {
      try { state.resizeObserver.disconnect(); } catch (e) {}
      state.resizeObserver = null;
    }
    if (state.canvas) {
      if (state.pointerHandler) {
        try { state.canvas.removeEventListener('click', state.pointerHandler); } catch (e) {}
      }
      if (state.contextLostHandler) {
        try { state.canvas.removeEventListener('webglcontextlost', state.contextLostHandler, false); } catch (e) {}
      }
    }
    state.pointerHandler = null;
    state.contextLostHandler = null;

    if (state.scene) {
      try {
        state.scene.traverse(function (obj) {
          if (obj.geometry && typeof obj.geometry.dispose === 'function') {
            obj.geometry.dispose();
          }
          if (obj.material) disposeMaterial(obj.material);
        });
      } catch (e) {}
    }
    if (state.sharedTextures.length) {
      state.sharedTextures.forEach(function (tex) {
        try { if (tex && typeof tex.dispose === 'function') tex.dispose(); } catch (e) {}
      });
      state.sharedTextures = [];
    }
    if (state.renderer) {
      try {
        if (state.renderer.renderLists && typeof state.renderer.renderLists.dispose === 'function') {
          state.renderer.renderLists.dispose();
        }
        state.renderer.dispose();
        if (typeof state.renderer.forceContextLoss === 'function') {
          state.renderer.forceContextLoss();
        }
      } catch (e) {}
      state.disposedCount += 1;
    }
    if (state.canvas && state.canvas.parentNode) {
      try { state.canvas.parentNode.removeChild(state.canvas); } catch (e) {}
    }
    state.renderer = null;
    state.scene = null;
    state.camera = null;
    state.canvas = null;
    state.entries = [];
    state.tickFn = null;
    state.activeWebGLContexts = 0;
  }

  function bounceNode(idx) {
    var safeIdx = Math.floor(Number(idx));
    if (!isFinite(safeIdx) || safeIdx < 0) return;
    if (state.mode === 'webgl') {
      for (var i = 0; i < state.entries.length; i++) {
        if (state.entries[i].idx === safeIdx) {
          state.entries[i].bounceT = 1.0;
          break;
        }
      }
      return;
    }
    if (state.hostEl) {
      var btn = state.hostEl.querySelector('[data-stage3d-idx="' + safeIdx + '"]');
      if (btn && !isReducedMotion() && state.gfxTier !== 'off') {
        btn.classList.remove('stage-3d-bounce');
        try { void btn.offsetWidth; } catch (e) {}
        btn.classList.add('stage-3d-bounce');
        setTimeout(function () {
          if (btn && btn.classList) btn.classList.remove('stage-3d-bounce');
        }, 440);
      }
    }
  }

  function mount(options) {
    var opts = options || {};
    var hostEl = opts.hostEl;
    if (!hostEl) return { mode: 'idle' };

    state.mountToken += 1;
    var myToken = state.mountToken;
    state.hostEl = hostEl;
    state.nodes = Array.isArray(opts.nodes) ? opts.nodes : [];
    state.onNodeClick = typeof opts.onNodeClick === 'function' ? opts.onNodeClick : null;
    state.gfxTier = opts.gfxTier || 'lite';

    // 先釋放任何前一個 WebGL 上下文，確保同時最多 1 個
    disposeWebGLOnly();

    // 先立即呈現零延遲 CSS 3D + 像素風 SVG，避免空白閃爍
    renderCss3DFallback(hostEl, state.nodes, state.onNodeClick);

    // 雙向 WebGL Context <= 1 互斥：若過關覆蓋層或期末影片劇院正使用硬體解碼／WebGL，強制維持 CSS 3D
    var overlayBusy = !!(global.MarioClearOverlay &&
      typeof global.MarioClearOverlay.getState === 'function' &&
      global.MarioClearOverlay.getState().activeWebGLContexts > 0);
    var epicBusy = !!(global.EpicClearOverlay &&
      typeof global.EpicClearOverlay.getState === 'function' &&
      global.EpicClearOverlay.getState().active);
    if (opts.forceCss3D || overlayBusy || epicBusy || !shouldUseWebGL(state.gfxTier)) {
      return { mode: 'css3d', activeWebGLContexts: 0 };
    }

    loadThreeAsync().then(function (THREE) {
      if (myToken !== state.mountToken || !state.hostEl) return;
      if (global.MarioClearOverlay && typeof global.MarioClearOverlay.getState === 'function' &&
          global.MarioClearOverlay.getState().activeWebGLContexts > 0) {
        return;
      }
      if (global.EpicClearOverlay && typeof global.EpicClearOverlay.getState === 'function' &&
          global.EpicClearOverlay.getState().active) {
        return;
      }
      if (!THREE) return; // 維持無縫 CSS 3D 降級
      var ok = buildWebGLScene(THREE, state.hostEl, state.nodes, state.onNodeClick, state.gfxTier);
      if (!ok) {
        renderCss3DFallback(state.hostEl, state.nodes, state.onNodeClick);
      }
    });

    return { mode: state.mode, activeWebGLContexts: state.activeWebGLContexts };
  }

  function pause() {
    state.paused = true;
    if (state.rafId != null) {
      try { global.cancelAnimationFrame(state.rafId); } catch (e) {}
      state.rafId = null;
    }
  }

  function resume() {
    state.paused = false;
    if (state.mode === 'webgl' && state.tickFn && state.rafId == null &&
        state.renderer && state.scene && state.camera &&
        !(typeof document !== 'undefined' && document.hidden)) {
      state.lastTime = 0;
      state.rafId = global.requestAnimationFrame(state.tickFn);
    }
  }

  function dispose() {
    state.mountToken += 1;
    disposeWebGLOnly();
    if (state.hostEl) {
      try { state.hostEl.innerHTML = ''; } catch (e) {}
    }
    state.mode = 'idle';
  }

  function getStats() {
    return {
      mode: state.mode,
      activeWebGLContexts: state.activeWebGLContexts,
      disposedCount: state.disposedCount,
      rafActive: state.rafId != null,
      nodeCount: state.nodes.length,
      stylePreset: 'toy-daylight',
      shadowMapEnabled: false,
      maxPixelRatio: 1.5
    };
  }

  // 分頁隱藏自動暫停渲染、關閉頁面前自動釋放 GPU 記憶體
  try {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) pause();
        else resume();
      });
    }
    if (typeof global !== 'undefined' && typeof global.addEventListener === 'function') {
      global.addEventListener('pagehide', dispose);
      global.addEventListener('beforeunload', dispose);
    }
  } catch (e) {}

  global.MarioStage3D = {
    mount: mount,
    bounceNode: bounceNode,
    pause: pause,
    resume: resume,
    dispose: dispose,
    getStats: getStats,
    probeWebGLSupport: probeWebGLSupport
  };
})(typeof window !== 'undefined' ? window : globalThis);
