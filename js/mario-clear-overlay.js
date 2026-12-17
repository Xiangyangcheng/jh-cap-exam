/* ============================================================================
 * mario-clear-overlay.js
 * 嚴格條件觸發之 10 秒「3D 瑪利歐世代演進史 ＋ 5/10 點銀河里程碑過關畫面」
 * - 嚴格門檻：僅 score === 100 且 correctCount === 5 且 totalCount === 5 觸發
 * - 視覺雙軌：
 *   - 高規 WebGL（full 級且 window.THREE 就緒）：單一低面數程式化幾何（< 250 tris）
 *   - 手機／4GB 筆電／無 WebGL／lite／off 級：自動無縫降級為純 CSS 3D ＋ 世代專屬 SVG
 * - 全站 WebGL Context <= 1：啟動前強制釋放 MarioStage3D；結束或跳過時同步 dispose
 * - 時間控制：嚴格 10000ms，角落顯示倒數進度條與「跳過」按鈕，準時淡出並清空計時器與 rAF
 * ============================================================================ */
(function (global) {
  'use strict';

  var DURATION_MS = 10000;
  var FADE_LEAD_MS = 450;

  var state = {
    visible: false,
    startedAt: 0,
    durationMs: DURATION_MS,
    rafId: null,
    closeTimer: null,
    fadeTimer: null,
    melodyTimer: null,
    keyHandler: null,
    overlayEl: null,
    audioEngine: null,
    onComplete: null,
    lastCloseReason: '',
    triggerCount: 0,
    gfxTier: 'lite',
    renderMode: 'idle', // 'idle' | 'webgl' | 'css3d' | 'static'
    era: null,
    isMilestone: false,
    milestonePoints: null,
    // WebGL 專用資源（嚴格單上下文、結束必 dispose）
    renderer: null,
    scene: null,
    camera: null,
    canvas: null,
    webglGroup: null,
    webglExtras: null,
    sharedTextures: [],
    contextLostHandler: null,
    activeWebGLContexts: 0,
    disposedWebGLCount: 0
  };

  function shouldTriggerPerfectClear(graded) {
    if (global.MarioEvolution && typeof global.MarioEvolution.isPerfectFiveOfFive === 'function') {
      return global.MarioEvolution.isPerfectFiveOfFive(graded);
    }
    if (!graded || typeof graded !== 'object') return false;
    var score = Number(graded.score);
    var correct = Number(graded.correctCount);
    var total = Number(graded.totalCount);
    if (isNaN(score) || isNaN(correct) || isNaN(total)) return false;
    return score === 100 && total === 5 && correct === 5;
  }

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
      if (typeof navigator !== 'undefined' && navigator.connection && navigator.connection.saveData) return true;
    } catch (e) {}
    return false;
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- 各世代專屬零依賴 SVG（CSS 3D 降級與零白屏底層） ----------
  function buildEraSvg(eraKey, staticMode) {
    var animCls = staticMode ? '' : ' mc-anim-on';

    if (eraKey === 'galaxy1') {
      return '<svg class="mc-stage-svg' + animCls + '" viewBox="0 0 360 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="2007 超級瑪利歐銀河 宇宙星軌與羅潔塔星環">' +
        '<defs>' +
          '<radialGradient id="g1-bg" cx="50%" cy="46%" r="65%"><stop offset="0%" stop-color="#312e81"/><stop offset="55%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#020617"/></radialGradient>' +
          '<radialGradient id="g1-planet" cx="38%" cy="32%" r="68%"><stop offset="0%" stop-color="#4ade80"/><stop offset="52%" stop-color="#16a34a"/><stop offset="100%" stop-color="#14532d"/></radialGradient>' +
        '</defs>' +
        '<rect width="360" height="210" fill="url(#g1-bg)"/>' +
        // 12 顆星塵粒子（嚴格 <= 18）
        '<g fill="#fef08a">' +
          '<circle cx="28" cy="26" r="1.8"/><circle cx="72" cy="48" r="1.4"/><circle cx="118" cy="20" r="2.1"/>' +
          '<circle cx="242" cy="24" r="1.9"/><circle cx="298" cy="38" r="1.5"/><circle cx="332" cy="68" r="2.2"/>' +
          '<circle cx="42" cy="148" r="1.6"/><circle cx="88" cy="176" r="2.0"/><circle cx="272" cy="172" r="1.7"/>' +
          '<circle cx="318" cy="146" r="1.5"/><circle cx="152" cy="186" r="1.4"/><circle cx="212" cy="184" r="1.8"/>' +
        '</g>' +
        // 星塵流星（動畫動態位移）
        '<g id="mc-dyn-a" transform="translate(60 36)">' +
          '<line x1="-26" y1="-10" x2="8" y2="3" stroke="#7dd3fc" stroke-width="2.6" stroke-linecap="round"/>' +
          '<circle cx="9" cy="3" r="3" fill="#ffffff"/>' +
        '</g>' +
        '<g id="mc-dyn-b" transform="translate(270 150)">' +
          '<line x1="-22" y1="-8" x2="6" y2="2" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>' +
          '<circle cx="7" cy="2" r="2.5" fill="#fef9c3"/>' +
        '</g>' +
        // 羅潔塔雙層星環光暈
        '<g id="mc-orbit-ring" transform="translate(180 108) rotate(-16)">' +
          '<ellipse cx="0" cy="0" rx="108" ry="34" fill="none" stroke="#38bdf8" stroke-width="3.5" opacity=".78"/>' +
          '<ellipse cx="0" cy="0" rx="122" ry="40" fill="none" stroke="#fde047" stroke-width="2" stroke-dasharray="10 8" opacity=".88"/>' +
        '</g>' +
        // 微型球體重力星球
        '<circle cx="180" cy="108" r="46" fill="url(#g1-planet)" stroke="#86efac" stroke-width="2"/>' +
        '<ellipse cx="164" cy="96" rx="14" ry="8" fill="#86efac" opacity=".32"/>' +
        '<path d="M150 128 Q180 144 210 124" fill="none" stroke="#a16207" stroke-width="5" stroke-linecap="round" opacity=".65"/>' +
        // 公轉力量之星
        '<g id="mc-hero-obj" transform="translate(284 96)">' +
          '<polygon points="0,-16 4.5,-5 16,-4 7,3.5 9.5,15 0,9 -9.5,15 -7,3.5 -16,-4 -4.5,-5" fill="#facc15" stroke="#92400e" stroke-width="1.6"/>' +
          '<rect x="-3.5" y="-4" width="2.2" height="5.5" fill="#0f172a"/><rect x="1.5" y="-4" width="2.2" height="5.5" fill="#0f172a"/>' +
        '</g>' +
      '</svg>';
    }

    if (eraKey === 'galaxy2') {
      return '<svg class="mc-stage-svg' + animCls + '" viewBox="0 0 360 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="2010 超級瑪利歐銀河 2 明亮星河、耀西蛋與星船航跡">' +
        '<defs>' +
          '<linearGradient id="g2-bg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#0c4a6e"/><stop offset="48%" stop-color="#1d4ed8"/><stop offset="100%" stop-color="#312e81"/></linearGradient>' +
        '</defs>' +
        '<rect width="360" height="210" fill="url(#g2-bg)"/>' +
        // 明亮星河光帶
        '<path d="M-20 175 Q140 70 380 35" fill="none" stroke="#38bdf8" stroke-width="34" opacity=".2"/>' +
        '<path d="M-20 175 Q140 70 380 35" fill="none" stroke="#fde047" stroke-width="6" stroke-dasharray="8 12" opacity=".65"/>' +
        // 高速流星雙連
        '<g id="mc-dyn-a" transform="translate(80 42)">' +
          '<line x1="-38" y1="-12" x2="12" y2="4" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>' +
          '<circle cx="13" cy="4" r="3.4" fill="#fde047"/>' +
        '</g>' +
        '<g id="mc-dyn-b" transform="translate(260 166)">' +
          '<line x1="-34" y1="-10" x2="10" y2="3" stroke="#4ade80" stroke-width="2.6" stroke-linecap="round"/>' +
          '<circle cx="11" cy="3" r="3" fill="#ffffff"/>' +
        '</g>' +
        // 星船金色航跡
        '<ellipse cx="180" cy="112" rx="116" ry="38" fill="none" stroke="#facc15" stroke-width="3" stroke-dasharray="14 8" transform="rotate(-12 180 112)"/>' +
        // 綠色耀西蛋（中央主體）
        '<g id="mc-hero-obj" transform="translate(180 110)">' +
          '<ellipse cx="0" cy="2" rx="34" ry="42" fill="#ffffff" stroke="#15803d" stroke-width="2.8"/>' +
          '<circle cx="-12" cy="-12" r="9" fill="#22c55e"/><circle cx="14" cy="-4" r="10.5" fill="#22c55e"/>' +
          '<circle cx="-8" cy="18" r="11" fill="#22c55e"/><circle cx="12" cy="22" r="6.5" fill="#4ade80"/>' +
          '<ellipse cx="-11" cy="-22" rx="5" ry="9" fill="#ffffff" opacity=".55" transform="rotate(20 -11 -22)"/>' +
        '</g>' +
        // 星船瑪利歐巡航剪影
        '<g id="mc-orbit-ring" transform="translate(288 86)">' +
          '<polygon points="-14,6 16,0 -14,-6 -8,0" fill="#ef4444" stroke="#fef08a" stroke-width="1.6"/>' +
          '<circle cx="-12" cy="0" r="3.5" fill="#fde047"/>' +
        '</g>' +
      '</svg>';
    }

    if (eraKey === 'sm64') {
      return '<svg class="mc-stage-svg' + animCls + '" viewBox="0 0 360 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="1996 超級瑪利歐64 箱庭畫作世界與力量之星">' +
        '<rect width="360" height="210" fill="#1e3a8a"/>' +
        // 箱庭金色畫框
        '<rect x="52" y="18" width="256" height="172" rx="8" fill="#60a5fa" stroke="#facc15" stroke-width="8"/>' +
        '<rect x="60" y="138" width="240" height="44" fill="#22c55e"/>' +
        '<polygon points="78,138 124,78 170,138" fill="#15803d"/>' +
        '<polygon points="196,138 242,88 288,138" fill="#16a34a"/>' +
        '<circle cx="102" cy="52" r="14" fill="#ffffff" opacity=".88"/><circle cx="118" cy="54" r="11" fill="#ffffff" opacity=".88"/>' +
        // 力量之星旋轉升空
        '<g id="mc-hero-obj" transform="translate(180 112)">' +
          '<polygon points="0,-32 9,-10 32,-8 14,7 19,30 0,18 -19,30 -14,7 -32,-8 -9,-10" fill="#facc15" stroke="#92400e" stroke-width="2.4"/>' +
          '<rect x="-6" y="-8" width="3.5" height="11" fill="#0f172a"/><rect x="2.5" y="-8" width="3.5" height="11" fill="#0f172a"/>' +
        '</g>' +
        '<g id="mc-dyn-a" fill="#fef08a"><circle cx="122" cy="86" r="3.5"/><circle cx="238" cy="82" r="3.5"/><circle cx="180" cy="48" r="4"/></g>' +
      '</svg>';
    }

    if (eraKey === 'sunshine') {
      return '<svg class="mc-stage-svg' + animCls + '" viewBox="0 0 360 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="2002 超級瑪利歐陽光 海島水藍與太陽標記">' +
        '<defs><linearGradient id="sun-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0ea5e9"/><stop offset="65%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#0284c7"/></linearGradient></defs>' +
        '<rect width="360" height="210" fill="url(#sun-sky)"/>' +
        '<path d="M0 156 Q45 142 90 156 T180 156 T270 156 T360 156 V210 H0 Z" fill="#0369a1"/>' +
        '<path d="M0 172 Q45 162 90 172 T180 172 T270 172 T360 172" fill="none" stroke="#bae6fd" stroke-width="3"/>' +
        // 閃耀太陽標記
        '<g id="mc-hero-obj" transform="translate(180 96)">' +
          '<g fill="#fde047" stroke="#b45309" stroke-width="1.6">' +
            '<polygon points="0,-46 7,-26 -7,-26"/><polygon points="0,46 7,26 -7,26"/>' +
            '<polygon points="-46,0 -26,7 -26,-7"/><polygon points="46,0 26,7 26,-7"/>' +
            '<polygon points="-32,-32 -14,-22 -22,-14"/><polygon points="32,-32 14,-22 22,-14"/>' +
            '<polygon points="-32,32 -14,22 -22,14"/><polygon points="32,32 14,22 22,14"/>' +
          '</g>' +
          '<circle cx="0" cy="0" r="24" fill="#facc15" stroke="#b45309" stroke-width="2.4"/>' +
          '<rect x="-7" y="-7" width="3.5" height="10" fill="#0f172a"/><rect x="3.5" y="-7" width="3.5" height="10" fill="#0f172a"/>' +
        '</g>' +
        // 泵浦水柱氣泡
        '<g id="mc-dyn-a" fill="#e0f2fe" opacity=".88"><circle cx="86" cy="128" r="8"/><circle cx="104" cy="108" r="5.5"/><circle cx="264" cy="122" r="9"/><circle cx="246" cy="98" r="6"/></g>' +
      '</svg>';
    }

    if (eraKey === 'land3d') {
      return '<svg class="mc-stage-svg' + animCls + '" viewBox="0 0 360 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="2011 超級瑪利歐 3D 樂園 旗桿、狸貓葉片與復古方塊">' +
        '<rect width="360" height="210" fill="#38bdf8"/>' +
        '<rect x="0" y="172" width="360" height="38" fill="#c2410c"/>' +
        // 3D 景深視差復古問號方塊
        '<rect x="44" y="96" width="30" height="30" fill="#facc15" stroke="#92400e" stroke-width="3"/>' +
        '<text x="59" y="118" text-anchor="middle" font-size="18" font-weight="900" fill="#fff">?</text>' +
        '<rect x="86" y="76" width="36" height="36" fill="#f59e0b" stroke="#92400e" stroke-width="3"/>' +
        '<text x="104" y="102" text-anchor="middle" font-size="22" font-weight="900" fill="#fff">?</text>' +
        // 經典終點旗桿
        '<rect x="234" y="34" width="6" height="138" fill="#22c55e"/>' +
        '<circle cx="237" cy="30" r="8" fill="#facc15" stroke="#92400e" stroke-width="2"/>' +
        '<g id="mc-orbit-ring" transform="translate(240 42)"><polygon points="0,0 38,13 0,26" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.8"/></g>' +
        // 狸貓葉片飄落
        '<g id="mc-hero-obj" transform="translate(166 96)">' +
          '<path d="M0 -24 C20 -18, 26 6, 0 22 C-26 6, -20 -18, 0 -24 Z" fill="#d97706" stroke="#78350f" stroke-width="2.4"/>' +
          '<line x1="0" y1="-14" x2="0" y2="28" stroke="#fef3c7" stroke-width="3"/>' +
          '<rect x="-6" y="-4" width="3" height="7" fill="#0f172a"/><rect x="3" y="-4" width="3" height="7" fill="#0f172a"/>' +
        '</g>' +
      '</svg>';
    }

    if (eraKey === 'world3d') {
      return '<svg class="mc-stage-svg' + animCls + '" viewBox="0 0 360 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="2013 超級瑪利歐 3D 世界 霓虹派對、貓咪鈴鐺與四人煙火">' +
        '<rect width="360" height="210" fill="#3b0764"/>' +
        '<rect x="0" y="168" width="360" height="42" fill="#db2777"/>' +
        '<rect x="0" y="168" width="360" height="6" fill="#fde047"/>' +
        // 四人同樂霓虹煙火（紅、綠、藍、粉）
        '<g id="mc-dyn-a">' +
          '<circle cx="72" cy="56" r="18" fill="none" stroke="#ef4444" stroke-width="3" stroke-dasharray="5 5"/>' +
          '<circle cx="288" cy="54" r="18" fill="none" stroke="#22c55e" stroke-width="3" stroke-dasharray="5 5"/>' +
          '<circle cx="104" cy="126" r="14" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="4 4"/>' +
          '<circle cx="258" cy="124" r="14" fill="none" stroke="#f472b6" stroke-width="2.5" stroke-dasharray="4 4"/>' +
        '</g>' +
        // 金色貓咪鈴鐺
        '<g id="mc-hero-obj" transform="translate(180 104)">' +
          '<circle cx="0" cy="-28" r="7" fill="none" stroke="#fde047" stroke-width="4"/>' +
          '<path d="M-28 22 C-28 -18, 28 -18, 28 22 Z" fill="#facc15" stroke="#92400e" stroke-width="2.8"/>' +
          '<ellipse cx="0" cy="22" rx="31" ry="8" fill="#f59e0b" stroke="#92400e" stroke-width="2.4"/>' +
          '<circle cx="0" cy="27" r="6" fill="#fef08a"/>' +
          '<rect x="-8" y="-2" width="3.5" height="9" fill="#0f172a"/><rect x="4.5" y="-2" width="3.5" height="9" fill="#0f172a"/>' +
        '</g>' +
      '</svg>';
    }

    if (eraKey === 'odyssey') {
      return '<svg class="mc-stage-svg' + animCls + '" viewBox="0 0 360 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="2017 超級瑪利歐 奧德賽 凱比紅帽與金色力量之月">' +
        '<rect width="360" height="210" fill="#0f172a"/>' +
        // 慶典紙花
        '<g id="mc-dyn-a">' +
          '<rect x="46" y="42" width="9" height="6" fill="#f43f5e" transform="rotate(20 46 42)"/>' +
          '<rect x="92" y="76" width="9" height="6" fill="#38bdf8" transform="rotate(-18 92 76)"/>' +
          '<rect x="268" y="46" width="9" height="6" fill="#facc15" transform="rotate(32 268 46)"/>' +
          '<rect x="308" y="88" width="9" height="6" fill="#4ade80" transform="rotate(-24 308 88)"/>' +
        '</g>' +
        // 金色力量之月
        '<g id="mc-hero-obj" transform="translate(180 108)">' +
          '<path d="M12 -38 A38 38 0 1 0 12 38 A27 27 0 1 1 12 -38 Z" fill="#facc15" stroke="#b45309" stroke-width="2.5"/>' +
        '</g>' +
        // 紅色帽子凱比旋轉軌跡
        '<ellipse cx="180" cy="110" rx="112" ry="30" fill="none" stroke="#f43f5e" stroke-width="2.5" stroke-dasharray="10 7"/>' +
        '<g id="mc-orbit-ring" transform="translate(274 96)">' +
          '<ellipse cx="0" cy="6" rx="22" ry="7" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.6"/>' +
          '<path d="M-14 4 C-14 -14, 14 -14, 14 4 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.6"/>' +
          '<ellipse cx="-5" cy="-2" rx="4.2" ry="5.2" fill="#ffffff"/><ellipse cx="5" cy="-2" rx="4.2" ry="5.2" fill="#ffffff"/>' +
          '<circle cx="-4" cy="-2" r="2" fill="#1d4ed8"/><circle cx="6" cy="-2" r="2" fill="#1d4ed8"/>' +
        '</g>' +
      '</svg>';
    }

    // bowsers_fury (2021 狂怒世界)
    return '<svg class="mc-stage-svg' + animCls + '" viewBox="0 0 360 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="2021 狂怒世界 開放海灣、雷雨轉晴光束與金色貓咪陽光">' +
      '<defs><linearGradient id="bf-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1e293b"/><stop offset="55%" stop-color="#7c2d12"/><stop offset="100%" stop-color="#0f172a"/></linearGradient></defs>' +
      '<rect width="360" height="210" fill="url(#bf-sky)"/>' +
      // 雷雨轉晴金色光束
      '<polygon id="mc-dyn-a" points="180,10 112,175 248,175" fill="#fde047" opacity=".24"/>' +
      // 暗橘紅狂怒能量波環
      '<circle id="mc-orbit-ring" cx="180" cy="108" r="56" fill="none" stroke="#f97316" stroke-width="5" stroke-dasharray="14 8" opacity=".88"/>' +
      // 金色貓咪陽光標記
      '<g id="mc-hero-obj" transform="translate(180 104)">' +
        '<polygon points="-24,-12 -18,-36 -4,-18" fill="#facc15" stroke="#92400e" stroke-width="2"/>' +
        '<polygon points="24,-12 18,-36 4,-18" fill="#facc15" stroke="#92400e" stroke-width="2"/>' +
        '<circle cx="0" cy="0" r="26" fill="#facc15" stroke="#92400e" stroke-width="2.6"/>' +
        '<rect x="-8" y="-6" width="3.5" height="10" fill="#0f172a"/><rect x="4.5" y="-6" width="3.5" height="10" fill="#0f172a"/>' +
      '</g>' +
      // 開放式海灣剪影
      '<path d="M0 166 Q60 150 118 168 L156 174 L214 166 Q290 144 360 168 V210 H0 Z" fill="#020617"/>' +
    '</svg>';
  }

  // ---------- 輕量 Three.js 程式化 3D 過關場景（嚴格 < 250 tris、無陰影、必 dispose） ----------
  function createYoshiEggTexture(THREE) {
    var c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    var g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#22c55e';
    [[14, 18, 9], [46, 16, 10], [28, 42, 11], [54, 48, 8], [8, 46, 7]].forEach(function (s) {
      g.beginPath();
      g.arc(s[0], s[1], s[2], 0, Math.PI * 2);
      g.fill();
    });
    var tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    state.sharedTextures.push(tex);
    return tex;
  }

  function createPlanetTexture(THREE) {
    var c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    var g = c.getContext('2d');
    g.fillStyle = '#16a34a';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#4ade80';
    g.fillRect(0, 0, 64, 22);
    g.fillStyle = '#b45309';
    g.fillRect(0, 44, 64, 20);
    g.fillStyle = '#fde047';
    g.fillRect(10, 12, 6, 6);
    g.fillRect(42, 26, 6, 6);
    var tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    state.sharedTextures.push(tex);
    return tex;
  }

  function buildThreeEraObjects(THREE, eraKey) {
    var root = new THREE.Group();
    var extras = {};

    if (eraKey === 'galaxy1') {
      // 微型重力星球（80 tris）+ 羅潔塔雙星環（72 tris）+ 重力小星（16 tris）+ 星塵 Points（16 顆）
      var planetTex = createPlanetTexture(THREE);
      var planet = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.12, 1),
        new THREE.MeshLambertMaterial({ map: planetTex })
      );
      root.add(planet);
      extras.planet = planet;

      var ring1 = new THREE.Mesh(
        new THREE.RingGeometry(1.48, 1.72, 18),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
      );
      ring1.rotation.x = Math.PI * 0.42;
      ring1.rotation.y = 0.25;
      root.add(ring1);
      extras.ring1 = ring1;

      var ring2 = new THREE.Mesh(
        new THREE.RingGeometry(1.8, 1.94, 18),
        new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      ring2.rotation.x = Math.PI * 0.42;
      ring2.rotation.y = -0.22;
      root.add(ring2);
      extras.ring2 = ring2;

      var orbitStar = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.28, 0),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      root.add(orbitStar);
      extras.orbitStar = orbitStar;
    } else if (eraKey === 'galaxy2') {
      // 綠色耀西蛋（100 tris）+ 星船（50 tris）+ 金色航跡（24 tris）
      var eggTex = createYoshiEggTexture(THREE);
      var egg = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 10, 6),
        new THREE.MeshLambertMaterial({ map: eggTex })
      );
      egg.scale.set(0.88, 1.18, 0.88);
      root.add(egg);
      extras.egg = egg;

      var ship = new THREE.Group();
      var hull = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.28, 0.2, 8),
        new THREE.MeshLambertMaterial({ color: 0xef4444 })
      );
      var wing = new THREE.Mesh(
        new THREE.BoxGeometry(0.66, 0.06, 0.2),
        new THREE.MeshBasicMaterial({ color: 0xfde047 })
      );
      ship.add(hull);
      ship.add(wing);
      root.add(ship);
      extras.ship = ship;

      var trail = new THREE.Mesh(
        new THREE.RingGeometry(1.52, 1.66, 14, 1, 0, Math.PI * 1.15),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      trail.rotation.x = Math.PI * 0.44;
      root.add(trail);
      extras.trail = trail;
    } else {
      // 其餘 6 世代共享低面數核心象徵物（< 180 tris）
      var colorMap = {
        sm64: 0xfacc15,
        sunshine: 0xfde047,
        land3d: 0xf59e0b,
        world3d: 0xfacc15,
        odyssey: 0xef4444,
        bowsers_fury: 0xf97316
      };
      var accentMap = {
        sm64: 0x38bdf8,
        sunshine: 0x38bdf8,
        land3d: 0x22c55e,
        world3d: 0xf472b6,
        odyssey: 0xfacc15,
        bowsers_fury: 0xfde047
      };
      var core = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.05, 0),
        new THREE.MeshLambertMaterial({ color: colorMap[eraKey] || 0xfacc15 })
      );
      root.add(core);
      extras.core = core;

      var halo = new THREE.Mesh(
        new THREE.RingGeometry(1.42, 1.64, 18),
        new THREE.MeshBasicMaterial({ color: accentMap[eraKey] || 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.82 })
      );
      halo.rotation.x = Math.PI * 0.42;
      root.add(halo);
      extras.halo = halo;
    }

    // 最多 16 顆星塵粒子（0 tris）
    var starPos = new Float32Array(16 * 3);
    for (var i = 0; i < 16; i++) {
      var angle = (i / 16) * Math.PI * 2;
      var rad = 1.9 + (i % 3) * 0.55;
      starPos[i * 3] = Math.cos(angle) * rad;
      starPos[i * 3 + 1] = ((i % 5) - 2) * 0.55;
      starPos[i * 3 + 2] = Math.sin(angle) * 0.8;
    }
    var ptsGeom = new THREE.BufferGeometry();
    ptsGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    var pts = new THREE.Points(ptsGeom, new THREE.PointsMaterial({ color: 0xfef9c3, size: 0.14 }));
    root.add(pts);
    extras.particles = pts;

    return { root: root, extras: extras };
  }

  function disposeMaterial(mat) {
    if (!mat) return;
    if (Array.isArray(mat)) { mat.forEach(disposeMaterial); return; }
    try {
      if (mat.map && typeof mat.map.dispose === 'function') mat.map.dispose();
      if (typeof mat.dispose === 'function') mat.dispose();
    } catch (e) {}
  }

  function disposeOverlayWebGL() {
    if (state.canvas && state.contextLostHandler) {
      try { state.canvas.removeEventListener('webglcontextlost', state.contextLostHandler, false); } catch (e) {}
    }
    state.contextLostHandler = null;
    if (state.scene) {
      try {
        state.scene.traverse(function (obj) {
          if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
          if (obj.material) disposeMaterial(obj.material);
        });
      } catch (e) {}
    }
    if (state.sharedTextures.length) {
      state.sharedTextures.forEach(function (t) {
        try { if (t && typeof t.dispose === 'function') t.dispose(); } catch (e) {}
      });
      state.sharedTextures = [];
    }
    if (state.renderer) {
      try {
        if (state.renderer.renderLists && typeof state.renderer.renderLists.dispose === 'function') {
          state.renderer.renderLists.dispose();
        }
        state.renderer.dispose();
        if (typeof state.renderer.forceContextLoss === 'function') state.renderer.forceContextLoss();
      } catch (e) {}
      state.disposedWebGLCount += 1;
    }
    if (state.canvas && state.canvas.parentNode) {
      try { state.canvas.parentNode.removeChild(state.canvas); } catch (e) {}
    }
    state.renderer = null;
    state.scene = null;
    state.camera = null;
    state.canvas = null;
    state.webglGroup = null;
    state.webglExtras = null;
    state.activeWebGLContexts = 0;
  }

  function tryMountOverlayWebGL(stageFrame, eraKey, gfxTier) {
    disposeOverlayWebGL();
    if (!stageFrame || gfxTier !== 'full' || isReducedMotion() || isLowMemoryDevice()) return false;
    if (!global.THREE || typeof global.THREE.WebGLRenderer !== 'function') return false;

    // 確保首頁 3D 地圖 WebGL 已完全釋放，嚴守全站 WebGL Context <= 1
    if (global.MarioStage3D && typeof global.MarioStage3D.dispose === 'function') {
      global.MarioStage3D.dispose();
      if (typeof global.MarioStage3D.getStats === 'function' && global.MarioStage3D.getStats().activeWebGLContexts > 0) {
        return false;
      }
    }

    var rect = stageFrame.getBoundingClientRect();
    var w = Math.max(240, Math.round(rect.width || 360));
    var h = Math.max(140, Math.round(rect.height || 210));
    var dpr = Math.min(global.devicePixelRatio || 1, 1.5);
    var THREE = global.THREE;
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
    renderer.setSize(w, h, false);
    renderer.shadowMap.enabled = false;
    if (typeof renderer.setClearColor === 'function') renderer.setClearColor(0x000000, 0);

    var canvas = renderer.domElement;
    canvas.className = 'mc-webgl-canvas';
    canvas.setAttribute('aria-hidden', 'true');

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 40);
    camera.position.set(0, 0.4, 5.2);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.HemisphereLight(0xfffbeb, 0x1e1b4b, 1.15));
    var dir = new THREE.DirectionalLight(0xffffff, 1.05);
    dir.position.set(4, 6, 5);
    scene.add(dir);

    var built = buildThreeEraObjects(THREE, eraKey);
    scene.add(built.root);

    stageFrame.appendChild(canvas);

    state.renderer = renderer;
    state.scene = scene;
    state.camera = camera;
    state.canvas = canvas;
    state.webglGroup = built.root;
    state.webglExtras = built.extras;
    state.activeWebGLContexts = 1;
    state.renderMode = 'webgl';

    state.contextLostHandler = function (ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      disposeOverlayWebGL();
      state.renderMode = 'css3d';
    };
    canvas.addEventListener('webglcontextlost', state.contextLostHandler, false);
    return true;
  }

  function clearAllTimersAndRaf() {
    if (state.rafId != null) {
      try { global.cancelAnimationFrame(state.rafId); } catch (e) {}
      state.rafId = null;
    }
    if (state.closeTimer != null) { clearTimeout(state.closeTimer); state.closeTimer = null; }
    if (state.fadeTimer != null) { clearTimeout(state.fadeTimer); state.fadeTimer = null; }
    if (state.melodyTimer != null) { clearTimeout(state.melodyTimer); state.melodyTimer = null; }
    if (state.keyHandler) {
      try { document.removeEventListener('keydown', state.keyHandler); } catch (e) {}
      state.keyHandler = null;
    }
  }

  function safeAudioCall(methodName, arg) {
    try {
      var eng = state.audioEngine || global.MarioAudioEngine;
      if (eng && typeof eng[methodName] === 'function') eng[methodName](arg);
    } catch (e) {}
  }

  function updateFrame(elapsedMs, durationMs, staticMode) {
    var progress = Math.max(0, Math.min(1, elapsedMs / Math.max(1, durationMs)));
    var remainSec = Math.max(0, (durationMs - elapsedMs) / 1000);

    var barFill = state.overlayEl && state.overlayEl.querySelector('#mc-progress-fill');
    var timerTxt = state.overlayEl && state.overlayEl.querySelector('#mc-timer-text');
    if (barFill) barFill.style.width = ((1 - progress) * 100).toFixed(1) + '%';
    if (timerTxt) timerTxt.textContent = remainSec.toFixed(1) + 's';

    if (staticMode) return;
    var t = elapsedMs * 0.001;

    // 驅動 SVG 降級／底層輕量位移
    var heroObj = state.overlayEl && state.overlayEl.querySelector('#mc-hero-obj');
    if (heroObj) {
      var bob = Math.sin(t * 2.8) * 6;
      var eraKey = state.era ? state.era.visualKey : '';
      if (eraKey === 'galaxy1') {
        var ang = t * 1.4;
        var ox = 180 + Math.cos(ang) * 104;
        var oy = 108 + Math.sin(ang) * 32;
        heroObj.setAttribute('transform', 'translate(' + ox.toFixed(1) + ' ' + oy.toFixed(1) + ')');
      } else {
        heroObj.setAttribute('transform', 'translate(180 ' + (104 + bob).toFixed(1) + ')');
      }
    }

    var dynA = state.overlayEl && state.overlayEl.querySelector('#mc-dyn-a');
    if (dynA && state.era && (state.era.visualKey === 'galaxy1' || state.era.visualKey === 'galaxy2')) {
      var pA = (t * 0.55) % 1;
      dynA.setAttribute('transform', 'translate(' + (-20 + pA * 400).toFixed(1) + ' ' + (20 + pA * 120).toFixed(1) + ')');
    }
    var dynB = state.overlayEl && state.overlayEl.querySelector('#mc-dyn-b');
    if (dynB && state.era && (state.era.visualKey === 'galaxy1' || state.era.visualKey === 'galaxy2')) {
      var pB = ((t * 0.72) + 0.45) % 1;
      dynB.setAttribute('transform', 'translate(' + (-20 + pB * 400).toFixed(1) + ' ' + (120 + pB * 75).toFixed(1) + ')');
    }

    // 若啟用單一 WebGL 程式化 3D，同步更新旋轉與公轉
    if (state.renderer && state.scene && state.camera && state.webglExtras) {
      var ex = state.webglExtras;
      if (ex.planet) ex.planet.rotation.y = t * 0.75;
      if (ex.ring1) ex.ring1.rotation.z = t * 0.65;
      if (ex.ring2) ex.ring2.rotation.z = -t * 0.52;
      if (ex.orbitStar) {
        ex.orbitStar.position.set(Math.cos(t * 1.6) * 1.85, Math.sin(t * 1.6) * 0.52, Math.sin(t * 1.6) * 1.3);
        ex.orbitStar.rotation.y = t * 2.4;
      }
      if (ex.egg) {
        ex.egg.rotation.y = t * 1.05;
        ex.egg.position.y = Math.abs(Math.sin(t * 3.0)) * 0.25;
      }
      if (ex.ship) {
        ex.ship.position.set(Math.cos(t * 1.9) * 1.62, Math.sin(t * 1.9) * 0.48, Math.sin(t * 1.9) * 1.1);
        ex.ship.rotation.y = -t * 1.9;
      }
      if (ex.trail) ex.trail.rotation.z = t * 1.9;
      if (ex.core) {
        ex.core.rotation.y = t * 1.3;
        ex.core.position.y = Math.sin(t * 2.6) * 0.18;
      }
      if (ex.halo) ex.halo.rotation.z = t * 0.9;
      if (ex.particles) ex.particles.rotation.y = t * 0.35;
      state.renderer.render(state.scene, state.camera);
    }
  }

  function close(reason) {
    if (!state.visible) return;
    var elapsed = Math.max(0, Date.now() - state.startedAt);
    state.visible = false;
    state.lastCloseReason = reason || 'manual';

    clearAllTimersAndRaf();
    disposeOverlayWebGL();
    safeAudioCall('stopClearAudio');

    if (state.overlayEl) {
      state.overlayEl.classList.remove('is-fading');
      state.overlayEl.classList.add('hidden');
      state.overlayEl.innerHTML = '';
    }
    state.renderMode = 'idle';

    var cb = state.onComplete;
    var info = {
      reason: state.lastCloseReason,
      elapsedMs: elapsed,
      eraKey: state.era ? state.era.visualKey : '',
      isMilestone: state.isMilestone,
      milestonePoints: state.milestonePoints
    };
    state.onComplete = null;
    var shouldNotifyComplete = (state.lastCloseReason === 'timeout' ||
      state.lastCloseReason === 'skip' || state.lastCloseReason === 'manual');
    if (shouldNotifyComplete && typeof cb === 'function') {
      try { cb(info); } catch (e) {}
    }
  }

  function show(options) {
    var opts = options || {};
    var overlayEl = opts.overlayEl || (typeof document !== 'undefined' ? document.getElementById('mario-clear-overlay') : null);
    if (!overlayEl) return false;

    if (state.visible) close('restart');
    clearAllTimersAndRaf();
    disposeOverlayWebGL();

    var durationMs = (typeof opts.durationMs === 'number' && opts.durationMs > 0) ? opts.durationMs : DURATION_MS;
    var gfxTier = opts.gfxTier || 'lite';
    var staticMode = gfxTier === 'off' || isReducedMotion();

    var showcase = opts.showcase || null;
    var era = (showcase && showcase.era) || opts.era ||
      (global.MarioEvolution ? global.MarioEvolution.getEvolutionByStage(1) : {
        year: 1996, title: '超級瑪利歐64', platform: 'N64', visualKey: 'sm64', audioKey: 'sm64',
        bgGradient: 'linear-gradient(180deg, #1d4ed8 0%, #1e3a8a 100%)',
        feature: '箱庭畫作世界、金色力量之星旋轉升空與經典星光粒子'
      });

    var isMilestone = !!(showcase && showcase.isMilestone);
    var milestonePoints = isMilestone ? showcase.milestonePoints : null;
    var headline = (showcase && showcase.headline) || (era.year + ' ' + era.title + '（' + era.platform + '）');
    var milestoneBadge = (showcase && showcase.milestoneBadge) || '🏆 100 分 完美通關！';
    var stageLabel = opts.stageLabel || '今日闖關';
    var nextLabel = opts.nextStageLabel || '已解鎖下一關，準備返回闖關路線圖！';

    state.overlayEl = overlayEl;
    state.audioEngine = opts.audioEngine || null;
    state.onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : null;
    state.durationMs = durationMs;
    state.startedAt = Date.now();
    state.visible = true;
    state.lastCloseReason = '';
    state.triggerCount += 1;
    state.gfxTier = gfxTier;
    state.era = era;
    state.isMilestone = isMilestone;
    state.milestonePoints = milestonePoints;
    state.renderMode = staticMode ? 'static' : 'css3d';

    overlayEl.innerHTML =
      '<div class="mc-dialog' + (isMilestone ? ' mc-milestone' : '') + '" data-era="' + escHtml(era.visualKey) + '" style="background:' + escHtml(era.bgGradient || '#1e3a8a') + '" role="dialog" aria-modal="true" aria-labelledby="mc-title-era">' +
        '<div class="mc-topbar">' +
          '<div class="mc-countdown-box" aria-label="過關畫面自動返回倒數">' +
            '<span class="mc-timer-label">⏱ <strong id="mc-timer-text">' + (durationMs / 1000).toFixed(1) + 's</strong></span>' +
            '<div class="mc-progress-track"><div class="mc-progress-fill" id="mc-progress-fill" style="width:100%"></div></div>' +
          '</div>' +
          '<button type="button" class="mc-skip-btn" id="btn-mario-clear-skip" aria-label="跳過過關動畫並返回路線圖">跳過 ⏭</button>' +
        '</div>' +
        '<div class="mc-banner">' +
          '<div class="mc-title-jp">コースクリア！</div>' +
          '<div class="mc-title-zh">' + escHtml(milestoneBadge) + '</div>' +
          '<div class="mc-era-head" id="mc-title-era">' + escHtml(headline) + '</div>' +
          '<div class="mc-era-feature">' + escHtml(era.feature || '') + '</div>' +
          '<div class="mc-sub">' + escHtml(stageLabel) + '・答對 5 / 5 題｜' + escHtml(nextLabel) + '</div>' +
        '</div>' +
        '<div class="mc-stage-frame" id="mc-stage-frame">' + buildEraSvg(era.visualKey, staticMode) + '</div>' +
      '</div>';

    overlayEl.classList.remove('hidden', 'is-fading');

    // full 級且支援 WebGL 時嘗試掛載單一低面數 Three.js（否則無縫保留 CSS 3D + SVG）
    var stageFrame = overlayEl.querySelector('#mc-stage-frame');
    tryMountOverlayWebGL(stageFrame, era.visualKey, gfxTier);

    var skipBtn = overlayEl.querySelector('#btn-mario-clear-skip');
    if (skipBtn) skipBtn.onclick = function () { close('skip'); };

    state.keyHandler = function (ev) {
      if (ev && ev.key === 'Escape') {
        ev.preventDefault();
        close('skip');
      }
    };
    try { document.addEventListener('keydown', state.keyHandler); } catch (e) {}

    // 播放對應年代感／銀河空間管弦樂短旋律（靜音或遭瀏覽器阻擋時自動安全略過）
    var audioKey = (showcase && showcase.audioKey) || era.audioKey || 'sm64';
    safeAudioCall('playEraClear', audioKey);

    var fadeAt = Math.max(0, durationMs - FADE_LEAD_MS);
    state.fadeTimer = setTimeout(function () {
      state.fadeTimer = null;
      if (state.visible && state.overlayEl) state.overlayEl.classList.add('is-fading');
    }, fadeAt);

    state.closeTimer = setTimeout(function () {
      state.closeTimer = null;
      close('timeout');
    }, durationMs);

    updateFrame(0, durationMs, staticMode);
    if (!staticMode) {
      function tick() {
        if (!state.visible) { state.rafId = null; return; }
        var elapsed = Date.now() - state.startedAt;
        updateFrame(elapsed, durationMs, false);
        if (elapsed < durationMs) {
          state.rafId = global.requestAnimationFrame(tick);
        } else {
          state.rafId = null;
        }
      }
      state.rafId = global.requestAnimationFrame(tick);
    }
    return true;
  }

  function tryShowForResult(graded, options) {
    if (!shouldTriggerPerfectClear(graded)) {
      return { triggered: false, reason: 'SCORE_BELOW_100_OR_NOT_5_OF_5' };
    }
    var opts = Object.assign({}, options || {});
    if (!opts.showcase && graded && graded.perfectReward && graded.perfectReward.showcase) {
      opts.showcase = graded.perfectReward.showcase;
    }
    if (!opts.showcase && global.MarioEvolution) {
      var prog = global.MarioEvolution.getProgress();
      opts.showcase = global.MarioEvolution.resolveClearShowcase(
        Math.max(1, prog.points),
        prog.triggeredMilestones || []
      );
    }
    var shown = show(opts);
    return {
      triggered: !!shown,
      durationMs: state.durationMs,
      eraKey: state.era ? state.era.visualKey : '',
      isMilestone: state.isMilestone,
      milestonePoints: state.milestonePoints
    };
  }

  function getState() {
    var activeTimers = (state.closeTimer != null ? 1 : 0) +
      (state.fadeTimer != null ? 1 : 0) +
      (state.melodyTimer != null ? 1 : 0);
    return {
      visible: state.visible,
      rafActive: state.rafId != null,
      activeTimerCount: activeTimers,
      activeWebGLContexts: state.activeWebGLContexts,
      disposedWebGLCount: state.disposedWebGLCount,
      renderMode: state.renderMode,
      eraKey: state.era ? state.era.visualKey : '',
      eraYear: state.era ? state.era.year : null,
      eraTitle: state.era ? state.era.title : '',
      eraPlatform: state.era ? state.era.platform : '',
      isMilestone: state.isMilestone,
      milestonePoints: state.milestonePoints,
      durationMs: state.durationMs,
      lastCloseReason: state.lastCloseReason,
      triggerCount: state.triggerCount
    };
  }

  try {
    if (typeof global !== 'undefined' && typeof global.addEventListener === 'function') {
      global.addEventListener('pagehide', function () { close('pagehide'); });
      global.addEventListener('beforeunload', function () { close('beforeunload'); });
    }
  } catch (e) {}

  global.MarioClearOverlay = {
    DURATION_MS: DURATION_MS,
    shouldTriggerPerfectClear: shouldTriggerPerfectClear,
    getEvolutionByStage: function (n) {
      return global.MarioEvolution ? global.MarioEvolution.getEvolutionByStage(n) : null;
    },
    getProgress: function () {
      return global.MarioEvolution ? global.MarioEvolution.getProgress() : null;
    },
    resetProgress: function () {
      return global.MarioEvolution ? global.MarioEvolution.resetProgress() : null;
    },
    tryShowForResult: tryShowForResult,
    show: show,
    close: close,
    getState: getState
  };
})(typeof window !== 'undefined' ? window : globalThis);
