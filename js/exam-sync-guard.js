/* ============================================================================
 * exam-sync-guard.js
 * jh-cap-exam 跨裝置資料一致性、本地容錯儲存、錯題持久化、防公式注入與診斷模組
 * - 零外部依賴，支援瀏覽器全域 window.ExamSyncGuard 與 Node.js CommonJS 驗證
 * - 核心防護：
 *   1. ResilientStorage：全面 try/catch，QuotaExceededError／無痕模式自動退避 memoryStore
 *   2. 題號正規化：normalizeQuestionId() 強制 String(id).trim() 且安全保留數字 0
 *   3. 數學分母與有限數防護：safePct / safeWrongRate / safeAvg / toFiniteNumber（嚴防 NaN / Infinity）
 *   4. 防試算表公式注入：escapeFormulaText() 攔截 = + - @ 與全形 ＝ ＋ － 轉純文字
 *   5. URL 安全拼接與白名單：appendQueryParams() 依 indexOf('?') === -1 拼接；驗證 GAS /exec 端點
 *   6. 本地錯題解析本與交卷前快照：確保離線／後台異常時錯題解析不空白、不遺失
 *   7. --dry-run 預檢與零個資／零金鑰診斷緩衝區
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ExamSyncGuard = factory();
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var WRONG_BANK_KEY = 'jh_g8_wrong_bank_v1';
  var LAST_SUBMISSION_KEY = 'jh_g8_last_submission_v1';
  var MAX_WRONG_BANK = 60;
  var MAX_DIAG_LOGS = 20;
  var FORMULA_PREFIX_RE = /^[\u0000-\u0020]*[=+\-@\uFF1D\uFF0B\uFF0D\t\r]/;
  var CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;
  var SAFE_CHART_SRC_RE = /^charts\/[a-z0-9_-]+\.html$/i;
  var GAS_EXEC_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec(?:\?.*)?$/;

  // ---------- 1. 文字與公式注入防護 ----------

  function stripControlChars(val) {
    if (val == null) return '';
    return String(val).replace(/\r\n?/g, '\n').replace(CONTROL_CHARS_RE, '');
  }

  function trimText(val) {
    return stripControlChars(val).trim();
  }

  function escapeHtmlSafe(val) {
    return stripControlChars(val).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function safeSlice(str, maxLen) {
    var s = stripControlChars(str);
    var limit = Math.max(0, Math.floor(Number(maxLen) || 0));
    if (!limit || s.length <= limit) return s;
    // 避免切斷 UTF-16 代理對（Emoji）造成亂碼
    var cut = s.slice(0, limit);
    var lastCode = cut.charCodeAt(cut.length - 1);
    if (lastCode >= 0xD800 && lastCode <= 0xDBFF) {
      cut = cut.slice(0, -1);
    }
    return cut;
  }

  function normalizeQuestionId(raw, fallback) {
    if (raw === 0) return '0';
    if (raw != null) {
      var s = trimText(raw);
      if (s !== '') return s;
    }
    if (fallback === 0) return '0';
    return fallback != null ? trimText(fallback) : '';
  }

  function hasFormulaPrefix(val) {
    if (val == null || typeof val === 'number' || typeof val === 'boolean') return false;
    var s = stripControlChars(val);
    if (!s) return false;
    return FORMULA_PREFIX_RE.test(s);
  }

  function escapeFormulaText(val) {
    if (val == null) return '';
    var s = stripControlChars(val);
    if (!s) return '';
    if (s.charAt(0) === "'") return s;
    if (FORMULA_PREFIX_RE.test(s)) {
      return "'" + s;
    }
    return s;
  }

  // ---------- 2. 數學分母與有限數防護（絕不輸出 NaN / Infinity） ----------

  function toFiniteNumber(val, fallback) {
    var fb = (typeof fallback === 'number' && isFinite(fallback)) ? fallback : 0;
    if (val === '' || val === null || val === undefined || typeof val === 'boolean') return fb;
    var n = Number(val);
    return (typeof n === 'number' && isFinite(n)) ? n : fb;
  }

  function clampNumber(val, minVal, maxVal, fallback) {
    var n = toFiniteNumber(val, fallback);
    if (typeof minVal === 'number' && n < minVal) n = minVal;
    if (typeof maxVal === 'number' && n > maxVal) n = maxVal;
    return n;
  }

  function safePct(part, attempts) {
    var p = toFiniteNumber(part, 0);
    var a = toFiniteNumber(attempts, 0);
    if (a <= 0) return 0;
    var pct = Math.round((p / a) * 100);
    return clampNumber(pct, 0, 100, 0);
  }

  function safeWrongRate(wrong, attempts) {
    var w = Math.max(0, toFiniteNumber(wrong, 0));
    var a = toFiniteNumber(attempts, 0);
    if (a <= 0) return 0;
    var rate = Math.round((w / a) * 100);
    return clampNumber(rate, 0, 100, 0);
  }

  function safeAvg(sum, count, decimals) {
    var s = toFiniteNumber(sum, 0);
    var n = toFiniteNumber(count, 0);
    if (n <= 0) return 0;
    var dec = Math.max(0, Math.min(4, Math.floor(toFiniteNumber(decimals, 0))));
    if (dec === 0) return Math.round(s / n);
    var factor = Math.pow(10, dec);
    return Math.round((s / n) * factor) / factor;
  }

  function sanitizeBucket(raw) {
    var r = (raw && typeof raw === 'object') ? raw : {};
    return {
      attempts: Math.max(0, Math.floor(toFiniteNumber(r.attempts, 0))),
      total: Math.max(0, Math.floor(toFiniteNumber(r.total, 0))),
      correct: Math.max(0, Math.floor(toFiniteNumber(r.correct, 0))),
      scoreSum: Math.max(0, toFiniteNumber(r.scoreSum, 0))
    };
  }

  function sanitizeDailyRecord(raw, fallbackSubj) {
    var r = (raw && typeof raw === 'object') ? raw : {};
    var tiersDone = [];
    if (Array.isArray(r.tiersDone)) {
      r.tiersDone.forEach(function (t) {
        var k = trimText(t).toLowerCase();
        if ((k === 'base' || k === 'easy' || k === 'medium' || k === 'hard') && tiersDone.indexOf(k) < 0) {
          tiersDone.push(k);
        }
      });
    }
    var perfectTiers = [];
    if (Array.isArray(r.perfectTiers)) {
      r.perfectTiers.forEach(function (t) {
        var k = trimText(t).toLowerCase();
        if ((k === 'base' || k === 'easy' || k === 'medium' || k === 'hard') && perfectTiers.indexOf(k) < 0) {
          perfectTiers.push(k);
        }
      });
    }
    var usedSeen = {};
    var usedIds = [];
    if (Array.isArray(r.usedIds)) {
      var tail = r.usedIds.slice(-200);
      for (var i = 0; i < tail.length; i++) {
        var nid = normalizeQuestionId(tail[i], '');
        if (nid && !usedSeen[nid]) {
          usedSeen[nid] = true;
          usedIds.push(nid);
        }
      }
    }
    return {
      subject: trimText(r.subject) || trimText(fallbackSubj) || '',
      tiersDone: tiersDone,
      perfectTiers: perfectTiers,
      totalQuestions: Math.max(0, Math.floor(toFiniteNumber(r.totalQuestions, 0))),
      totalCorrect: Math.max(0, Math.floor(toFiniteNumber(r.totalCorrect, 0))),
      scoreSum: Math.max(0, toFiniteNumber(r.scoreSum, 0)),
      attempts: Math.max(0, Math.floor(toFiniteNumber(r.attempts, 0))),
      usedIds: usedIds
    };
  }

  function sanitizeStatsObject(raw, coreSubjects) {
    var subjectsList = Array.isArray(coreSubjects) && coreSubjects.length
      ? coreSubjects
      : ['國文', '英文', '數學', '自然', '社會'];
    var r = (raw && typeof raw === 'object') ? raw : {};
    var subjects = {};
    subjectsList.forEach(function (s) {
      subjects[s] = sanitizeBucket(r.subjects && r.subjects[s]);
    });
    var tiers = {
      base: sanitizeBucket(r.tiers && r.tiers.base),
      easy: sanitizeBucket(r.tiers && r.tiers.easy),
      medium: sanitizeBucket(r.tiers && r.tiers.medium),
      hard: sanitizeBucket(r.tiers && r.tiers.hard)
    };
    var daily = {};
    if (r.daily && typeof r.daily === 'object') {
      var dKeys = Object.keys(r.daily).sort().slice(-45);
      dKeys.forEach(function (dk) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(dk)) {
          daily[dk] = sanitizeDailyRecord(r.daily[dk], '');
        }
      });
    }
    var wrongTopics = {};
    if (r.wrongTopics && typeof r.wrongTopics === 'object') {
      var wtKeys = Object.keys(r.wrongTopics).slice(0, 120);
      wtKeys.forEach(function (wk) {
        var cleanKey = trimText(wk);
        var cnt = Math.max(0, Math.floor(toFiniteNumber(r.wrongTopics[wk], 0)));
        if (cleanKey && cnt > 0) wrongTopics[cleanKey] = cnt;
      });
    }
    return {
      subjects: subjects,
      tiers: tiers,
      daily: daily,
      wrongTopics: wrongTopics
    };
  }

  // ---------- 3. URL 拼接與端點驗證 ----------

  function appendQueryParams(baseUrl, params) {
    var rawUrl = trimText(baseUrl);
    if (!rawUrl || !params || typeof params !== 'object') return rawUrl;
    var hashIdx = rawUrl.indexOf('#');
    var hashPart = '';
    var mainPart = rawUrl;
    if (hashIdx >= 0) {
      hashPart = rawUrl.slice(hashIdx);
      mainPart = rawUrl.slice(0, hashIdx);
    }
    var pairs = [];
    var keys = Object.keys(params);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!Object.prototype.hasOwnProperty.call(params, k)) continue;
      var v = params[k];
      if (v === undefined || v === null) continue;
      var strVal = String(v).trim();
      if (strVal === '') continue;
      pairs.push(encodeURIComponent(k) + '=' + encodeURIComponent(strVal));
    }
    if (!pairs.length) return rawUrl;
    var sep;
    if (mainPart.indexOf('?') === -1) {
      sep = '?';
    } else if (mainPart.charAt(mainPart.length - 1) === '?' || mainPart.charAt(mainPart.length - 1) === '&') {
      sep = '';
    } else {
      sep = '&';
    }
    return mainPart + sep + pairs.join('&') + hashPart;
  }

  function validateGasExecUrl(url) {
    var u = trimText(url);
    if (!u) return { ok: false, reason: 'EMPTY_URL', url: '' };
    if (u.indexOf('YOUR_SCRIPT_ID') >= 0 || u.indexOf('請填入') >= 0) {
      return { ok: false, reason: 'PLACEHOLDER_URL', url: '' };
    }
    if (/\/dev(?:\?|$)/i.test(u)) {
      return { ok: false, reason: 'DEV_ENDPOINT_FORBIDDEN', url: '' };
    }
    if (!GAS_EXEC_URL_RE.test(u)) {
      return { ok: false, reason: 'INVALID_GAS_EXEC_URL', url: '' };
    }
    return { ok: true, reason: 'OK', url: u };
  }

  function isSafeChartSrc(src) {
    return SAFE_CHART_SRC_RE.test(trimText(src));
  }

  // ---------- 4. 診斷日誌（零個資、零金鑰） ----------

  var diagLogs = [];

  function sanitizeDiagError(errText) {
    var s = safeSlice(trimText(errText), 120);
    // 遮蔽任何疑似 token / key / email 字樣，防個資與金鑰洩漏
    s = s.replace(/(token|key|secret|auth)\s*[:=]\s*[^\s,&;]+/gi, '$1=[REDACTED]');
    s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL_REDACTED]');
    return s;
  }

  function logSyncEvent(event) {
    var ev = (event && typeof event === 'object') ? event : {};
    var entry = {
      ts: new Date().toISOString(),
      kind: trimText(ev.kind || 'INFO'),
      submissionId: safeSlice(trimText(ev.submissionId || ''), 48),
      httpStatus: ev.httpStatus != null ? toFiniteNumber(ev.httpStatus, 0) : null,
      ok: typeof ev.ok === 'boolean' ? ev.ok : null,
      queued: !!ev.queued,
      errorReason: sanitizeDiagError(ev.errorReason || ''),
      pendingCount: Math.max(0, Math.floor(toFiniteNumber(ev.pendingCount, 0))),
      storageMode: trimText(ev.storageMode || ResilientStorage.getStatus().mode),
      wrongCount: ev.wrongCount != null ? Math.max(0, Math.floor(toFiniteNumber(ev.wrongCount, 0))) : null
    };
    diagLogs.push(entry);
    if (diagLogs.length > MAX_DIAG_LOGS) {
      diagLogs = diagLogs.slice(-MAX_DIAG_LOGS);
    }
    try {
      if (typeof console !== 'undefined') {
        var msg = '[ExamSync] ' + entry.kind +
          (entry.submissionId ? (' sub=' + entry.submissionId) : '') +
          (entry.httpStatus !== null ? (' status=' + entry.httpStatus) : '') +
          (entry.ok !== null ? (' ok=' + entry.ok) : '') +
          ' pending=' + entry.pendingCount +
          ' store=' + entry.storageMode +
          (entry.wrongCount !== null ? (' wrong=' + entry.wrongCount) : '') +
          (entry.errorReason ? (' note=' + entry.errorReason) : '');
        if (entry.ok === false && typeof console.warn === 'function') {
          console.warn(msg);
        } else if (typeof console.info === 'function') {
          console.info(msg);
        }
      }
    } catch (e) {}
    return entry;
  }

  function getDiagLogs() {
    return diagLogs.slice();
  }

  function clearDiagLogs() {
    diagLogs = [];
  }

  // ---------- 5. ResilientStorage（QuotaExceededError / 無痕模式自動退避 memoryStore） ----------

  var ResilientStorage = (function () {
    var memoryStore = {};
    var dirtyMemoryKeys = {};
    var customAdapter = null;
    var mode = 'localStorage';
    var lastError = '';
    var fallbackCount = 0;

    function getNativeStorage() {
      if (customAdapter) return customAdapter;
      try {
        if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
      } catch (e) {
        mode = 'memoryStore';
        lastError = (e && e.name) ? String(e.name) : 'StorageUnavailable';
      }
      return null;
    }

    function markFallback(err) {
      mode = 'memoryStore';
      fallbackCount += 1;
      lastError = (err && err.name) ? String(err.name) : (err && err.message ? String(err.message) : 'StorageError');
    }

    function getItem(key) {
      var k = String(key || '');
      if (!k) return null;
      if (dirtyMemoryKeys[k]) {
        return Object.prototype.hasOwnProperty.call(memoryStore, k) ? memoryStore[k] : null;
      }
      var st = getNativeStorage();
      if (st) {
        try {
          var v = st.getItem(k);
          if (v !== null && v !== undefined) {
            memoryStore[k] = String(v);
            return String(v);
          }
          if (Object.prototype.hasOwnProperty.call(memoryStore, k)) {
            return memoryStore[k];
          }
          return null;
        } catch (e) {
          markFallback(e);
        }
      }
      return Object.prototype.hasOwnProperty.call(memoryStore, k) ? memoryStore[k] : null;
    }

    function setItem(key, value) {
      var k = String(key || '');
      if (!k) return { ok: false, backend: 'none', error: 'EMPTY_KEY' };
      var strVal = String(value == null ? '' : value);
      memoryStore[k] = strVal;
      var st = getNativeStorage();
      if (st) {
        try {
          st.setItem(k, strVal);
          dirtyMemoryKeys[k] = false;
          if (!customAdapter && mode === 'memoryStore') {
            mode = 'localStorage';
          }
          return { ok: true, backend: 'localStorage', error: '' };
        } catch (e) {
          dirtyMemoryKeys[k] = true;
          markFallback(e);
          logSyncEvent({
            kind: 'STORAGE_FALLBACK',
            ok: true,
            errorReason: lastError,
            storageMode: 'memoryStore'
          });
          return { ok: true, backend: 'memoryStore', error: lastError };
        }
      }
      dirtyMemoryKeys[k] = true;
      mode = 'memoryStore';
      return { ok: true, backend: 'memoryStore', error: lastError || 'NO_LOCAL_STORAGE' };
    }

    function removeItem(key) {
      var k = String(key || '');
      if (!k) return;
      delete memoryStore[k];
      delete dirtyMemoryKeys[k];
      var st = getNativeStorage();
      if (st) {
        try { st.removeItem(k); } catch (e) { markFallback(e); }
      }
    }

    function getJson(key, fallback) {
      var raw = getItem(key);
      if (raw == null || raw === '') return fallback;
      try {
        var parsed = JSON.parse(raw);
        return (parsed === null || parsed === undefined) ? fallback : parsed;
      } catch (e) {
        return fallback;
      }
    }

    function setJson(key, obj) {
      try {
        return setItem(key, JSON.stringify(obj));
      } catch (e) {
        markFallback(e);
        return { ok: false, backend: 'memoryStore', error: lastError };
      }
    }

    function setStorageAdapter(adapter) {
      customAdapter = adapter || null;
      if (!customAdapter) {
        mode = 'localStorage';
        lastError = '';
      }
    }

    function clearMemoryStore() {
      memoryStore = {};
      dirtyMemoryKeys = {};
      fallbackCount = 0;
      lastError = '';
      mode = customAdapter ? mode : 'localStorage';
    }

    function getStatus() {
      return {
        mode: mode,
        lastError: lastError,
        fallbackCount: fallbackCount,
        memoryKeyCount: Object.keys(memoryStore).length
      };
    }

    return {
      getItem: getItem,
      setItem: setItem,
      removeItem: removeItem,
      getJson: getJson,
      setJson: setJson,
      setStorageAdapter: setStorageAdapter,
      clearMemoryStore: clearMemoryStore,
      getStatus: getStatus
    };
  })();

  // ---------- 6. 本地錯題解析本與交卷前快照（離線亦不遺失） ----------

  function normalizeWrongEntry(r, fallbackSubject, submissionId, dateStr) {
    if (!r || typeof r !== 'object') return null;
    var qid = normalizeQuestionId(r.id != null ? r.id : r.qid, '');
    var qText = trimText(r.question);
    if (!qid && !qText) return null;
    var opts = {};
    if (r.options && typeof r.options === 'object' && !Array.isArray(r.options)) {
      ['A', 'B', 'C', 'D'].forEach(function (k) { opts[k] = trimText(r.options[k]); });
    }
    return {
      uid: trimText(submissionId || 'local') + ':' + (qid || safeSlice(qText, 24)),
      submissionId: trimText(submissionId || ''),
      date: trimText(dateStr || ''),
      id: qid || ('Q-LOCAL'),
      subject: trimText(r.subject || fallbackSubject || '國二綜合'),
      topic: trimText(r.topic || r.chapter || '核心觀念'),
      scenario: trimText(r.scenario || ''),
      question: qText,
      options: opts,
      studentAnswer: trimText(r.studentAnswer || '未作答'),
      correctAnswer: trimText(r.correctAnswer || r.answer || ''),
      isCorrect: false,
      explanation: trimText(r.explanation || ''),
      formula: trimText(r.formula || ''),
      feynman: trimText(r.feynman || ''),
      tip: trimText(r.tip || ''),
      mnemonic: trimText(r.mnemonic || ''),
      audioText: trimText(r.audioText || r.transcript || ''),
      transcript: trimText(r.transcript || r.audioText || ''),
      usedTranscriptFallback: !!r.usedTranscriptFallback,
      feynmanUrl: trimText(r.feynmanUrl || '')
    };
  }

  function loadWrongBank(filter) {
    var list = ResilientStorage.getJson(WRONG_BANK_KEY, []);
    if (!Array.isArray(list)) return [];
    var f = (filter && typeof filter === 'object') ? filter : null;
    if (!f) return list.slice();
    return list.filter(function (it) {
      if (!it || typeof it !== 'object') return false;
      if (f.subject && trimText(it.subject) !== trimText(f.subject)) return false;
      if (f.date && trimText(it.date) !== trimText(f.date)) return false;
      if (f.submissionId && trimText(it.submissionId) !== trimText(f.submissionId)) return false;
      return true;
    });
  }

  function saveWrongBankFromReview(submissionId, dateStr, reviewList, fallbackSubject) {
    var existing = loadWrongBank();
    var seen = {};
    existing.forEach(function (it) {
      if (it && it.uid) seen[it.uid] = true;
    });
    var added = 0;
    var items = Array.isArray(reviewList) ? reviewList : [];
    for (var i = 0; i < items.length; i++) {
      var r = items[i];
      if (!r || r.isCorrect !== false) continue;
      var entry = normalizeWrongEntry(r, fallbackSubject, submissionId, dateStr);
      if (!entry) continue;
      if (!seen[entry.uid]) {
        seen[entry.uid] = true;
        existing.unshift(entry);
        added += 1;
      }
    }
    var trimmed = existing.slice(0, MAX_WRONG_BANK);
    var writeRes = ResilientStorage.setJson(WRONG_BANK_KEY, trimmed);
    return {
      ok: writeRes.ok,
      backend: writeRes.backend,
      added: added,
      totalStored: trimmed.length
    };
  }

  function saveLastSubmissionSnapshot(submissionId, graded, notifyPayload) {
    var snap = {
      submissionId: trimText(submissionId || (graded && graded.submissionId) || ''),
      savedAt: new Date().toISOString(),
      score: toFiniteNumber(graded && graded.score, 0),
      total: toFiniteNumber(graded && graded.total, 100),
      correctCount: Math.max(0, Math.floor(toFiniteNumber(graded && graded.correctCount, 0))),
      totalCount: Math.max(0, Math.floor(toFiniteNumber(graded && graded.totalCount, 0))),
      accuracyRate: safePct(graded && graded.correctCount, graded && graded.totalCount),
      wrongRate: safeWrongRate(
        (graded && graded.totalCount ? graded.totalCount - graded.correctCount : 0),
        graded && graded.totalCount
      ),
      tier: trimText((graded && graded.tier) || (notifyPayload && notifyPayload.tier) || 'base'),
      subject: trimText((notifyPayload && notifyPayload.subject) || ''),
      wrongQuestions: Array.isArray(graded && graded.wrongQuestions) ? graded.wrongQuestions.slice(0, 20) : [],
      review: Array.isArray(graded && graded.review) ? graded.review.slice(0, 20) : []
    };
    return ResilientStorage.setJson(LAST_SUBMISSION_KEY, snap);
  }

  function loadLastSubmissionSnapshot() {
    return ResilientStorage.getJson(LAST_SUBMISSION_KEY, null);
  }

  // ---------- 7. --dry-run 交卷預檢（不異動正式列與儲存） ----------

  function sanitizeWrongItemForBackend(item, fallbackSubject) {
    var it = (item && typeof item === 'object') ? item : {};
    var escapedFields = [];
    function guard(fieldName, val, maxLen) {
      var rawStr = maxLen ? safeSlice(val, maxLen) : stripControlChars(val);
      if (hasFormulaPrefix(rawStr)) escapedFields.push(fieldName);
      return escapeFormulaText(rawStr);
    }
    var clean = {
      id: guard('wrong.id', normalizeQuestionId(it.id != null ? it.id : it.qid, ''), 64),
      subject: guard('wrong.subject', it.subject || fallbackSubject || '綜合', 32),
      topic: guard('wrong.topic', it.topic || it.chapter || '核心觀念', 64),
      question: guard('wrong.question', it.question || '', 140),
      studentAnswer: guard('wrong.studentAnswer', it.studentAnswer || '未作答', 40),
      correctAnswer: guard('wrong.correctAnswer', it.correctAnswer || it.answer || '', 40),
      usedTranscriptFallback: !!it.usedTranscriptFallback
    };
    return { item: clean, escapedFields: escapedFields };
  }

  function dryRunSubmission(payload, existingIds) {
    var p = (payload && typeof payload === 'object') ? payload : {};
    var subId = normalizeQuestionId(p.submissionId != null ? p.submissionId : p.request_id, '');
    var existingMap = {};
    if (Array.isArray(existingIds)) {
      for (var i = 0; i < existingIds.length; i++) {
        var eid = normalizeQuestionId(existingIds[i], '');
        if (eid) existingMap[eid] = true;
      }
    }
    var isDuplicate = !!(subId && existingMap[subId]);
    var totalCount = Math.max(0, Math.floor(toFiniteNumber(p.totalCount != null ? p.totalCount : p.questionCount, 0)));
    var correctCount = clampNumber(Math.floor(toFiniteNumber(p.correctCount, 0)), 0, totalCount, 0);
    var wrongCount = Math.max(0, totalCount - correctCount);
    var accuracyRate = safePct(correctCount, totalCount);
    var wrongRate = safeWrongRate(wrongCount, totalCount);
    var score = clampNumber(
      p.score != null ? toFiniteNumber(p.score, accuracyRate) : accuracyRate,
      0, 100, accuracyRate
    );

    var escapedFields = [];
    function guardTop(fieldName, val, maxLen) {
      var s = maxLen ? safeSlice(val, maxLen) : stripControlChars(val);
      if (hasFormulaPrefix(s)) escapedFields.push(fieldName);
      return escapeFormulaText(s);
    }

    var safeStudentName = guardTop('studentName', p.studentName || p.student_name || '考生', 40);
    var safeSubject = guardTop('subject', p.subject || p.weekdaySubject || '', 32);
    var safeWeekdaySubject = guardTop('weekdaySubject', p.weekdaySubject || p.subject || '', 32);

    var rawWrongs = Array.isArray(p.wrongQuestions) ? p.wrongQuestions : [];
    var safeWrongs = [];
    for (var w = 0; w < rawWrongs.length; w++) {
      var resW = sanitizeWrongItemForBackend(rawWrongs[w], safeSubject);
      safeWrongs.push(resW.item);
      for (var e = 0; e < resW.escapedFields.length; e++) {
        escapedFields.push(resW.escapedFields[e] + '[' + w + ']');
      }
    }

    var serialized = JSON.stringify({
      submissionId: subId,
      score: score,
      accuracyRate: accuracyRate,
      wrongRate: wrongRate,
      studentName: safeStudentName,
      subject: safeSubject,
      weekdaySubject: safeWeekdaySubject,
      wrongQuestions: safeWrongs
    });

    return {
      ok: true,
      dryRun: true,
      submissionId: subId,
      duplicate: isDuplicate,
      wouldWriteRow: !isDuplicate && !!subId,
      rowsDelta: 0,
      totalCount: totalCount,
      correctCount: correctCount,
      wrongCount: wrongCount,
      score: score,
      accuracyRate: accuracyRate,
      wrongRate: wrongRate,
      escapedFields: escapedFields,
      sanitizedPayload: {
        submissionId: escapeFormulaText(subId),
        studentName: safeStudentName,
        subject: safeSubject,
        weekdaySubject: safeWeekdaySubject,
        wrongQuestions: safeWrongs
      },
      jsonSafe: serialized.indexOf('NaN') < 0 && serialized.indexOf('Infinity') < 0
    };
  }

  return {
    WRONG_BANK_KEY: WRONG_BANK_KEY,
    LAST_SUBMISSION_KEY: LAST_SUBMISSION_KEY,
    stripControlChars: stripControlChars,
    trimText: trimText,
    escapeHtmlSafe: escapeHtmlSafe,
    safeSlice: safeSlice,
    normalizeQuestionId: normalizeQuestionId,
    hasFormulaPrefix: hasFormulaPrefix,
    escapeFormulaText: escapeFormulaText,
    toFiniteNumber: toFiniteNumber,
    clampNumber: clampNumber,
    safePct: safePct,
    safeWrongRate: safeWrongRate,
    safeAvg: safeAvg,
    sanitizeBucket: sanitizeBucket,
    sanitizeDailyRecord: sanitizeDailyRecord,
    sanitizeStatsObject: sanitizeStatsObject,
    appendQueryParams: appendQueryParams,
    validateGasExecUrl: validateGasExecUrl,
    isSafeChartSrc: isSafeChartSrc,
    logSyncEvent: logSyncEvent,
    getDiagLogs: getDiagLogs,
    clearDiagLogs: clearDiagLogs,
    ResilientStorage: ResilientStorage,
    loadWrongBank: loadWrongBank,
    saveWrongBankFromReview: saveWrongBankFromReview,
    saveLastSubmissionSnapshot: saveLastSubmissionSnapshot,
    loadLastSubmissionSnapshot: loadLastSubmissionSnapshot,
    sanitizeWrongItemForBackend: sanitizeWrongItemForBackend,
    dryRunSubmission: dryRunSubmission
  };
});
