/* ============================================================================
 * epic-audio-controller.js
 * 期末大關輕量音訊控制與容錯降級模組（防疊音／零預載／缺檔零 404／徹底釋放）
 * - 按需懶載入 ./assets/victory-fanfare-10s.mp3（HTML 初始絕無 <audio src>，preload="none"）
 * - 預留 ./assets/victory-bgm-45s.mp3 可選開關（enableBgm 預設 false，停用時絕不發請求、零 404）
 * - 播放前強制停止既有 Web Audio 8-bit（MarioAudioEngine.stopClearAudio）與舊 <audio>
 * - 環境快篩（saveData / prefers-reduced-motion / content: / offline）或 onerror / 3 秒逾時 /
 *   自動播放被擋時，徹底釋放 <audio> 並靜默退回零依賴 Web Audio 合成音效（零 Console 報錯）
 * - 監聽 visibilitychange / pagehide / beforeunload 及外部 stop()：
 *   依序解綁事件 → pause() → currentTime = 0 → removeAttribute('src') → audio.load()
 * ============================================================================ */
(function (global) {
  'use strict';

  var MUTE_STORAGE_KEY = 'jh_g8_audio_mute_v1';
  var ENABLE_BGM_45S = false; // 預留 45 秒 BGM 開關：日後補齊 ./assets/victory-bgm-45s.mp3 改為 true 或呼叫 configure({ enableBgm: true })
  var DEFAULT_FANFARE_SRC = './assets/victory-fanfare-10s.mp3';
  var DEFAULT_BGM_SRC = './assets/victory-bgm-45s.mp3';
  var DEFAULT_LOAD_TIMEOUT_MS = 3000;
  var SAFE_AUDIO_SRC_RE = /^\.\/assets\/[a-zA-Z0-9._-]+\.(mp3|ogg|m4a|wav)$/i;

  var config = {
    enableBgm: ENABLE_BGM_45S,
    fanfareSrc: DEFAULT_FANFARE_SRC,
    bgmSrc: DEFAULT_BGM_SRC,
    loadTimeoutMs: DEFAULT_LOAD_TIMEOUT_MS,
    bgmLoop: true,
    fanfareVolume: 1.0,
    bgmVolume: 0.72
  };

  var memMuted = false;

  var state = {
    active: false,
    playingTrack: '',
    mode: 'idle', // 'idle' | 'mp3' | 'webaudio' | 'muted'
    playSeq: 0,
    loadTimer: null,
    audioEl: null,
    fallbackAudioEl: null,
    audioEngine: null,
    onStateChange: null,
    audioLoadCallCount: 0,
    fallbackCount: 0,
    stopCount: 0,
    lastStopReason: '',
    lastFallbackReason: ''
  };

  function sanitizeAudioSrc(src, fallbackSrc) {
    if (typeof src === 'string') {
      var trimmed = src.trim();
      if (SAFE_AUDIO_SRC_RE.test(trimmed)) return trimmed;
    }
    return fallbackSrc || '';
  }

  function clampVolume(val, fallbackVal) {
    if (typeof val === 'number' && isFinite(val)) {
      return Math.max(0, Math.min(1, val));
    }
    return fallbackVal;
  }

  function readStoredMuted() {
    try {
      if (typeof global.localStorage !== 'undefined' && global.localStorage) {
        var raw = global.localStorage.getItem(MUTE_STORAGE_KEY);
        if (raw === '1') {
          memMuted = true;
          return true;
        }
        if (raw === '0') {
          memMuted = false;
          return false;
        }
      }
    } catch (e) {}
    return !!memMuted;
  }

  function writeStoredMuted(flag) {
    memMuted = !!flag;
    try {
      if (typeof global.localStorage !== 'undefined' && global.localStorage) {
        global.localStorage.setItem(MUTE_STORAGE_KEY, memMuted ? '1' : '0');
      }
    } catch (e) {}
  }

  function getAudioEngine(overrideEngine) {
    return overrideEngine || state.audioEngine || global.MarioAudioEngine || null;
  }

  function isMuted(overrideEngine) {
    var eng = getAudioEngine(overrideEngine);
    try {
      if (eng && typeof eng.isMuted === 'function') {
        return !!eng.isMuted();
      }
    } catch (e) {}
    return readStoredMuted();
  }

  function safeStopWebAudio(overrideEngine) {
    try {
      var eng = getAudioEngine(overrideEngine);
      if (eng && typeof eng.stopClearAudio === 'function') {
        eng.stopClearAudio();
      }
    } catch (e) {}
  }

  function safePlayWebAudio(expectedSeq, fallbackEraKey, overrideEngine) {
    var eraKey = (typeof fallbackEraKey === 'string' && fallbackEraKey.trim())
      ? fallbackEraKey.trim()
      : 'epicFinal';
    var eng = getAudioEngine(overrideEngine);
    if (!eng || isMuted(eng)) return;

    var run = function () {
      if (state.playSeq !== expectedSeq || isMuted(eng)) return;
      try {
        if (typeof eng.playEraClear === 'function') {
          eng.playEraClear(eraKey);
        } else if (typeof eng.play === 'function') {
          eng.play('marioCourseClear');
        }
      } catch (e) {}
    };

    try {
      if (typeof eng.ensureAudioReady === 'function') {
        Promise.resolve(eng.ensureAudioReady()).then(function () {
          if (state.playSeq === expectedSeq) run();
        }).catch(function () {});
      } else {
        run();
      }
    } catch (e) {}
  }

  function clearLoadTimer() {
    if (state.loadTimer != null) {
      clearTimeout(state.loadTimer);
      state.loadTimer = null;
    }
  }

  function releaseAudioElement(audioEl, forceReload) {
    if (!audioEl) return;
    try {
      // 先解綁所有事件，避免空 src 呼叫 load() 觸發多餘 onerror
      audioEl.oncanplay = null;
      audioEl.onplaying = null;
      audioEl.onended = null;
      audioEl.onerror = null;

      var hadSrc = !!(typeof audioEl.getAttribute === 'function' && audioEl.getAttribute('src'));
      var sources = audioEl.querySelectorAll ? audioEl.querySelectorAll('source') : [];
      var hadSources = sources.length > 0;

      if (typeof audioEl.pause === 'function') {
        try { audioEl.pause(); } catch (e) {}
      }
      try {
        if (typeof audioEl.currentTime === 'number') {
          audioEl.currentTime = 0;
        }
      } catch (e) {}

      for (var i = sources.length - 1; i >= 0; i--) {
        if (sources[i] && sources[i].parentNode) {
          sources[i].parentNode.removeChild(sources[i]);
        }
      }

      if (typeof audioEl.removeAttribute === 'function') {
        audioEl.removeAttribute('src');
      } else {
        try { audioEl.src = ''; } catch (e) {}
      }

      if ((forceReload || hadSrc || hadSources) && typeof audioEl.load === 'function') {
        audioEl.load();
        state.audioLoadCallCount += 1;
      }
    } catch (e) {}
  }

  function notifyStateChange() {
    if (typeof state.onStateChange === 'function') {
      try { state.onStateChange(getState()); } catch (e) {}
    }
  }

  function shouldAllowExternalAudio(envOverride) {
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

  function resolveAudioElement(overrideEl) {
    if (overrideEl) return overrideEl;
    try {
      if (typeof document !== 'undefined') {
        var domEl = document.getElementById('epic-clear-audio');
        if (domEl) return domEl;
      }
    } catch (e) {}
    if (!state.fallbackAudioEl && typeof global.Audio === 'function') {
      try {
        var el = new global.Audio();
        el.preload = 'none';
        if (typeof el.setAttribute === 'function') {
          el.setAttribute('preload', 'none');
        }
        state.fallbackAudioEl = el;
      } catch (e) {}
    }
    return state.fallbackAudioEl;
  }

  function isDocumentHidden() {
    try {
      return !!(typeof document !== 'undefined' && (document.hidden || document.visibilityState === 'hidden'));
    } catch (e) {
      return false;
    }
  }

  function stop(reason, options) {
    var opts = options || {};
    var stopWebAudio = opts.stopWebAudio !== false;
    var wasActive = state.active || !!state.playingTrack;
    state.playSeq += 1;
    state.active = false;
    state.playingTrack = '';
    state.mode = isMuted(opts.audioEngine) ? 'muted' : 'idle';
    state.lastStopReason = reason || 'manual';
    state.stopCount += 1;

    clearLoadTimer();

    var domEl = null;
    try {
      if (typeof document !== 'undefined') {
        domEl = document.getElementById('epic-clear-audio');
      }
    } catch (e) {}

    if (state.audioEl) {
      releaseAudioElement(state.audioEl, wasActive);
    }
    if (domEl && domEl !== state.audioEl) {
      releaseAudioElement(domEl, false);
    }
    if (state.fallbackAudioEl && state.fallbackAudioEl !== state.audioEl) {
      releaseAudioElement(state.fallbackAudioEl, false);
    }

    if (stopWebAudio) {
      safeStopWebAudio(opts.audioEngine);
    }

    state.audioEl = null;
    notifyStateChange();
  }

  function configure(partialCfg) {
    if (!partialCfg || typeof partialCfg !== 'object') return getConfig();
    if (typeof partialCfg.enableBgm === 'boolean') {
      config.enableBgm = partialCfg.enableBgm;
    }
    if (typeof partialCfg.fanfareSrc === 'string') {
      var safeFanfare = sanitizeAudioSrc(partialCfg.fanfareSrc, '');
      if (safeFanfare) config.fanfareSrc = safeFanfare;
    }
    if (typeof partialCfg.bgmSrc === 'string') {
      var safeBgm = sanitizeAudioSrc(partialCfg.bgmSrc, '');
      if (safeBgm) config.bgmSrc = safeBgm;
    }
    if (typeof partialCfg.loadTimeoutMs === 'number' && isFinite(partialCfg.loadTimeoutMs) && partialCfg.loadTimeoutMs > 0) {
      config.loadTimeoutMs = Math.min(DEFAULT_LOAD_TIMEOUT_MS, partialCfg.loadTimeoutMs);
    }
    if (typeof partialCfg.bgmLoop === 'boolean') {
      config.bgmLoop = partialCfg.bgmLoop;
    }
    if (typeof partialCfg.fanfareVolume === 'number') {
      config.fanfareVolume = clampVolume(partialCfg.fanfareVolume, config.fanfareVolume);
    }
    if (typeof partialCfg.bgmVolume === 'number') {
      config.bgmVolume = clampVolume(partialCfg.bgmVolume, config.bgmVolume);
    }
    return getConfig();
  }

  function getConfig() {
    return {
      enableBgm: config.enableBgm,
      fanfareSrc: config.fanfareSrc,
      bgmSrc: config.bgmSrc,
      loadTimeoutMs: config.loadTimeoutMs,
      bgmLoop: config.bgmLoop,
      fanfareVolume: config.fanfareVolume,
      bgmVolume: config.bgmVolume
    };
  }

  function startTrack(trackName, src, options, mySeq) {
    var opts = options || {};
    var audioEl = resolveAudioElement(opts.audioEl);
    var eng = getAudioEngine(opts.audioEngine);
    var isBgm = trackName === 'bgm';
    var loadTimeoutMs = (typeof opts.loadTimeoutMs === 'number' && isFinite(opts.loadTimeoutMs) && opts.loadTimeoutMs > 0)
      ? Math.min(DEFAULT_LOAD_TIMEOUT_MS, opts.loadTimeoutMs)
      : config.loadTimeoutMs;
    var allowWebAudioFallback = !isBgm && opts.fallbackToWebAudio !== false;

    if (!audioEl || !src) {
      if (allowWebAudioFallback) {
        triggerTrackFallback(mySeq, trackName, 'missing-audio-el', opts, eng);
        return { started: false, mode: 'webaudio', reason: 'missing-audio-el' };
      }
      return { started: false, mode: 'idle', reason: 'missing-audio-el' };
    }

    releaseAudioElement(audioEl, false);
    state.audioEl = audioEl;
    state.active = true;
    state.playingTrack = trackName;
    state.mode = 'mp3';

    var settled = false;
    var startedPlaying = false;

    function handleFailure(reason) {
      if (settled || state.playSeq !== mySeq) return;
      settled = true;
      clearLoadTimer();
      releaseAudioElement(audioEl, true);
      if (state.audioEl === audioEl) state.audioEl = null;
      state.active = false;
      state.playingTrack = '';

      if (allowWebAudioFallback) {
        triggerTrackFallback(mySeq, trackName, reason, opts, eng);
      } else {
        state.mode = 'idle';
        state.lastFallbackReason = reason;
        notifyStateChange();
      }
    }

    audioEl.preload = 'none';
    audioEl.loop = isBgm ? !!config.bgmLoop : false;
    try {
      audioEl.muted = false;
      audioEl.volume = isBgm ? config.bgmVolume : config.fanfareVolume;
      if (typeof audioEl.setAttribute === 'function') {
        audioEl.setAttribute('preload', 'none');
      }
    } catch (e) {}

    audioEl.onplaying = function () {
      if (state.playSeq !== mySeq) return;
      startedPlaying = true;
      clearLoadTimer();
      notifyStateChange();
    };

    audioEl.oncanplay = function () {
      if (state.playSeq !== mySeq) return;
      clearLoadTimer();
    };

    audioEl.onerror = function () {
      handleFailure('audio-error');
    };

    audioEl.onended = function () {
      if (settled || state.playSeq !== mySeq) return;
      settled = true;
      clearLoadTimer();
      releaseAudioElement(audioEl, true);
      if (state.audioEl === audioEl) state.audioEl = null;

      var shouldChainBgm = !isBgm && (typeof opts.enableBgm === 'boolean' ? opts.enableBgm : config.enableBgm);
      if (shouldChainBgm && !isMuted(eng) && !isDocumentHidden() && state.playSeq === mySeq) {
        var bgmSrc = sanitizeAudioSrc(opts.bgmSrc || config.bgmSrc, DEFAULT_BGM_SRC);
        if (bgmSrc) {
          startTrack('bgm', bgmSrc, opts, mySeq);
          return;
        }
      }

      state.active = false;
      state.playingTrack = '';
      state.mode = 'idle';
      notifyStateChange();
    };

    state.loadTimer = setTimeout(function () {
      state.loadTimer = null;
      if (!startedPlaying && !settled && state.playSeq === mySeq) {
        handleFailure('load-timeout');
      }
    }, loadTimeoutMs);

    try {
      if (typeof audioEl.setAttribute === 'function') {
        audioEl.setAttribute('src', src);
      } else {
        audioEl.src = src;
      }
    } catch (e) {
      handleFailure('src-exception');
      return { started: false, mode: allowWebAudioFallback ? 'webaudio' : 'idle', reason: 'src-exception' };
    }

    try {
      var playPromise = typeof audioEl.play === 'function' ? audioEl.play() : null;
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.then(function () {
          if (state.playSeq !== mySeq) {
            // 僅在無新音軌或已改用其他元素時才補清，避免誤殺共用 DOM <audio> 的新音軌
            if (!state.active || state.audioEl !== audioEl) {
              releaseAudioElement(audioEl, true);
            }
            return;
          }
          startedPlaying = true;
          clearLoadTimer();
          notifyStateChange();
        }).catch(function () {
          handleFailure('autoplay-blocked');
        });
      }
    } catch (e) {
      handleFailure('play-exception');
      return { started: false, mode: allowWebAudioFallback ? 'webaudio' : 'idle', reason: 'play-exception' };
    }

    notifyStateChange();
    return { started: true, mode: 'mp3', reason: 'loading' };
  }

  function triggerTrackFallback(expectedSeq, trackName, reason, opts, eng) {
    state.fallbackCount += 1;
    state.lastFallbackReason = reason || 'fallback';
    state.active = false;
    state.playingTrack = '';
    state.mode = isMuted(eng) ? 'muted' : 'webaudio';

    if (!isMuted(eng) && !isDocumentHidden()) {
      safePlayWebAudio(expectedSeq, opts && opts.fallbackEraKey, eng);
    }

    if (opts && typeof opts.onFallback === 'function') {
      try {
        opts.onFallback({ reason: reason, track: trackName });
      } catch (e) {}
    }
    notifyStateChange();
  }

  /**
   * 按需懶載入並播放期末大破關音效 ./assets/victory-fanfare-10s.mp3
   */
  function playVictoryFanfare(options) {
    var opts = options || {};
    var eng = getAudioEngine(opts.audioEngine);
    state.audioEngine = eng;
    state.onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : null;

    // 播放新音軌前，先停止既有 Web Audio 8-bit 與舊 <audio>
    stop('pre-play-reset', { audioEngine: eng, stopWebAudio: true });
    var mySeq = state.playSeq;

    if (isMuted(eng)) {
      state.mode = 'muted';
      notifyStateChange();
      return { started: false, mode: 'muted', reason: 'muted' };
    }

    if (isDocumentHidden()) {
      state.mode = 'idle';
      notifyStateChange();
      return { started: false, mode: 'idle', reason: 'document-hidden' };
    }

    var envCheck = shouldAllowExternalAudio(opts.envOverride);
    if (!envCheck.allowed) {
      triggerTrackFallback(mySeq, 'fanfare', envCheck.reason, opts, eng);
      return { started: false, mode: 'webaudio', reason: envCheck.reason };
    }

    var fanfareSrc = sanitizeAudioSrc(opts.fanfareSrc || config.fanfareSrc, DEFAULT_FANFARE_SRC);
    return startTrack('fanfare', fanfareSrc, opts, mySeq);
  }

  /**
   * 僅在 enableBgm === true 時按需啟動 ./assets/victory-bgm-45s.mp3；
   * 預設停用時直接安全略過，絕不發出 404 請求。
   */
  function playBgmIfEnabled(options) {
    var opts = options || {};
    var enabled = typeof opts.enableBgm === 'boolean' ? opts.enableBgm : config.enableBgm;
    if (!enabled) {
      return { started: false, mode: 'disabled', reason: 'bgm-disabled' };
    }

    var eng = getAudioEngine(opts.audioEngine);
    state.audioEngine = eng;
    stop('pre-bgm-reset', { audioEngine: eng, stopWebAudio: true });
    var mySeq = state.playSeq;

    if (isMuted(eng)) {
      state.mode = 'muted';
      notifyStateChange();
      return { started: false, mode: 'muted', reason: 'muted' };
    }

    if (isDocumentHidden()) {
      return { started: false, mode: 'idle', reason: 'document-hidden' };
    }

    var envCheck = shouldAllowExternalAudio(opts.envOverride);
    if (!envCheck.allowed) {
      return { started: false, mode: 'disabled', reason: envCheck.reason };
    }

    var bgmSrc = sanitizeAudioSrc(opts.bgmSrc || config.bgmSrc, DEFAULT_BGM_SRC);
    return startTrack('bgm', bgmSrc, opts, mySeq);
  }

  function setMuted(flag, options) {
    var opts = options || {};
    var nextMuted = !!flag;
    var eng = getAudioEngine(opts.audioEngine);

    writeStoredMuted(nextMuted);
    try {
      if (eng && typeof eng.setMuted === 'function') {
        eng.setMuted(nextMuted, true);
      } else if (eng && typeof eng.updateButton === 'function') {
        eng.updateButton();
      }
    } catch (e) {}

    if (nextMuted) {
      stop('mute', { audioEngine: eng, stopWebAudio: true });
    } else if (state.mode === 'muted') {
      state.mode = 'idle';
      notifyStateChange();
    }
    return nextMuted;
  }

  function toggleMute(options) {
    var opts = options || {};
    var nextMuted = !isMuted(opts.audioEngine);
    return setMuted(nextMuted, opts);
  }

  function getState() {
    return {
      active: state.active,
      playingTrack: state.playingTrack,
      mode: state.mode,
      muted: isMuted(),
      enableBgm: config.enableBgm,
      activeTimerCount: state.loadTimer != null ? 1 : 0,
      audioLoadCallCount: state.audioLoadCallCount,
      fallbackCount: state.fallbackCount,
      stopCount: state.stopCount,
      lastStopReason: state.lastStopReason,
      lastFallbackReason: state.lastFallbackReason,
      fanfareSrc: config.fanfareSrc,
      bgmSrc: config.bgmSrc
    };
  }

  // 全域生命週期保護：切背景／隱藏／離頁即刻停止並釋放 <audio> 與 Web Audio 降級排程
  try {
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', function () {
        if (isDocumentHidden() && (state.active || state.playingTrack || state.audioEl || state.mode === 'webaudio')) {
          stop('visibilitychange');
        }
      });
    }
    if (typeof global !== 'undefined' && typeof global.addEventListener === 'function') {
      global.addEventListener('pagehide', function () {
        if (state.active || state.playingTrack || state.audioEl || state.mode === 'webaudio') stop('pagehide');
      });
      global.addEventListener('beforeunload', function () {
        if (state.active || state.playingTrack || state.audioEl || state.mode === 'webaudio') stop('beforeunload');
      });
    }
  } catch (e) {}

  global.EpicAudioController = {
    ENABLE_BGM_45S: ENABLE_BGM_45S,
    DEFAULT_FANFARE_SRC: DEFAULT_FANFARE_SRC,
    DEFAULT_BGM_SRC: DEFAULT_BGM_SRC,
    DEFAULT_LOAD_TIMEOUT_MS: DEFAULT_LOAD_TIMEOUT_MS,
    configure: configure,
    getConfig: getConfig,
    shouldAllowExternalAudio: shouldAllowExternalAudio,
    playVictoryFanfare: playVictoryFanfare,
    playBgmIfEnabled: playBgmIfEnabled,
    stop: stop,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    getState: getState
  };
})(typeof window !== 'undefined' ? window : globalThis);
