/* ============================================================================
 * app-updater.js
 * jh-cap-exam 獨立非破壞性即時更新提醒外掛（ES5 / UMD，支援瀏覽器與 Node 測試）
 * - 受 window.JH_FEATURE_FLAGS.autoUpdateNotice 開關控制；異常一律靜默降級
 * - 核心機制：
 *   1. 頁面空閒啟動與 visibilitychange 切回前景時，以 cache:'no-store' 檢查 ./version.json
 *   2. 3 秒逾時熔斷 ＋ 10 分鐘冷卻（600000ms，localStorage try/catch ＋ memoryStore 備援）
 *   3. 偵測到新版時嚴格檢查是否為作答中／交卷中：作答中絕不強制重整、絕不彈出干擾
 *   4. 非作答／非交卷狀態顯示非阻斷浮動更新提示條（>= 44px 按鈕、禁 backdrop-filter、零自動重整）
 *   5. 遇 file://、content://、離線、逾時、非 200 或壞 JSON 時靜默降級且零報錯
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.AppUpdater = factory(root);
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (globalObj) {
  'use strict';

  var VERSION_URL = './version.json';
  var FETCH_TIMEOUT_MS = 3000;
  var COOLDOWN_MS = 10 * 60 * 1000;
  var LAST_CHECK_KEY = 'jh_g8_update_last_check_v1';
  var DISMISSED_VER_KEY = 'jh_g8_update_dismissed_v1';

  function createUpdater(customEnv) {
    var env = customEnv || {};
    var win = env.window || (typeof window !== 'undefined' ? window : null);
    var doc = env.document || (typeof document !== 'undefined' ? document : null);
    var memStore = {};
    var installed = false;
    var checking = false;
    var pendingUpdate = null;
    var bannerEl = null;
    var visListener = null;
    var idleTimer = null;
    var idleHandle = null;
    var lastCheckResult = null;
    var reloadTriggeredCount = 0;

    function nowMs() {
      return typeof env.now === 'function' ? env.now() : Date.now();
    }

    function getFlags() {
      if (env.flags && typeof env.flags === 'object') return env.flags;
      var g = win || globalObj;
      return (g && g.JH_FEATURE_FLAGS && typeof g.JH_FEATURE_FLAGS === 'object') ? g.JH_FEATURE_FLAGS : {};
    }

    function isFeatureEnabled() {
      var flags = getFlags();
      return flags.autoUpdateNotice !== false;
    }

    function getCurrentVersion() {
      if (env.currentVersion) return String(env.currentVersion).trim();
      var flags = getFlags();
      return flags.assetVersion ? String(flags.assetVersion).trim() : '';
    }

    function storeGet(key) {
      try {
        var g = win || globalObj;
        if (g && g.ExamSyncGuard && g.ExamSyncGuard.ResilientStorage) {
          var v = g.ExamSyncGuard.ResilientStorage.getItem(key);
          if (v != null) return String(v);
        } else if (typeof localStorage !== 'undefined' && localStorage) {
          var lv = localStorage.getItem(key);
          if (lv != null) return String(lv);
        }
      } catch (e) {}
      return Object.prototype.hasOwnProperty.call(memStore, key) ? memStore[key] : null;
    }

    function storeSet(key, val) {
      var s = String(val == null ? '' : val);
      memStore[key] = s;
      try {
        var g = win || globalObj;
        if (g && g.ExamSyncGuard && g.ExamSyncGuard.ResilientStorage) {
          g.ExamSyncGuard.ResilientStorage.setItem(key, s);
        } else if (typeof localStorage !== 'undefined' && localStorage) {
          localStorage.setItem(key, s);
        }
      } catch (e) {}
    }

    function getProtocol() {
      if (env.protocol != null) return String(env.protocol);
      try {
        return (win && win.location && win.location.protocol) ? String(win.location.protocol) : 'https:';
      } catch (e) {
        return 'https:';
      }
    }

    function isOnline() {
      if (typeof env.onLine === 'boolean') return env.onLine;
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      } catch (e) {}
      return true;
    }

    function isQuizOrSubmittingBusy() {
      try {
        if (typeof env.isQuizBusy === 'function') return !!env.isQuizBusy();
        var g = win || globalObj;
        if (g && g.__JH_CAP_APP__ && typeof g.__JH_CAP_APP__.isQuizBusy === 'function') {
          if (g.__JH_CAP_APP__.isQuizBusy()) return true;
        }
        if (doc && doc.body && doc.body.classList && doc.body.classList.contains('mode-quiz')) {
          return true;
        }
        if (doc && typeof doc.getElementById === 'function') {
          var qView = doc.getElementById('view-quiz');
          if (qView && qView.classList && !qView.classList.contains('hidden')) return true;
        }
      } catch (e) {}
      return false;
    }

    function buildVersionUrl(baseUrl) {
      var u = String(baseUrl || VERSION_URL).trim();
      var sep = u.indexOf('?') === -1 ? '?' : '&';
      return u + sep + 't=' + encodeURIComponent(String(nowMs()));
    }

    function fetchJsonWithTimeout(url, timeoutMs) {
      var fetchFn = env.fetch || (win && typeof win.fetch === 'function' ? win.fetch.bind(win) : (typeof fetch === 'function' ? fetch : null));
      if (!fetchFn) return Promise.reject(new Error('NO_FETCH'));

      var ms = timeoutMs || FETCH_TIMEOUT_MS;
      return new Promise(function (resolve, reject) {
        var settled = false;
        var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          try { if (ctrl) ctrl.abort(); } catch (e) {}
          reject(new Error('TIMEOUT'));
        }, ms);

        var opts = { method: 'GET', cache: 'no-store' };
        if (ctrl) opts.signal = ctrl.signal;

        var p;
        try {
          p = fetchFn(url, opts);
        } catch (syncErr) {
          clearTimeout(timer);
          settled = true;
          reject(syncErr);
          return;
        }

        Promise.resolve(p).then(function (resp) {
          if (settled) return;
          if (!resp || !resp.ok) {
            settled = true;
            clearTimeout(timer);
            reject(new Error('HTTP_' + (resp ? resp.status : 'ERR')));
            return;
          }
          var textPromise = (typeof resp.text === 'function')
            ? resp.text()
            : (typeof resp.json === 'function' ? resp.json().then(function (j) { return JSON.stringify(j); }) : Promise.reject(new Error('BAD_RESP')));
          return textPromise.then(function (txt) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try {
              var parsed = JSON.parse(String(txt || '').trim());
              if (!parsed || typeof parsed !== 'object' || !parsed.version) {
                reject(new Error('INVALID_VERSION_JSON'));
                return;
              }
              resolve({
                version: String(parsed.version).trim(),
                releasedAt: String(parsed.releasedAt || '').trim(),
                notes: String(parsed.notes || '').trim().slice(0, 120)
              });
            } catch (parseErr) {
              reject(new Error('JSON_PARSE_ERROR'));
            }
          });
        }).catch(function (err) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err || new Error('FETCH_ERROR'));
        });
      });
    }

    function hideBanner() {
      try {
        if (bannerEl && bannerEl.parentNode) {
          bannerEl.parentNode.removeChild(bannerEl);
        }
        bannerEl = null;
      } catch (e) {}
    }

    function applyManualUpdate(targetVersion) {
      if (isQuizOrSubmittingBusy()) return false;
      reloadTriggeredCount += 1;
      if (typeof env.onManualReload === 'function') {
        try { env.onManualReload(targetVersion); } catch (e) {}
        return true;
      }
      try {
        if (win && win.location) {
          if (typeof URL !== 'undefined') {
            var nextUrl = new URL(win.location.href);
            nextUrl.searchParams.set('v', String(targetVersion || nowMs()));
            win.location.replace(nextUrl.href);
          } else if (typeof win.location.reload === 'function') {
            win.location.reload();
          }
        }
      } catch (e) {}
      return true;
    }

    function showUpdateBanner(info) {
      if (!info || !info.version) return false;
      if (isQuizOrSubmittingBusy()) {
        pendingUpdate = info;
        return false;
      }
      if (storeGet(DISMISSED_VER_KEY) === info.version) {
        return false;
      }
      if (typeof env.onUpdateAvailable === 'function') {
        try { env.onUpdateAvailable(info); } catch (e) {}
      }
      if (!doc || !doc.body || bannerEl) return true;
      try {
        var bar = doc.createElement('div');
        bar.id = 'jh-update-banner';
        bar.setAttribute('role', 'status');
        bar.setAttribute('aria-live', 'polite');
        bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;max-width:520px;margin:0 auto;z-index:948;' +
          'background:#0f172a;color:#f8fafc;border:2px solid #38bdf8;border-radius:12px;padding:10px 12px;' +
          'box-shadow:0 8px 24px rgba(2,6,23,0.45);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;' +
          'font-size:13px;line-height:1.45;';

        var msgBox = doc.createElement('div');
        msgBox.style.cssText = 'flex:1 1 220px;min-width:0;';
        var titleEl = doc.createElement('strong');
        titleEl.textContent = '✨ 發現新版學習系統（v' + info.version + '）';
        msgBox.appendChild(titleEl);
        if (info.notes) {
          var noteEl = doc.createElement('div');
          noteEl.style.cssText = 'font-size:11.8px;color:#cbd5e1;margin-top:2px;';
          noteEl.textContent = info.notes;
          msgBox.appendChild(noteEl);
        }

        var actBox = doc.createElement('div');
        actBox.style.cssText = 'display:flex;gap:6px;flex:0 0 auto;';

        var btnReload = doc.createElement('button');
        btnReload.type = 'button';
        btnReload.textContent = '🔄 立即更新';
        btnReload.style.cssText = 'min-height:44px;padding:8px 12px;border:none;border-radius:10px;background:#38bdf8;color:#0f172a;font-weight:800;font-size:13px;cursor:pointer;';
        btnReload.onclick = function () { applyManualUpdate(info.version); };

        var btnLater = doc.createElement('button');
        btnLater.type = 'button';
        btnLater.textContent = '稍後';
        btnLater.style.cssText = 'min-height:44px;padding:8px 12px;border:1px solid #64748b;border-radius:10px;background:transparent;color:#e2e8f0;font-weight:700;font-size:13px;cursor:pointer;';
        btnLater.onclick = function () {
          storeSet(DISMISSED_VER_KEY, info.version);
          pendingUpdate = null;
          hideBanner();
        };

        actBox.appendChild(btnReload);
        actBox.appendChild(btnLater);
        bar.appendChild(msgBox);
        bar.appendChild(actBox);
        doc.body.appendChild(bar);
        bannerEl = bar;
        return true;
      } catch (e) {
        return false;
      }
    }

    function flushPendingBanner() {
      if (!pendingUpdate) return false;
      if (isQuizOrSubmittingBusy()) return false;
      var info = pendingUpdate;
      pendingUpdate = null;
      return showUpdateBanner(info);
    }

    function checkForUpdate(opts) {
      var options = opts || {};
      try {
        if (!isFeatureEnabled()) {
          lastCheckResult = { ok: false, skipped: true, reason: 'FLAG_DISABLED' };
          return Promise.resolve(lastCheckResult);
        }
        var proto = getProtocol();
        if (proto === 'file:' || proto === 'content:') {
          lastCheckResult = { ok: false, skipped: true, reason: 'UNSUPPORTED_PROTOCOL' };
          return Promise.resolve(lastCheckResult);
        }
        if (!isOnline()) {
          lastCheckResult = { ok: false, skipped: true, reason: 'OFFLINE' };
          return Promise.resolve(lastCheckResult);
        }
        if (checking) {
          lastCheckResult = { ok: false, skipped: true, reason: 'IN_FLIGHT' };
          return Promise.resolve(lastCheckResult);
        }
        var cooldown = options.cooldownMs != null ? Number(options.cooldownMs) : COOLDOWN_MS;
        var lastTs = Number(storeGet(LAST_CHECK_KEY) || 0);
        if (!options.force && lastTs > 0 && (nowMs() - lastTs) < cooldown) {
          if (pendingUpdate && !isQuizOrSubmittingBusy()) {
            flushPendingBanner();
          }
          lastCheckResult = { ok: true, skipped: true, reason: 'COOLDOWN_ACTIVE' };
          return Promise.resolve(lastCheckResult);
        }

        checking = true;
        storeSet(LAST_CHECK_KEY, String(nowMs()));
        var url = buildVersionUrl(options.versionUrl || env.versionUrl || VERSION_URL);
        var timeoutMs = options.timeoutMs != null ? Number(options.timeoutMs) : FETCH_TIMEOUT_MS;

        return fetchJsonWithTimeout(url, timeoutMs).then(function (remote) {
          checking = false;
          var curVer = getCurrentVersion();
          var hasUpdate = !!(remote.version && curVer && remote.version !== curVer);
          var busy = isQuizOrSubmittingBusy();
          var bannerShown = false;
          if (hasUpdate) {
            if (busy) {
              pendingUpdate = remote;
            } else {
              bannerShown = showUpdateBanner(remote);
            }
          }
          lastCheckResult = {
            ok: true,
            hasUpdate: hasUpdate,
            currentVersion: curVer,
            remoteVersion: remote.version,
            deferredDueToQuiz: !!(hasUpdate && busy),
            bannerShown: bannerShown,
            autoReloaded: false
          };
          return lastCheckResult;
        }).catch(function (err) {
          checking = false;
          lastCheckResult = {
            ok: false,
            degraded: true,
            reason: (err && err.message) ? String(err.message) : 'FETCH_FAILED',
            autoReloaded: false
          };
          return lastCheckResult;
        });
      } catch (e) {
        checking = false;
        lastCheckResult = { ok: false, degraded: true, reason: 'UNEXPECTED_CAUGHT', autoReloaded: false };
        return Promise.resolve(lastCheckResult);
      }
    }

    function scheduleIdle(fn) {
      try {
        if (win && typeof win.requestIdleCallback === 'function') {
          idleHandle = win.requestIdleCallback(function () {
            idleHandle = null;
            fn();
          }, { timeout: 2500 });
        } else {
          idleTimer = setTimeout(function () {
            idleTimer = null;
            fn();
          }, 600);
        }
      } catch (e) {
        idleTimer = setTimeout(function () {
          idleTimer = null;
          fn();
        }, 600);
      }
    }

    function init() {
      try {
        if (!isFeatureEnabled()) return { active: false, reason: 'FLAG_DISABLED' };
        if (installed) return { active: true, alreadyInstalled: true };
        installed = true;

        scheduleIdle(function () {
          checkForUpdate({ force: false });
        });

        if (doc && typeof doc.addEventListener === 'function') {
          visListener = function () {
            if (!doc.hidden) {
              if (pendingUpdate && !isQuizOrSubmittingBusy()) {
                flushPendingBanner();
              }
              checkForUpdate({ force: false });
            }
          };
          doc.addEventListener('visibilitychange', visListener);
        }
        return { active: true, version: getCurrentVersion() };
      } catch (e) {
        return { active: false, reason: 'INIT_CAUGHT' };
      }
    }

    function destroy() {
      try {
        if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
        if (idleHandle != null) {
          try { if (win && typeof win.cancelIdleCallback === 'function') win.cancelIdleCallback(idleHandle); } catch (e) {}
          idleHandle = null;
        }
        if (doc && visListener && typeof doc.removeEventListener === 'function') {
          doc.removeEventListener('visibilitychange', visListener);
        }
        hideBanner();
        visListener = null;
        pendingUpdate = null;
        checking = false;
        installed = false;
      } catch (e) {}
    }

    function getState() {
      return {
        installed: installed,
        enabled: isFeatureEnabled(),
        checking: checking,
        currentVersion: getCurrentVersion(),
        pendingUpdate: pendingUpdate ? Object.assign({}, pendingUpdate) : null,
        bannerVisible: !!bannerEl,
        reloadTriggeredCount: reloadTriggeredCount,
        lastCheckResult: lastCheckResult
      };
    }

    return {
      VERSION_URL: VERSION_URL,
      FETCH_TIMEOUT_MS: FETCH_TIMEOUT_MS,
      COOLDOWN_MS: COOLDOWN_MS,
      init: init,
      destroy: destroy,
      checkForUpdate: checkForUpdate,
      flushPendingBanner: flushPendingBanner,
      applyManualUpdate: applyManualUpdate,
      getState: getState
    };
  }

  var singleton = createUpdater();
  singleton.createInstance = createUpdater;
  return singleton;
});
