/* ============================================================================
 * epic-clear-overlay.js
 * 期末大關 Google Flow 影片彩蛋（瑪利歐打倒惡龍）＋ 跨裝置防崩潰劇院層
 * - 零預載：HTML 初始 hidden 且不含 <video src>，僅觸發時動態掛載
 *   ./assets/victory-clear.webm（優先）與 ./assets/victory-clear.mp4（保底）
 * - 環境快篩：saveData / prefers-reduced-motion / content: / offline 直接走 fallbackFn
 * - 單一硬體資源：播前強制呼叫 stopWebGLFn() 停止背景 rAF 與釋放 WebGL
 * - 雙重保險計時：3 秒未 canplay 載入逾時退回 fallbackFn；10 秒強制收尾
 * - 徹底釋放硬體解碼緩衝：pause() → 移除全部 <source> → removeAttribute('src') → video.load()
 * - 音訊串接 EpicAudioController（按需懶載入 ./assets/victory-fanfare-10s.mp3、預留 BGM 開關、
 *   支援開啟音效／靜音切換，異常或受限環境靜默降級回 MarioAudioEngine Web Audio，零 Console 報錯）
 * ============================================================================ */
(function (global) {
  'use strict';

  var LOAD_TIMEOUT_MS = 3000;
  var MAX_DURATION_MS = 10000;
  var SAFE_VIDEO_SRC_RE = /^\.\/assets\/[a-zA-Z0-9._-]+\.(webm|mp4)$/i;
  var DEFAULT_SOURCES = [
    { src: './assets/victory-clear.webm', type: 'video/webm', maxBytes: 1024 * 1024 },
    { src: './assets/victory-clear.mp4', type: 'video/mp4', maxBytes: Math.round(1.5 * 1024 * 1024) }
  ];

  var state = {
    active: false,
    playing: false,
    runId: 0,
    startedAt: 0,
    loadTimeoutMs: LOAD_TIMEOUT_MS,
    maxDurationMs: MAX_DURATION_MS,
    loadTimer: null,
    maxTimer: null,
    rafId: null,
    overlayEl: null,
    videoEl: null,
    keyHandler: null,
    visHandler: null,
    skipHandler: null,
    skipBtnEl: null,
    audioBtnEl: null,
    audioBtnHandler: null,
    sourceErrorEls: [],
    onComplete: null,
    audioEngine: null,
    audioController: null,
    audioEl: null,
    audioEnvOverride: null,
    audioBlocked: false,
    fallbackVisualOnAudioError: false,
    abortToFallbackFn: null,
    lastCloseReason: '',
    fallbackCount: 0,
    triggerCount: 0,
    cleanupCount: 0,
    videoLoadCallCount: 0,
    progressFillEl: null,
    timerTxtEl: null,
    lastTimerStr: ''
  };

  function shouldAllowEpicVideo(envOverride) {
    var env = envOverride && typeof envOverride === 'object' ? envOverride : {};
    var saveData = false;
    var reducedMotion = false;
    var protocol = '';
    var onLine = true;

    try {
      if (typeof env.saveData === 'boolean') {
        saveData = env.saveData;
      } else if (typeof navigator !== 'undefined' && navigator.connection && navigator.connection.saveData) {
        saveData = true;
      }
    } catch (e) {}

    try {
      if (typeof env.reducedMotion === 'boolean') {
        reducedMotion = env.reducedMotion;
      } else if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        reducedMotion = true;
      }
    } catch (e) {}

    try {
      if (typeof env.protocol === 'string') {
        protocol = env.protocol;
      } else if (global.location && typeof global.location.protocol === 'string') {
        protocol = global.location.protocol;
      }
    } catch (e) {}

    try {
      if (typeof env.onLine === 'boolean') {
        onLine = env.onLine;
      } else if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
        onLine = navigator.onLine;
      }
    } catch (e) {}

    if (saveData) return { allowed: false, reason: 'saveData' };
    if (reducedMotion) return { allowed: false, reason: 'reduced-motion' };
    if (protocol === 'content:') return { allowed: false, reason: 'content-protocol' };
    if (onLine === false) return { allowed: false, reason: 'offline' };
    return { allowed: true, reason: 'ok' };
  }

  function getAudioController() {
    return state.audioController || global.EpicAudioController || null;
  }

  function isEpicAudioMuted() {
    var ctrl = getAudioController();
    var eng = state.audioEngine || global.MarioAudioEngine;
    try {
      if (ctrl && typeof ctrl.isMuted === 'function') {
        return !!ctrl.isMuted(eng);
      }
      if (eng && typeof eng.isMuted === 'function') {
        return !!eng.isMuted();
      }
    } catch (e) {}
    return false;
  }

  function syncAudioToggleButton() {
    var btn = state.audioBtnEl;
    if (!btn) return;
    var muted = isEpicAudioMuted();
    if (muted || state.audioBlocked) {
      btn.textContent = '🔇 開啟音效';
      btn.setAttribute('aria-pressed', 'true');
      btn.setAttribute('aria-label', '開啟期末破關音效');
      btn.classList.add('is-muted');
    } else {
      btn.textContent = '🔊 靜音';
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', '靜音期末破關音效');
      btn.classList.remove('is-muted');
    }
  }

  function safeStopAudio(reason) {
    try {
      var ctrl = getAudioController();
      var eng = state.audioEngine || global.MarioAudioEngine;
      if (ctrl && typeof ctrl.stop === 'function') {
        ctrl.stop(reason || 'epic-cleanup', { audioEngine: eng, stopWebAudio: true });
      }
      if (eng && typeof eng.stopClearAudio === 'function') {
        eng.stopClearAudio();
      }
    } catch (e) {}
  }

  function safePlayEpicAudio(expectedRunId) {
    try {
      if (!state.active || state.runId !== expectedRunId) return;
      var ctrl = getAudioController();
      var eng = state.audioEngine || global.MarioAudioEngine;
      state.audioBlocked = false;

      if (ctrl && typeof ctrl.playVictoryFanfare === 'function') {
        var res = ctrl.playVictoryFanfare({
          audioEngine: eng,
          audioEl: state.audioEl,
          fallbackEraKey: 'epicFinal',
          envOverride: state.audioEnvOverride,
          onFallback: function (info) {
            if (!state.active || state.runId !== expectedRunId) return;
            var reason = info && info.reason ? info.reason : 'audio-fallback';
            if (reason === 'autoplay-blocked') {
              state.audioBlocked = true;
            }
            syncAudioToggleButton();
            if (state.fallbackVisualOnAudioError && typeof state.abortToFallbackFn === 'function') {
              state.abortToFallbackFn('audio-' + reason);
            }
          }
        });
        if (res && res.mode === 'muted') {
          syncAudioToggleButton();
          return;
        }
        syncAudioToggleButton();
        return;
      }

      if (!eng) return;
      var run = function () {
        if (!state.active || state.runId !== expectedRunId) return;
        try {
          if (typeof eng.playEraClear === 'function') {
            eng.playEraClear('epicFinal');
          } else if (typeof eng.play === 'function') {
            eng.play('marioCourseClear');
          }
        } catch (e) {}
      };
      if (typeof eng.ensureAudioReady === 'function') {
        Promise.resolve(eng.ensureAudioReady()).then(function () {
          if (state.active && state.runId === expectedRunId) run();
        }).catch(function () {});
      } else {
        run();
      }
    } catch (e) {}
  }

  function clearAllTimersAndListeners() {
    if (state.loadTimer != null) {
      clearTimeout(state.loadTimer);
      state.loadTimer = null;
    }
    if (state.maxTimer != null) {
      clearTimeout(state.maxTimer);
      state.maxTimer = null;
    }
    if (state.rafId != null) {
      try { global.cancelAnimationFrame(state.rafId); } catch (e) {}
      state.rafId = null;
    }
    if (state.keyHandler) {
      try { document.removeEventListener('keydown', state.keyHandler); } catch (e) {}
      state.keyHandler = null;
    }
    if (state.visHandler) {
      try { document.removeEventListener('visibilitychange', state.visHandler); } catch (e) {}
      state.visHandler = null;
    }
    if (state.skipBtnEl && state.skipHandler) {
      try { state.skipBtnEl.removeEventListener('click', state.skipHandler); } catch (e) {}
    }
    state.skipBtnEl = null;
    state.skipHandler = null;
    if (state.audioBtnEl && state.audioBtnHandler) {
      try { state.audioBtnEl.removeEventListener('click', state.audioBtnHandler); } catch (e) {}
    }
    state.audioBtnEl = null;
    state.audioBtnHandler = null;
    if (state.sourceErrorEls.length) {
      state.sourceErrorEls.forEach(function (pair) {
        try {
          if (pair.el && pair.fn) pair.el.removeEventListener('error', pair.fn);
        } catch (e) {}
      });
      state.sourceErrorEls = [];
    }
  }

  function releaseVideoResources(videoEl, forceReload) {
    if (!videoEl) return;
    try {
      // 先解綁事件避免 load() 空來源時觸發多餘 onerror
      videoEl.oncanplay = null;
      videoEl.onplaying = null;
      videoEl.onended = null;
      videoEl.onerror = null;
      var hadSrc = !!(typeof videoEl.getAttribute === 'function' && videoEl.getAttribute('src'));
      var sources = videoEl.querySelectorAll ? videoEl.querySelectorAll('source') : [];
      var hadSources = sources.length > 0;
      if ((forceReload || hadSrc || hadSources) && typeof videoEl.pause === 'function') {
        videoEl.pause();
      }
      for (var i = sources.length - 1; i >= 0; i--) {
        if (sources[i] && sources[i].parentNode) {
          sources[i].parentNode.removeChild(sources[i]);
        }
      }
      if (typeof videoEl.removeAttribute === 'function') {
        videoEl.removeAttribute('src');
      }
      // 還原 preload="none"，確保關閉後維持零預載狀態
      videoEl.preload = 'none';
      if (typeof videoEl.setAttribute === 'function') {
        videoEl.setAttribute('preload', 'none');
      }
      if ((forceReload || hadSrc || hadSources) && typeof videoEl.load === 'function') {
        videoEl.load();
        state.videoLoadCallCount += 1;
      }
    } catch (e) {}
  }

  function cleanup(reason, invokeComplete) {
    if (!state.active && !state.videoEl && !state.overlayEl) return;
    var wasActive = state.active;
    var elapsed = wasActive ? Math.max(0, Date.now() - state.startedAt) : 0;
    state.runId += 1;
    state.active = false;
    state.playing = false;
    state.lastCloseReason = reason || 'manual';

    clearAllTimersAndListeners();
    safeStopAudio(state.lastCloseReason);

    if (state.videoEl) {
      releaseVideoResources(state.videoEl, wasActive);
    }

    if (state.overlayEl) {
      state.overlayEl.classList.remove('is-playing', 'is-visible');
      state.overlayEl.classList.add('hidden');
      state.overlayEl.setAttribute('hidden', '');
    }

    state.videoEl = null;
    state.overlayEl = null;
    state.audioEngine = null;
    state.audioController = null;
    state.audioEl = null;
    state.audioEnvOverride = null;
    state.audioBlocked = false;
    state.fallbackVisualOnAudioError = false;
    state.abortToFallbackFn = null;
    state.cleanupCount += 1;

    var cb = state.onComplete;
    state.onComplete = null;
    state.progressFillEl = null;
    state.timerTxtEl = null;
    state.lastTimerStr = '';
    if (invokeComplete && typeof cb === 'function') {
      try {
        cb({
          reason: state.lastCloseReason,
          elapsedMs: elapsed,
          usedFallback: false
        });
      } catch (e) {}
    }
  }

  function updateProgressLoop() {
    if (!state.active) {
      state.rafId = null;
      return;
    }
    var elapsed = Math.max(0, Date.now() - state.startedAt);
    var remainSec = Math.max(0, (state.maxDurationMs - elapsed) / 1000);
    var ratio = Math.max(0, Math.min(1, (state.maxDurationMs - elapsed) / Math.max(1, state.maxDurationMs)));

    var fill = state.progressFillEl || (state.overlayEl && state.overlayEl.querySelector('#epic-progress-fill'));
    var txt = state.timerTxtEl || (state.overlayEl && state.overlayEl.querySelector('#epic-timer-text'));
    if (fill) fill.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
    if (txt) {
      var nextStr = remainSec.toFixed(1) + 's';
      if (nextStr !== state.lastTimerStr) {
        state.lastTimerStr = nextStr;
        txt.textContent = nextStr;
      }
    }

    if (elapsed < state.maxDurationMs) {
      state.rafId = global.requestAnimationFrame(updateProgressLoop);
    } else {
      state.rafId = null;
    }
  }

  /**
   * 期末大關 Google Flow 影片彩蛋入口
   * @param {Object} options
   * @param {string} [options.titleText] 標題字卡文字（預設「期末大破關！」）
   * @param {Function} [options.stopWebGLFn] 停止背景 rAF 與釋放 WebGL 的函式
   * @param {Function} [options.fallbackFn] 退回原本 CSS 3D／SVG 過關動畫的函式
   * @param {Function} [options.onComplete] 影片正常播畢／跳過／10 秒收尾後回呼
   */
  function triggerFinalExamEpicClear(options) {
    var opts = options || {};
    var titleText = (typeof opts.titleText === 'string' && opts.titleText.trim())
      ? opts.titleText.trim()
      : '期末大破關！';
    var stopWebGLFn = typeof opts.stopWebGLFn === 'function' ? opts.stopWebGLFn : null;
    var fallbackFn = typeof opts.fallbackFn === 'function' ? opts.fallbackFn : null;
    var loadTimeoutMs = (typeof opts.loadTimeoutMs === 'number' && isFinite(opts.loadTimeoutMs) && opts.loadTimeoutMs > 0)
      ? Math.min(LOAD_TIMEOUT_MS, opts.loadTimeoutMs)
      : LOAD_TIMEOUT_MS;
    var maxDurationMs = (typeof opts.maxDurationMs === 'number' && isFinite(opts.maxDurationMs) && opts.maxDurationMs > 0)
      ? Math.min(MAX_DURATION_MS, opts.maxDurationMs)
      : MAX_DURATION_MS;

    state.triggerCount += 1;

    function runFallback(reason) {
      state.fallbackCount += 1;
      state.lastCloseReason = 'fallback:' + reason;
      if (fallbackFn) {
        try { fallbackFn({ reason: reason, titleText: titleText }); } catch (e) {}
      }
      return { started: false, usedFallback: true, reason: reason };
    }

    // 1. 環境快篩（saveData / reduced-motion / content: / offline → 直接走輕量 fallback）
    var envCheck = shouldAllowEpicVideo(opts.envOverride);
    if (!envCheck.allowed) {
      return runFallback(envCheck.reason);
    }

    var overlayEl = opts.overlayEl || (typeof document !== 'undefined' ? document.getElementById('epic-clear-overlay') : null);
    var videoEl = opts.videoEl || (overlayEl && overlayEl.querySelector ? overlayEl.querySelector('#epic-clear-video') : null);
    if (!overlayEl || !videoEl) {
      return runFallback('missing-dom');
    }

    // 2. 播放前必先停止背景 WebGL 與 rAF，釋放單一 GPU 上下文
    if (state.active) cleanup('restart', false);
    if (stopWebGLFn) {
      try { stopWebGLFn(); } catch (e) {}
    } else {
      try {
        if (global.MarioStage3D && typeof global.MarioStage3D.dispose === 'function') {
          global.MarioStage3D.dispose();
        }
        if (global.MarioClearOverlay && typeof global.MarioClearOverlay.close === 'function') {
          global.MarioClearOverlay.close('epic-override');
        }
      } catch (e) {}
    }

    state.runId += 1;
    var myRunId = state.runId;
    state.overlayEl = overlayEl;
    state.videoEl = videoEl;
    state.audioEngine = opts.audioEngine || null;
    state.audioController = opts.audioController || null;
    state.audioEl = opts.audioEl || (overlayEl && overlayEl.querySelector ? overlayEl.querySelector('#epic-clear-audio') : null);
    state.audioEnvOverride = opts.envOverride || null;
    state.audioBlocked = false;
    state.fallbackVisualOnAudioError = opts.fallbackVisualOnAudioError === true;
    state.onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : null;
    state.loadTimeoutMs = loadTimeoutMs;
    state.maxDurationMs = maxDurationMs;
    state.startedAt = Date.now();
    state.active = true;
    state.playing = false;
    state.lastCloseReason = '';

    // 3. 安全寫入標題字卡（純 textContent，防 XSS）
    var titleEl = overlayEl.querySelector('#epic-clear-title');
    if (titleEl) titleEl.textContent = titleText;
    var timerTxt = overlayEl.querySelector('#epic-timer-text');
    var initTimerStr = (maxDurationMs / 1000).toFixed(1) + 's';
    state.timerTxtEl = timerTxt || null;
    state.lastTimerStr = initTimerStr;
    if (timerTxt) timerTxt.textContent = initTimerStr;
    var fill = overlayEl.querySelector('#epic-progress-fill');
    state.progressFillEl = fill || null;
    if (fill) fill.style.transform = 'scaleX(1)';

    // 4. 清除舊來源並動態掛載 webm（優先）＋ mp4（保底）；僅於觸發當下暫切 preload="auto"，關閉時還原為 "none"
    releaseVideoResources(videoEl, false);
    videoEl.muted = true;
    videoEl.defaultMuted = true;
    videoEl.playsInline = true;
    videoEl.preload = 'auto';
    try {
      videoEl.setAttribute('muted', '');
      videoEl.setAttribute('playsinline', '');
      videoEl.setAttribute('webkit-playsinline', '');
      videoEl.setAttribute('preload', 'auto');
    } catch (e) {}

    var rawSources = Array.isArray(opts.sources) && opts.sources.length ? opts.sources : DEFAULT_SOURCES;
    var sources = rawSources.filter(function (item) {
      return !!(item && typeof item.src === 'string' && SAFE_VIDEO_SRC_RE.test(item.src.trim()));
    });
    var settled = false;

    function abortToFallback(reason) {
      if (settled || !state.active || state.runId !== myRunId) return;
      settled = true;
      cleanup('fallback:' + reason, false);
      runFallback(reason);
    }
    state.abortToFallbackFn = abortToFallback;

    if (!sources.length) {
      abortToFallback('no-valid-source');
      return { started: false, usedFallback: true, reason: 'no-valid-source' };
    }

    for (var i = 0; i < sources.length; i++) {
      var item = sources[i];
      var srcEl = document.createElement('source');
      srcEl.src = item.src.trim();
      if (item.type) srcEl.type = item.type;
      // 最後一個有效 <source> 報錯代表所有格式皆無法載入（例如影片檔尚未放入 assets/）
      if (i === sources.length - 1) {
        var onLastSourceErr = function () {
          abortToFallback('source-error');
        };
        srcEl.addEventListener('error', onLastSourceErr);
        state.sourceErrorEls.push({ el: srcEl, fn: onLastSourceErr });
      }
      videoEl.appendChild(srcEl);
    }

    // 5. 綁定播放、結束、錯誤、跳過與切背景事件
    function markVideoPlaying() {
      if (settled || !state.active || state.playing || state.runId !== myRunId) return;
      if (state.loadTimer != null) {
        clearTimeout(state.loadTimer);
        state.loadTimer = null;
      }
      state.playing = true;
      overlayEl.classList.add('is-playing');
      safePlayEpicAudio(myRunId);
      if (videoEl.paused === true && typeof videoEl.play === 'function') {
        try {
          var retryPlay = videoEl.play();
          if (retryPlay && typeof retryPlay.catch === 'function') {
            retryPlay.catch(function () {
              abortToFallback('play-rejected');
            });
          }
        } catch (e) {
          abortToFallback('play-exception');
        }
      }
    }

    videoEl.oncanplay = markVideoPlaying;
    videoEl.onplaying = markVideoPlaying;

    videoEl.onended = function () {
      if (settled || !state.active || state.runId !== myRunId) return;
      settled = true;
      cleanup('ended', true);
    };

    videoEl.onerror = function () {
      abortToFallback('video-error');
    };

    var audioBtn = overlayEl.querySelector('#btn-epic-audio-toggle');
    if (audioBtn) {
      state.audioBtnEl = audioBtn;
      syncAudioToggleButton();
      state.audioBtnHandler = function () {
        if (!state.active || state.runId !== myRunId) return;
        var ctrl = getAudioController();
        var eng = state.audioEngine || global.MarioAudioEngine;
        var currentlyMuted = isEpicAudioMuted();
        if (currentlyMuted || state.audioBlocked) {
          state.audioBlocked = false;
          // 於使用者點擊手勢堆疊中預先喚醒 AudioContext，確保若 MP3 失敗降級 Web Audio 仍可出聲
          try {
            if (eng && typeof eng.ensureAudioReady === 'function') {
              eng.ensureAudioReady();
            }
          } catch (e) {}
          if (ctrl && typeof ctrl.setMuted === 'function') {
            ctrl.setMuted(false, { audioEngine: eng });
          } else if (eng && typeof eng.setMuted === 'function') {
            eng.setMuted(false, true);
          }
          if (state.playing) {
            safePlayEpicAudio(myRunId);
          }
        } else {
          if (ctrl && typeof ctrl.setMuted === 'function') {
            ctrl.setMuted(true, { audioEngine: eng });
          } else if (eng && typeof eng.setMuted === 'function') {
            eng.setMuted(true, true);
          } else {
            safeStopAudio('mute');
          }
        }
        syncAudioToggleButton();
      };
      audioBtn.addEventListener('click', state.audioBtnHandler);
    }

    var skipBtn = overlayEl.querySelector('#btn-epic-clear-skip');
    if (skipBtn) {
      state.skipBtnEl = skipBtn;
      state.skipHandler = function () {
        if (settled || !state.active || state.runId !== myRunId) return;
        settled = true;
        cleanup('skip', true);
      };
      skipBtn.addEventListener('click', state.skipHandler);
    }

    state.keyHandler = function (ev) {
      if (ev && ev.key === 'Escape' && state.active && state.runId === myRunId) {
        ev.preventDefault();
        if (settled) return;
        settled = true;
        cleanup('skip', true);
      }
    };
    try { document.addEventListener('keydown', state.keyHandler); } catch (e) {}

    state.visHandler = function () {
      if (!state.active || state.runId !== myRunId) return;
      var isHidden = false;
      try {
        isHidden = !!(document.hidden || document.visibilityState === 'hidden');
      } catch (e) {}
      if (isHidden) {
        settled = true;
        cleanup('visibilitychange', false);
      }
    };
    try { document.addEventListener('visibilitychange', state.visHandler); } catch (e) {}

    // 6. 雙重保險計時器：3 秒載入逾時 + 10 秒強制收尾
    state.loadTimer = setTimeout(function () {
      state.loadTimer = null;
      if (!state.playing && state.active && state.runId === myRunId) {
        abortToFallback('load-timeout');
      }
    }, loadTimeoutMs);

    state.maxTimer = setTimeout(function () {
      state.maxTimer = null;
      if (state.active && state.runId === myRunId) {
        settled = true;
        cleanup('timeout', true);
      }
    }, maxDurationMs);

    // 7. 顯示劇院層並啟動載入＋靜音自動播放（避免瀏覽器維持 NETWORK_IDLE 永遠不觸發 canplay）
    overlayEl.removeAttribute('hidden');
    overlayEl.classList.remove('hidden');
    overlayEl.classList.add('is-visible');

    try {
      if (typeof videoEl.load === 'function') {
        videoEl.load();
      }
      if (typeof videoEl.play === 'function') {
        var initPlayPromise = videoEl.play();
        if (initPlayPromise && typeof initPlayPromise.catch === 'function') {
          initPlayPromise.catch(function () {
            abortToFallback('play-rejected');
          });
        }
      }
    } catch (e) {
      abortToFallback('load-exception');
      return { started: false, usedFallback: true, reason: 'load-exception' };
    }

    if (typeof global.requestAnimationFrame === 'function') {
      state.rafId = global.requestAnimationFrame(updateProgressLoop);
    }

    return { started: true, usedFallback: false, reason: 'loading' };
  }

  function close(reason) {
    if (!state.active) return;
    cleanup(reason || 'manual', false);
  }

  function getState() {
    var activeTimers = (state.loadTimer != null ? 1 : 0) + (state.maxTimer != null ? 1 : 0);
    return {
      active: state.active,
      playing: state.playing,
      rafActive: state.rafId != null,
      activeTimerCount: activeTimers,
      loadTimeoutMs: state.loadTimeoutMs,
      maxDurationMs: state.maxDurationMs,
      lastCloseReason: state.lastCloseReason,
      fallbackCount: state.fallbackCount,
      triggerCount: state.triggerCount,
      cleanupCount: state.cleanupCount,
      videoLoadCallCount: state.videoLoadCallCount,
      defaultSources: DEFAULT_SOURCES.slice()
    };
  }

  try {
    if (typeof global !== 'undefined' && typeof global.addEventListener === 'function') {
      global.addEventListener('pagehide', function () { if (state.active) cleanup('pagehide', false); });
      global.addEventListener('beforeunload', function () { if (state.active) cleanup('beforeunload', false); });
    }
  } catch (e) {}

  global.triggerFinalExamEpicClear = triggerFinalExamEpicClear;
  global.EpicClearOverlay = {
    LOAD_TIMEOUT_MS: LOAD_TIMEOUT_MS,
    MAX_DURATION_MS: MAX_DURATION_MS,
    DEFAULT_SOURCES: DEFAULT_SOURCES,
    shouldAllowEpicVideo: shouldAllowEpicVideo,
    triggerFinalExamEpicClear: triggerFinalExamEpicClear,
    close: close,
    getState: getState
  };
})(typeof window !== 'undefined' ? window : globalThis);
