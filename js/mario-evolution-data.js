/* ============================================================================
 * mario-evolution-data.js
 * 3D 瑪利歐 8 大世代演進史（1996～2021）與 5/10 點銀河里程碑集點引擎
 * - 獨立持久化 Key：jh_g8_mario_evo_v1（附記憶體備援，避免無痕模式或 45 天裁切遺失）
 * - 嚴格門檻：僅 score === 100 且 correctCount === 5 且 totalCount === 5 才 +1 點
 * - 整合策略（選項 A）：
 *   1. 純函式 getEvolutionByStage(n) 嚴格以 (n - 1) % 8 循環對應 1996～2021 8 世代
 *   2. 正式集點流程：1~4 點依序播非銀河演進史（1996/2002/2011/2013），
 *      第 5 點觸發《超級瑪利歐銀河》（2007, Wii）「累計 5 點達成！」，
 *      第 6~9 點續播（2017/2021/1996/2002），
 *      第 10 點觸發《超級瑪利歐銀河 2》（2010, Wii）「累計 10 點達成！」，
 *      第 11 點起全 8 世代標準循環，並以 triggeredMilestones＋submissionId 防重複觸發。
 * ============================================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'jh_g8_mario_evo_v1';
  var MAX_TRACKED_SUBMISSIONS = 60;

  var MARIO_3D_ERAS = [
    {
      order: 1,
      year: 1996,
      title: '超級瑪利歐64',
      platform: 'N64',
      visualKey: 'sm64',
      audioKey: 'sm64',
      themeColor: '#dc2626',
      accentColor: '#facc15',
      bgGradient: 'linear-gradient(180deg, #1d4ed8 0%, #1e3a8a 58%, #1e1b4b 100%)',
      feature: '箱庭畫作世界、金色力量之星旋轉升空與經典星光粒子',
      style3d: {
        preset: 'toy-daylight',
        primaryHex: 0xffd700,
        secondaryHex: 0xef4444,
        accentHex: 0x38bdf8,
        rimHex: 0xfffbeb,
        hemiSky: 0xffffff,
        hemiGround: 0x2563eb,
        hemiInt: 1.35,
        keyColor: 0xfffef0,
        keyInt: 1.15,
        keyPos: [4, 7, 6],
        rimColor: 0xfde047,
        rimInt: 0.55,
        rimPos: [-4, 3, -4],
        particlePalette: [0xfef08a, 0x38bdf8, 0xf87171],
        particleStyle: 'sparkle',
        cameraMode: 'bounce-spin',
        fovStart: 46,
        fovEnd: 40,
        orbitAmp: 0.36,
        orbitSpeed: 0.9,
        elevAmp: 0.28,
        dollyStartZ: 6.2,
        dollyEndZ: 4.9,
        cssTint: 'rgba(250,204,21,0.34)',
        estimatedTriangles: 148
      }
    },
    {
      order: 2,
      year: 2002,
      title: '超級瑪利歐陽光',
      platform: 'GameCube',
      visualKey: 'sunshine',
      audioKey: 'sunshine',
      themeColor: '#0284c7',
      accentColor: '#fde047',
      bgGradient: 'linear-gradient(180deg, #0ea5e9 0%, #0284c7 55%, #0369a1 100%)',
      feature: '海島陽光水藍色調、泵浦噴水氣泡與閃耀太陽標記',
      style3d: {
        preset: 'island-bubble',
        primaryHex: 0xfde047,
        secondaryHex: 0x06b6d4,
        accentHex: 0x7dd3fc,
        rimHex: 0xe0f2fe,
        hemiSky: 0xe0f2fe,
        hemiGround: 0x0369a1,
        hemiInt: 1.35,
        keyColor: 0xfffbeb,
        keyInt: 1.2,
        keyPos: [5, 7, 5],
        rimColor: 0x38bdf8,
        rimInt: 0.72,
        rimPos: [-5, 2, -4],
        particlePalette: [0xe0f2fe, 0x7dd3fc, 0xfef08a],
        particleStyle: 'bubble-rise',
        cameraMode: 'island-sway',
        fovStart: 45,
        fovEnd: 41,
        orbitAmp: 0.34,
        orbitSpeed: 0.72,
        elevAmp: 0.24,
        dollyStartZ: 6.0,
        dollyEndZ: 5.0,
        cssTint: 'rgba(56,189,248,0.38)',
        estimatedTriangles: 172
      }
    },
    {
      order: 3,
      year: 2007,
      title: '超級瑪利歐銀河',
      platform: 'Wii',
      visualKey: 'galaxy1',
      audioKey: 'galaxy1',
      themeColor: '#4f46e5',
      accentColor: '#38bdf8',
      bgGradient: 'radial-gradient(circle at 28% 22%, #312e81 0%, #1e1b4b 48%, #020617 100%)',
      feature: '宇宙星空、球體重力星軌旋轉、星塵流星與羅潔塔星環光暈',
      style3d: {
        preset: 'galaxy-cosmos',
        primaryHex: 0x6366f1,
        secondaryHex: 0x38bdf8,
        accentHex: 0xfde047,
        rimHex: 0x22d3ee,
        hemiSky: 0xa5f3fc,
        hemiGround: 0x0f172a,
        hemiInt: 0.95,
        keyColor: 0xe0e7ff,
        keyInt: 1.05,
        keyPos: [4, 5, 5],
        rimColor: 0x22d3ee,
        rimInt: 0.95,
        rimPos: [-5, 3, -5],
        particlePalette: [0x67e8f9, 0xfef08a, 0xc4b5fd],
        particleStyle: 'stardust-orbit',
        cameraMode: 'slow-orbit-pullout',
        fovStart: 38,
        fovEnd: 46,
        orbitAmp: 0.62,
        orbitSpeed: 0.34,
        elevAmp: 0.3,
        dollyStartZ: 4.3,
        dollyEndZ: 6.2,
        cssTint: 'rgba(34,211,238,0.42)',
        estimatedTriangles: 176
      }
    },
    {
      order: 4,
      year: 2010,
      title: '超級瑪利歐銀河 2',
      platform: 'Wii',
      visualKey: 'galaxy2',
      audioKey: 'galaxy2',
      themeColor: '#0284c7',
      accentColor: '#4ade80',
      bgGradient: 'linear-gradient(145deg, #0284c7 0%, #38bdf8 44%, #1e40af 100%)',
      feature: '明亮天藍星河、耀西亮綠與白金星船航跡、高速流星衝刺飛越',
      style3d: {
        preset: 'galaxy-sprint',
        primaryHex: 0x4ade80,
        secondaryHex: 0x38bdf8,
        accentHex: 0xfef9c3,
        rimHex: 0xfde68a,
        hemiSky: 0xe0f2fe,
        hemiGround: 0x1d4ed8,
        hemiInt: 1.25,
        keyColor: 0xfffbeb,
        keyInt: 1.2,
        keyPos: [5, 6, 5],
        rimColor: 0xfef08a,
        rimInt: 0.85,
        rimPos: [-5, 4, -4],
        particlePalette: [0xfef9c3, 0x4ade80, 0x7dd3fc],
        particleStyle: 'meteor-trail',
        cameraMode: 'sprint-flyby',
        fovStart: 54,
        fovEnd: 38,
        orbitAmp: 0.56,
        orbitSpeed: 1.15,
        elevAmp: 0.32,
        dollyStartZ: 6.8,
        dollyEndZ: 4.5,
        cssTint: 'rgba(74,222,128,0.42)',
        estimatedTriangles: 184
      }
    },
    {
      order: 5,
      year: 2011,
      title: '超級瑪利歐 3D 樂園',
      platform: '3DS',
      visualKey: 'land3d',
      audioKey: 'land3d',
      themeColor: '#ea580c',
      accentColor: '#fcd34d',
      bgGradient: 'linear-gradient(180deg, #2563eb 0%, #0284c7 52%, #7c2d12 100%)',
      feature: '2D 踩旗桿結合 3D 景深視差、狸貓葉片飄落與復古方塊',
      style3d: {
        preset: 'toy-daylight',
        primaryHex: 0xf59e0b,
        secondaryHex: 0x22c55e,
        accentHex: 0xfef08a,
        rimHex: 0xffffff,
        hemiSky: 0xffffff,
        hemiGround: 0x0284c7,
        hemiInt: 1.35,
        keyColor: 0xfffef0,
        keyInt: 1.15,
        keyPos: [4, 7, 6],
        rimColor: 0xfde68a,
        rimInt: 0.55,
        rimPos: [-4, 3, -4],
        particlePalette: [0xfcd34d, 0x4ade80, 0xfb923c],
        particleStyle: 'leaf-bounce',
        cameraMode: 'bounce-spin',
        fovStart: 46,
        fovEnd: 40,
        orbitAmp: 0.38,
        orbitSpeed: 0.92,
        elevAmp: 0.26,
        dollyStartZ: 6.1,
        dollyEndZ: 4.9,
        cssTint: 'rgba(252,211,77,0.36)',
        estimatedTriangles: 140
      }
    },
    {
      order: 6,
      year: 2013,
      title: '超級瑪利歐 3D 世界',
      platform: 'Wii U',
      visualKey: 'world3d',
      audioKey: 'world3d',
      themeColor: '#db2777',
      accentColor: '#fde047',
      bgGradient: 'linear-gradient(135deg, #4c1d95 0%, #9d174d 52%, #1e1b4b 100%)',
      feature: '彩色霓虹派對舞台、貓咪鈴鐺閃光與四人同樂煙火',
      style3d: {
        preset: 'neon-party',
        primaryHex: 0xfde047,
        secondaryHex: 0xec4899,
        accentHex: 0x38bdf8,
        rimHex: 0xf472b6,
        hemiSky: 0xfbcfe8,
        hemiGround: 0x3b0764,
        hemiInt: 1.15,
        keyColor: 0xfffbeb,
        keyInt: 1.15,
        keyPos: [4, 6, 5],
        rimColor: 0xf472b6,
        rimInt: 0.9,
        rimPos: [-5, 3, -4],
        particlePalette: [0xf472b6, 0xfde047, 0x38bdf8],
        particleStyle: 'firework-burst',
        cameraMode: 'party-swirl',
        fovStart: 48,
        fovEnd: 40,
        orbitAmp: 0.48,
        orbitSpeed: 0.95,
        elevAmp: 0.28,
        dollyStartZ: 6.3,
        dollyEndZ: 4.8,
        cssTint: 'rgba(244,114,182,0.42)',
        estimatedTriangles: 176
      }
    },
    {
      order: 7,
      year: 2017,
      title: '超級瑪利歐 奧德賽',
      platform: 'Switch',
      visualKey: 'odyssey',
      audioKey: 'odyssey',
      themeColor: '#e11d48',
      accentColor: '#fde047',
      bgGradient: 'linear-gradient(180deg, #9f1239 0%, #1e293b 62%, #0f172a 100%)',
      feature: '紅色帽子凱比拋出旋轉軌跡、金色力量之月升起與慶典紙花',
      style3d: {
        preset: 'cappy-arc',
        primaryHex: 0xe11d48,
        secondaryHex: 0xfde047,
        accentHex: 0xffffff,
        rimHex: 0xfacc15,
        hemiSky: 0xffe4e6,
        hemiGround: 0x1e293b,
        hemiInt: 1.18,
        keyColor: 0xfffbeb,
        keyInt: 1.18,
        keyPos: [5, 6, 5],
        rimColor: 0xfacc15,
        rimInt: 0.85,
        rimPos: [-5, 2, -4],
        particlePalette: [0xfde047, 0xfb7185, 0xffffff],
        particleStyle: 'arc-spark',
        cameraMode: 'parabolic-spin',
        fovStart: 48,
        fovEnd: 39,
        orbitAmp: 0.54,
        orbitSpeed: 1.05,
        elevAmp: 0.36,
        dollyStartZ: 6.4,
        dollyEndZ: 4.7,
        cssTint: 'rgba(251,113,133,0.4)',
        estimatedTriangles: 188
      }
    },
    {
      order: 8,
      year: 2021,
      title: '狂怒世界',
      platform: 'Switch',
      visualKey: 'bowsers_fury',
      audioKey: 'bowsers_fury',
      themeColor: '#b91c1c',
      accentColor: '#f97316',
      bgGradient: 'linear-gradient(180deg, #1e293b 0%, #7c2d12 52%, #0f172a 100%)',
      feature: '開放式海灣剪影、雷雨雲轉晴光束、巨大暗橘紅能量波與金色貓咪陽光',
      style3d: {
        preset: 'storm-to-sun',
        primaryHex: 0xf97316,
        secondaryHex: 0xfde047,
        accentHex: 0x38bdf8,
        rimHex: 0xfef08a,
        hemiSky: 0xfdba74,
        hemiGround: 0x450a0a,
        hemiInt: 0.95,
        keyColor: 0xfb923c,
        keyInt: 1.1,
        keyPos: [4, 6, 5],
        rimColor: 0xfef08a,
        rimInt: 0.95,
        rimPos: [-4, 5, -4],
        particlePalette: [0xf97316, 0xfde047, 0x7dd3fc],
        particleStyle: 'sunbeam-rise',
        cameraMode: 'storm-clear-lift',
        fovStart: 46,
        fovEnd: 38,
        orbitAmp: 0.42,
        orbitSpeed: 0.65,
        elevAmp: 0.42,
        dollyStartZ: 6.2,
        dollyEndZ: 4.8,
        cssTint: 'rgba(251,146,60,0.42)',
        estimatedTriangles: 144
      }
    }
  ];

  // 選項 A：前 10 點中，第 1~4 點與第 6~9 點輪播非銀河 6 世代，保留第 5 點銀河 1、第 10 點銀河 2
  var NON_GALAXY_PRELUDE_MAP = {
    1: 0, // 1996 超級瑪利歐64
    2: 1, // 2002 超級瑪利歐陽光
    3: 4, // 2011 超級瑪利歐 3D 樂園
    4: 5, // 2013 超級瑪利歐 3D 世界
    6: 6, // 2017 超級瑪利歐 奧德賽
    7: 7, // 2021 狂怒世界
    8: 0, // 1996 超級瑪利歐64
    9: 1  // 2002 超級瑪利歐陽光
  };

  var memoryFallbackState = null;

  function createEmptyState() {
    return {
      version: 1,
      points: 0,
      totalPerfectClears: 0,
      triggeredMilestones: [],
      processedSubmissionIds: [],
      lastEraKey: '',
      updatedAt: ''
    };
  }

  var VALID_ERA_KEYS = MARIO_3D_ERAS.map(function (e) { return e.visualKey; });

  function cloneStyle3d(st) {
    if (!st || typeof st !== 'object') return null;
    return {
      preset: st.preset,
      primaryHex: st.primaryHex,
      secondaryHex: st.secondaryHex,
      accentHex: st.accentHex,
      rimHex: st.rimHex,
      hemiSky: st.hemiSky,
      hemiGround: st.hemiGround,
      hemiInt: st.hemiInt,
      keyColor: st.keyColor,
      keyInt: st.keyInt,
      keyPos: Array.isArray(st.keyPos) ? st.keyPos.slice() : [4, 6, 5],
      rimColor: st.rimColor,
      rimInt: st.rimInt,
      rimPos: Array.isArray(st.rimPos) ? st.rimPos.slice() : [-4, 3, -4],
      particlePalette: Array.isArray(st.particlePalette) ? st.particlePalette.slice() : [0xfef08a],
      particleStyle: st.particleStyle,
      cameraMode: st.cameraMode,
      fovStart: st.fovStart,
      fovEnd: st.fovEnd,
      orbitAmp: st.orbitAmp,
      orbitSpeed: st.orbitSpeed,
      elevAmp: st.elevAmp,
      dollyStartZ: st.dollyStartZ,
      dollyEndZ: st.dollyEndZ,
      cssTint: st.cssTint,
      estimatedTriangles: st.estimatedTriangles
    };
  }

  function cloneEra(era) {
    if (!era) return null;
    return {
      order: era.order,
      year: era.year,
      title: era.title,
      platform: era.platform,
      visualKey: era.visualKey,
      audioKey: era.audioKey,
      themeColor: era.themeColor,
      accentColor: era.accentColor,
      bgGradient: era.bgGradient,
      feature: era.feature,
      style3d: cloneStyle3d(era.style3d)
    };
  }

  function sanitizeState(raw) {
    var base = createEmptyState();
    if (!raw || typeof raw !== 'object') return base;
    var rawPts = Number(raw.points);
    var rawTotal = Number(raw.totalPerfectClears);
    var pts = (typeof rawPts === 'number' && isFinite(rawPts)) ? Math.max(0, Math.floor(rawPts)) : 0;
    var total = (typeof rawTotal === 'number' && isFinite(rawTotal)) ? Math.max(pts, Math.floor(rawTotal)) : pts;
    var ms = [];
    if (Array.isArray(raw.triggeredMilestones)) {
      raw.triggeredMilestones.forEach(function (m) {
        var n = Math.floor(Number(m));
        if ((n === 5 || n === 10) && ms.indexOf(n) < 0) ms.push(n);
      });
    }
    var subs = [];
    if (Array.isArray(raw.processedSubmissionIds)) {
      // 先裁切尾端再以雜湊表 O(N) 去重，避免異常超大陣列造成 O(N^2) 卡頓
      var tailWindow = raw.processedSubmissionIds.slice(-MAX_TRACKED_SUBMISSIONS * 4);
      var seenSub = {};
      for (var sIdx = tailWindow.length - 1; sIdx >= 0 && subs.length < MAX_TRACKED_SUBMISSIONS; sIdx--) {
        var s = String(tailWindow[sIdx] != null ? tailWindow[sIdx] : '').trim();
        if (s && !seenSub[s]) {
          seenSub[s] = true;
          subs.push(s);
        }
      }
      subs.reverse();
    }
    var lastKey = (typeof raw.lastEraKey === 'string' && VALID_ERA_KEYS.indexOf(raw.lastEraKey) >= 0)
      ? raw.lastEraKey
      : '';
    return {
      version: 1,
      points: pts,
      totalPerfectClears: total,
      triggeredMilestones: ms,
      processedSubmissionIds: subs.slice(-MAX_TRACKED_SUBMISSIONS),
      lastEraKey: lastKey,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 64) : ''
    };
  }

  function loadState() {
    try {
      if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          var parsed = sanitizeState(JSON.parse(raw));
          memoryFallbackState = parsed;
          return parsed;
        }
      }
    } catch (e) {}
    if (memoryFallbackState) return sanitizeState(memoryFallbackState);
    return createEmptyState();
  }

  function saveState(st) {
    var clean = sanitizeState(st);
    memoryFallbackState = clean;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      }
    } catch (e) {}
    return clean;
  }

  function resetProgress() {
    memoryFallbackState = createEmptyState();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) {}
    return loadState();
  }

  /**
   * 8 大世代演進史純函式循環公式：
   * 索引 = ((累計通關數 - 1) % 8 + 8) % 8（從 0 起算）
   * 第 1 關 → 1996、第 8 關 → 2021、第 9 關 → 循環回 1996 超級瑪利歐64
   */
  function getEvolutionByStage(stageCount) {
    var n = Math.floor(Number(stageCount));
    if (isNaN(n) || n < 1) return null;
    var index = ((n - 1) % MARIO_3D_ERAS.length + MARIO_3D_ERAS.length) % MARIO_3D_ERAS.length;
    var era = cloneEra(MARIO_3D_ERAS[index]);
    era.index = index;
    era.stageCount = n;
    era.cycleRound = Math.floor((n - 1) / MARIO_3D_ERAS.length) + 1;
    return era;
  }

  /**
   * 嚴格判定 100 分（5 / 5 五題全對）
   */
  function isPerfectFiveOfFive(graded) {
    if (!graded || typeof graded !== 'object') return false;
    var score = Number(graded.score);
    var correct = Number(graded.correctCount);
    var total = Number(graded.totalCount);
    if (isNaN(score) || isNaN(correct) || isNaN(total)) return false;
    return score === 100 && total === 5 && correct === 5;
  }

  /**
   * 依選項 A 決定該次滿分通關要呈現的世代與是否屬銀河里程碑特別演出
   */
  function resolveClearShowcase(points, triggeredMilestones) {
    var p = Math.max(1, Math.floor(Number(points) || 1));
    var triggered = Array.isArray(triggeredMilestones) ? triggeredMilestones : [];

    if (p === 5 && triggered.indexOf(5) < 0) {
      var g1 = cloneEra(MARIO_3D_ERAS[2]);
      g1.index = 2;
      g1.stageCount = p;
      return {
        era: g1,
        isMilestone: true,
        milestonePoints: 5,
        headline: g1.year + ' ' + g1.title + '（' + g1.platform + '）',
        milestoneBadge: '🌌 累計 5 點達成！',
        audioKey: 'galaxy1'
      };
    }

    if (p === 10 && triggered.indexOf(10) < 0) {
      var g2 = cloneEra(MARIO_3D_ERAS[3]);
      g2.index = 3;
      g2.stageCount = p;
      return {
        era: g2,
        isMilestone: true,
        milestonePoints: 10,
        headline: g2.year + ' ' + g2.title + '（' + g2.platform + '）',
        milestoneBadge: '🌠 累計 10 點達成！',
        audioKey: 'galaxy2'
      };
    }

    var era;
    if (Object.prototype.hasOwnProperty.call(NON_GALAXY_PRELUDE_MAP, p)) {
      var idx = NON_GALAXY_PRELUDE_MAP[p];
      era = cloneEra(MARIO_3D_ERAS[idx]);
      era.index = idx;
      era.stageCount = p;
    } else {
      era = getEvolutionByStage(p);
    }

    return {
      era: era,
      isMilestone: false,
      milestonePoints: null,
      headline: era.year + ' ' + era.title + '（' + era.platform + '）',
      milestoneBadge: '🏆 100 分 完美通關！（累計 ' + p + ' 點）',
      audioKey: era.audioKey
    };
  }

  /**
   * 冪等記錄滿分通關並回傳本次集點與里程碑結果
   * - 分數 < 100 或非 5/5：不加點、不推進世代、不觸發過關畫面
   * - 同 submissionId 重呼：防重複加點與防重複觸發里程碑
   */
  function recordPerfectClear(graded, nowIso) {
    var st = loadState();
    if (!isPerfectFiveOfFive(graded)) {
      return {
        awarded: false,
        duplicate: false,
        reason: 'NOT_PERFECT_100_5_OF_5',
        points: st.points,
        totalPerfectClears: st.totalPerfectClears,
        triggeredMilestones: st.triggeredMilestones.slice(),
        showcase: null
      };
    }

    var subId = String((graded && (graded.submissionId || graded.attempt_id)) || '').trim();
    if (subId && st.processedSubmissionIds.indexOf(subId) >= 0) {
      return {
        awarded: false,
        duplicate: true,
        reason: 'DUPLICATE_SUBMISSION',
        points: st.points,
        totalPerfectClears: st.totalPerfectClears,
        triggeredMilestones: st.triggeredMilestones.slice(),
        showcase: null
      };
    }

    st.points += 1;
    st.totalPerfectClears += 1;
    if (subId) {
      st.processedSubmissionIds.push(subId);
      if (st.processedSubmissionIds.length > MAX_TRACKED_SUBMISSIONS) {
        st.processedSubmissionIds = st.processedSubmissionIds.slice(-MAX_TRACKED_SUBMISSIONS);
      }
    }

    var showcase = resolveClearShowcase(st.points, st.triggeredMilestones);
    if (showcase.isMilestone && showcase.milestonePoints != null && st.triggeredMilestones.indexOf(showcase.milestonePoints) < 0) {
      st.triggeredMilestones.push(showcase.milestonePoints);
    }
    st.lastEraKey = showcase.era ? showcase.era.visualKey : '';
    st.updatedAt = nowIso || new Date().toISOString();
    saveState(st);

    return {
      awarded: true,
      duplicate: false,
      reason: showcase.isMilestone ? ('MILESTONE_' + showcase.milestonePoints) : 'PERFECT_CLEAR',
      points: st.points,
      totalPerfectClears: st.totalPerfectClears,
      triggeredMilestones: st.triggeredMilestones.slice(),
      showcase: showcase
    };
  }

  function getProgress() {
    var st = loadState();
    var era = st.totalPerfectClears > 0 ? getEvolutionByStage(st.totalPerfectClears) : null;
    return {
      points: st.points,
      totalPerfectClears: st.totalPerfectClears,
      eraIndex: era ? era.index : -1,
      currentEra: era,
      triggeredMilestones: st.triggeredMilestones.slice(),
      lastEraKey: st.lastEraKey
    };
  }

  function getMilestoneHudText() {
    var st = loadState();
    var pts = st.points;
    var displayPts = Math.min(pts, 10);
    if (pts < 5) {
      return {
        left: '⭐ 集點 ' + pts + ' / 10',
        right: '距《超級瑪利歐銀河》特別畫面還差 ' + (5 - pts) + ' 點',
        pct: Math.round((displayPts / 10) * 100),
        points: pts
      };
    }
    if (pts < 10) {
      return {
        left: '🌌 集點 ' + pts + ' / 10',
        right: '距《銀河 2》特別畫面還差 ' + (10 - pts) + ' 點',
        pct: Math.round((displayPts / 10) * 100),
        points: pts
      };
    }
    return {
      left: '👑 集點 ' + pts + ' / 10',
      right: '雙銀河解鎖！8 世代演進巡禮循環中',
      pct: 100,
      points: pts
    };
  }

  global.MarioEvolution = {
    STORAGE_KEY: STORAGE_KEY,
    ERAS: MARIO_3D_ERAS,
    getEvolutionByStage: getEvolutionByStage,
    isPerfectFiveOfFive: isPerfectFiveOfFive,
    resolveClearShowcase: resolveClearShowcase,
    recordPerfectClear: recordPerfectClear,
    getProgress: getProgress,
    getMilestoneHudText: getMilestoneHudText,
    resetProgress: resetProgress
  };
})(typeof window !== 'undefined' ? window : globalThis);
