/* ============================================================================
 * app-safety-net.js
 * jh-cap-exam 獨立非破壞性除錯與安全模式外掛（ES5 / UMD，支援瀏覽器與 Node 測試）
 * - 受 window.JH_FEATURE_FLAGS.safetyNet 開關控制；任何內部異常皆靜默吸收，絕不阻斷交卷或白屏
 * - 功能：
 *   1. 全域捕捉 window error 與 unhandledrejection，維護上限 20 筆去敏環形緩衝區（零個資／零金鑰）
 *   2. 僅在網址含 ?debug=1 時提供輕量固定浮動診斷檢視面板（不影響手機 < 768px 100dvh 單屏）
 *   3. 連續異常達 3 次時顯示非阻斷「切換輕量安全模式」提示條（保留作答、錯題本與 GAS 同步）
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.AppSafetyNet = factory(root);
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (globalObj) {
  'use strict';

  var MAX_BUFFER = 20;
  var CONSECUTIVE_LIMIT = 3;
  var SAFE_MODE_KEY = 'jh_g8_safe_mode_v1';
  var CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

  function createSafetyNet(customEnv) {
    var env = customEnv || {};
    var win = env.window || (typeof window !== 'undefined' ? window : null);
    var doc = env.document || (typeof document !== 'undefined' ? document : null);
    var memSafeMode = false;
    var buffer = [];
    var seqCounter = 0;
    var consecutiveErrors = 0;
    var safeModePromptShown = false;
    var installed = false;
    var errorListener = null;
    var rejectionListener = null;
    var debugFabEl = null;
    var debugPanelEl = null;
    var promptBarEl = null;

    function getFlags() {
      if (env.flags && typeof env.flags === 'object') return env.flags;
      var g = win || globalObj;
      return (g && g.JH_FEATURE_FLAGS && typeof g.JH_FEATURE_FLAGS === 'object') ? g.JH_FEATURE_FLAGS : {};
    }

    function isFeatureEnabled() {
      var flags = getFlags();
      return flags.safetyNet !== false;
    }

    function escHtml(val) {
      return String(val == null ? '' : val)
        .replace(CONTROL_CHARS_RE, '')
        .replace(/[&<>"']/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function sanitizeText(val, maxLen) {
      var s = String(val == null ? '' : val).replace(/\r\n?/g, ' ').replace(CONTROL_CHARS_RE, '').trim();
      // 去敏：遮蔽任何金鑰、權杖、信箱、學生個資參數
      s = s.replace(/(token|key|secret|auth|password|cookie|student|studentName|studentId)\s*[:=]\s*[^\s,&;'"}\]]+/gi, '$1=[REDACTED]');
      s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL_REDACTED]');
      var limit = maxLen || 160;
      if (s.length > limit) s = s.slice(0, limit);
      return s;
    }

    function readSafeMode() {
      try {
        var g = win || globalObj;
        if (g && g.ExamSyncGuard && g.ExamSyncGuard.ResilientStorage) {
          var rv = g.ExamSyncGuard.ResilientStorage.getItem(SAFE_MODE_KEY);
          if (rv === '1') { memSafeMode = true; return true; }
          if (rv === '0') { memSafeMode = false; return false; }
        } else if (typeof localStorage !== 'undefined' && localStorage) {
          var v = localStorage.getItem(SAFE_MODE_KEY);
          if (v === '1') { memSafeMode = true; return true; }
          if (v === '0') { memSafeMode = false; return false; }
        }
      } catch (e) {}
      return memSafeMode;
    }

    function writeSafeMode(flag) {
      memSafeMode = !!flag;
      try {
        var g = win || globalObj;
        if (g && g.ExamSyncGuard && g.ExamSyncGuard.ResilientStorage) {
          g.ExamSyncGuard.ResilientStorage.setItem(SAFE_MODE_KEY, memSafeMode ? '1' : '0');
        } else if (typeof localStorage !== 'undefined' && localStorage) {
          localStorage.setItem(SAFE_MODE_KEY, memSafeMode ? '1' : '0');
        }
      } catch (e) {}
      return memSafeMode;
    }

    function isDebugQuery() {
      try {
        var search = env.search != null
          ? String(env.search)
          : (win && win.location ? String(win.location.search || '') : '');
        return /(?:^\?|&)debug=1(?:&|$)/.test(search);
      } catch (e) {
        return false;
      }
    }

    function applySafeModeVisuals(active) {
      try {
        if (doc && doc.body) {
          if (active) {
            doc.body.setAttribute('data-gfx-tier', 'off');
            doc.body.classList.add('jh-safe-mode');
          } else {
            doc.body.classList.remove('jh-safe-mode');
          }
        }
        var g = win || globalObj;
        if (active && g && g.__JH_CAP_APP__ && typeof g.__JH_CAP_APP__.enterSafeMode === 'function') {
          g.__JH_CAP_APP__.enterSafeMode();
        }
      } catch (e) {}
    }

    function enableSafeMode() {
      writeSafeMode(true);
      consecutiveErrors = 0;
      safeModePromptShown = false;
      hideSafeModePrompt();
      applySafeModeVisuals(true);
      if (typeof env.onSafeModeChange === 'function') {
        try { env.onSafeModeChange(true); } catch (e) {}
      }
      renderDebugPanelIfOpen();
      return true;
    }

    function disableSafeMode() {
      writeSafeMode(false);
      applySafeModeVisuals(false);
      if (typeof env.onSafeModeChange === 'function') {
        try { env.onSafeModeChange(false); } catch (e) {}
      }
      renderDebugPanelIfOpen();
      return false;
    }

    function hideSafeModePrompt() {
      try {
        if (promptBarEl && promptBarEl.parentNode) {
          promptBarEl.parentNode.removeChild(promptBarEl);
        }
        promptBarEl = null;
      } catch (e) {}
    }

    function showSafeModePrompt() {
      safeModePromptShown = true;
      if (typeof env.onPromptSafeMode === 'function') {
        try { env.onPromptSafeMode({ consecutiveErrors: consecutiveErrors }); } catch (e) {}
      }
      if (!doc || !doc.body || promptBarEl) return;
      try {
        var bar = doc.createElement('div');
        bar.id = 'jh-safemode-toast';
        bar.setAttribute('role', 'status');
        bar.setAttribute('aria-live', 'polite');
        bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;max-width:520px;margin:0 auto;z-index:950;' +
          'background:#1e293b;color:#f8fafc;border:2px solid #f59e0b;border-radius:12px;padding:10px 12px;' +
          'box-shadow:0 8px 24px rgba(2,6,23,0.45);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;' +
          'font-size:13px;line-height:1.45;';

        var textDiv = doc.createElement('div');
        textDiv.style.cssText = 'flex:1 1 220px;min-width:0;';
        textDiv.textContent = '🛡️ 偵測到連續異常，建議切換「輕量安全模式」（停用特效，完整保留作答與成績同步）。';

        var actWrap = doc.createElement('div');
        actWrap.style.cssText = 'display:flex;gap:6px;flex:0 0 auto;';

        var btnEnable = doc.createElement('button');
        btnEnable.type = 'button';
        btnEnable.textContent = '🛡️ 切換安全模式';
        btnEnable.style.cssText = 'min-height:44px;padding:8px 12px;border:none;border-radius:10px;background:#f59e0b;color:#0f172a;font-weight:800;font-size:13px;cursor:pointer;';
        btnEnable.onclick = function () { enableSafeMode(); };

        var btnDismiss = doc.createElement('button');
        btnDismiss.type = 'button';
        btnDismiss.textContent = '稍後';
        btnDismiss.style.cssText = 'min-height:44px;padding:8px 12px;border:1px solid #64748b;border-radius:10px;background:transparent;color:#e2e8f0;font-weight:700;font-size:13px;cursor:pointer;';
        btnDismiss.onclick = function () { hideSafeModePrompt(); };

        actWrap.appendChild(btnEnable);
        actWrap.appendChild(btnDismiss);
        bar.appendChild(textDiv);
        bar.appendChild(actWrap);
        doc.body.appendChild(bar);
        promptBarEl = bar;
      } catch (e) {}
    }

    function recordError(kind, rawMessage, rawSource) {
      if (!isFeatureEnabled()) return null;
      try {
        seqCounter += 1;
        var entry = {
          seq: seqCounter,
          ts: new Date().toISOString(),
          kind: sanitizeText(kind || 'error', 32),
          message: sanitizeText(rawMessage || 'Unknown error', 160),
          source: sanitizeText(rawSource || '', 80)
        };
        buffer.push(entry);
        if (buffer.length > MAX_BUFFER) {
          buffer = buffer.slice(-MAX_BUFFER);
        }
        consecutiveErrors += 1;
        try {
          if (typeof console !== 'undefined' && typeof console.warn === 'function' && isDebugQuery()) {
            console.warn('[SafetyNet #' + entry.seq + '] ' + entry.kind + ': ' + entry.message);
          }
        } catch (ce) {}
        if (consecutiveErrors >= CONSECUTIVE_LIMIT && !readSafeMode() && !safeModePromptShown) {
          showSafeModePrompt();
        }
        renderDebugPanelIfOpen();
        return entry;
      } catch (e) {
        return null;
      }
    }

    function markHealthy() {
      consecutiveErrors = 0;
      safeModePromptShown = false;
    }

    function renderDebugPanelIfOpen() {
      if (!debugPanelEl || debugPanelEl.style.display === 'none') return;
      try {
        var flags = getFlags();
        var itemsHtml = buffer.length
          ? buffer.slice().reverse().map(function (it) {
              return '<div style="padding:6px 8px;margin-top:6px;border-radius:8px;background:#0f172a;border:1px solid #334155;font-size:11.5px;line-height:1.45;overflow-wrap:anywhere;">' +
                '<strong>#' + it.seq + ' [' + escHtml(it.kind) + ']</strong> ' + escHtml(it.ts.slice(11, 19)) +
                '<br>' + escHtml(it.message) +
                (it.source ? ('<br><span style="color:#94a3b8">' + escHtml(it.source) + '</span>') : '') +
              '</div>';
            }).join('')
          : '<div style="color:#94a3b8;font-size:12px;margin-top:6px;">目前無異常紀錄（環形緩衝區上限 20 筆）。</div>';

        var bodyEl = debugPanelEl.querySelector('[data-safety-body]');
        if (bodyEl) {
          bodyEl.innerHTML =
            '<div style="font-size:12px;color:#cbd5e1;margin-bottom:6px;">' +
              '版本：<strong>' + escHtml(flags.assetVersion || '-') + '</strong>｜' +
              '安全模式：<strong>' + (readSafeMode() ? '🛡️ 開啟' : '正常') + '</strong>｜' +
              '連續異常：<strong>' + consecutiveErrors + ' / ' + CONSECUTIVE_LIMIT + '</strong>' +
            '</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">' +
              '<button type="button" data-sn-toggle-safe="1" style="min-height:44px;padding:6px 10px;border:none;border-radius:8px;background:#f59e0b;color:#0f172a;font-weight:800;font-size:12px;cursor:pointer;">' +
                (readSafeMode() ? '✨ 關閉安全模式' : '🛡️ 切換輕量安全模式') +
              '</button>' +
              '<button type="button" data-sn-clear="1" style="min-height:44px;padding:6px 10px;border:1px solid #475569;border-radius:8px;background:#1e293b;color:#f8fafc;font-weight:700;font-size:12px;cursor:pointer;">🧹 清空紀錄</button>' +
            '</div>' +
            itemsHtml;

          var toggleBtn = bodyEl.querySelector('[data-sn-toggle-safe]');
          if (toggleBtn) {
            toggleBtn.onclick = function () {
              if (readSafeMode()) disableSafeMode();
              else enableSafeMode();
            };
          }
          var clearBtn = bodyEl.querySelector('[data-sn-clear]');
          if (clearBtn) {
            clearBtn.onclick = function () {
              buffer = [];
              consecutiveErrors = 0;
              safeModePromptShown = false;
              renderDebugPanelIfOpen();
            };
          }
        }
      } catch (e) {}
    }

    function mountDebugUi() {
      if (!isDebugQuery() || !doc || !doc.body || debugFabEl) return;
      try {
        var fab = doc.createElement('button');
        fab.id = 'jh-debug-fab';
        fab.type = 'button';
        fab.textContent = '🧪 Debug';
        fab.setAttribute('aria-label', '開啟除錯安全網診斷檢視');
        fab.style.cssText = 'position:fixed;right:12px;bottom:14px;z-index:940;min-height:44px;min-width:44px;padding:8px 12px;' +
          'border:1.5px solid #38bdf8;border-radius:999px;background:#0f172a;color:#e0f2fe;font-weight:800;font-size:12.5px;cursor:pointer;' +
          'box-shadow:0 4px 14px rgba(2,6,23,0.4);';

        var panel = doc.createElement('div');
        panel.id = 'jh-debug-panel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', '除錯安全網診斷面板');
        panel.style.cssText = 'position:fixed;right:12px;bottom:66px;width:min(360px,calc(100vw - 24px));max-height:62dvh;overflow-y:auto;' +
          'z-index:945;display:none;background:#1e293b;color:#f8fafc;border:1.5px solid #38bdf8;border-radius:14px;padding:12px;' +
          'box-shadow:0 12px 30px rgba(2,6,23,0.55);';

        var head = doc.createElement('div');
        head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;';
        var title = doc.createElement('strong');
        title.textContent = '🛡️ 除錯安全網（?debug=1・零個資）';
        title.style.fontSize = '13.5px';
        var closeBtn = doc.createElement('button');
        closeBtn.type = 'button';
        closeBtn.textContent = '✕';
        closeBtn.setAttribute('aria-label', '關閉除錯面板');
        closeBtn.style.cssText = 'min-width:44px;min-height:44px;border:1px solid #475569;border-radius:999px;background:#0f172a;color:#f8fafc;font-weight:800;cursor:pointer;';
        closeBtn.onclick = function () { panel.style.display = 'none'; };
        head.appendChild(title);
        head.appendChild(closeBtn);

        var body = doc.createElement('div');
        body.setAttribute('data-safety-body', '1');
        panel.appendChild(head);
        panel.appendChild(body);

        fab.onclick = function () {
          var isHidden = panel.style.display === 'none';
          panel.style.display = isHidden ? 'block' : 'none';
          if (isHidden) renderDebugPanelIfOpen();
        };

        doc.body.appendChild(fab);
        doc.body.appendChild(panel);
        debugFabEl = fab;
        debugPanelEl = panel;
      } catch (e) {}
    }

    function init() {
      try {
        if (!isFeatureEnabled()) {
          return { active: false, reason: 'FLAG_DISABLED' };
        }
        if (installed) {
          return { active: true, alreadyInstalled: true };
        }
        installed = true;

        if (readSafeMode()) {
          applySafeModeVisuals(true);
        }

        if (win && typeof win.addEventListener === 'function') {
          errorListener = function (ev) {
            var msg = (ev && ev.message) || (ev && ev.error && ev.error.message) || 'Script error';
            var src = (ev && ev.filename) ? (String(ev.filename).split('/').pop() + ':' + (ev.lineno || 0)) : '';
            recordError('error', msg, src);
          };
          rejectionListener = function (ev) {
            var r = ev && ev.reason;
            var msg = (r && r.message) ? r.message : String(r || 'Unhandled promise rejection');
            recordError('unhandledrejection', msg, 'promise');
          };
          win.addEventListener('error', errorListener);
          win.addEventListener('unhandledrejection', rejectionListener);
        }

        if (isDebugQuery()) {
          mountDebugUi();
        }
        return { active: true, safeMode: readSafeMode(), debugUi: isDebugQuery() };
      } catch (e) {
        return { active: false, reason: 'INIT_CAUGHT' };
      }
    }

    function runSafely(fn, fallbackVal) {
      try {
        if (typeof fn === 'function') return fn();
      } catch (err) {
        recordError('guarded', err && err.message ? err.message : String(err), 'runSafely');
      }
      return fallbackVal;
    }

    function destroy() {
      try {
        if (win && typeof win.removeEventListener === 'function') {
          if (errorListener) win.removeEventListener('error', errorListener);
          if (rejectionListener) win.removeEventListener('unhandledrejection', rejectionListener);
        }
        hideSafeModePrompt();
        if (debugFabEl && debugFabEl.parentNode) debugFabEl.parentNode.removeChild(debugFabEl);
        if (debugPanelEl && debugPanelEl.parentNode) debugPanelEl.parentNode.removeChild(debugPanelEl);
        debugFabEl = null;
        debugPanelEl = null;
        errorListener = null;
        rejectionListener = null;
        installed = false;
      } catch (e) {}
    }

    function getState() {
      return {
        installed: installed,
        enabled: isFeatureEnabled(),
        safeMode: readSafeMode(),
        consecutiveErrors: consecutiveErrors,
        safeModePromptShown: safeModePromptShown,
        bufferSize: buffer.length,
        maxBuffer: MAX_BUFFER,
        debugUiMounted: !!debugFabEl
      };
    }

    function getLogs() {
      return buffer.slice();
    }

    return {
      MAX_BUFFER: MAX_BUFFER,
      CONSECUTIVE_LIMIT: CONSECUTIVE_LIMIT,
      SAFE_MODE_KEY: SAFE_MODE_KEY,
      init: init,
      destroy: destroy,
      recordError: recordError,
      markHealthy: markHealthy,
      enableSafeMode: enableSafeMode,
      disableSafeMode: disableSafeMode,
      isSafeMode: readSafeMode,
      runSafely: runSafely,
      sanitizeText: sanitizeText,
      getState: getState,
      getLogs: getLogs
    };
  }

  var singleton = createSafetyNet();
  singleton.createInstance = createSafetyNet;
  return singleton;
});
