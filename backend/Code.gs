/**
 * jh-cap-exam 國二段考闖關後台引擎（即時通知＋四大統計總表＋HTML 看板＋21:00 監控）
 * ============================================================================
 * 1. 嚴禁明文寫入真實金鑰或隱私信箱；請於 GAS「專案設定 -> 指令碼屬性」設定：
 *    - ADMIN_EMAIL（管理者接收通知信箱，未設則預設寄給部署者自己）
 *    - SPREADSHEET_ID（選填，預設使用綁定試算表）
 *    - API_TOKEN（選填，與前台 DEFAULT_CONFIG.token 一致）
 * 2. 工作表：
 *    - 「成績與錯題明細」：每次交卷依 submissionId 冪等寫入
 *    - 「後台成績統計總表」：自動重算區塊 A 每日戰報 / B 各科能力 / C 三層次 / D 高頻錯題 Top 10
 *    - 「未交卷異常紀錄」：每日 21:00 未完成「基本 5 題 (tier='base')」異常與寄信紀錄
 * 3. 瀏覽器開啟部署後的 /exec 網址即可直覽「後台成績統計看板」（加 ?format=json 回傳 JSON）。
 */

var TIMEZONE = 'Asia/Taipei';
var SHEET_DETAILS = '成績與錯題明細';
var SHEET_SUMMARY = '後台成績統計總表';
var SHEET_OVERDUE = '未交卷異常紀錄';
var CORE_SUBJECTS = ['國文', '英文', '數學', '自然', '社會'];
var MAX_QUESTIONS_PER_TIER = 5;
var MAX_SCAN_ROWS = 5000;
var EXEC_BUDGET_MS = 240000;
var FORMULA_PREFIX_RE = /^[\u0000-\u0020]*[=+\-@\uFF1D\uFF0B\uFF0D\t\r]/;
var CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

var TIER_LABELS = {
  base: '基本 5 題',
  easy: '簡單層次',
  medium: '中等層次',
  hard: '困難層次'
};

var WEEKDAY_ROTATION = {
  0: '跨科錯題總檢',
  1: '國文',
  2: '英文',
  3: '數學',
  4: '自然',
  5: '社會',
  6: '本週最弱科加強'
};

var DETAILS_HEADERS = [
  'submissionId',
  '日期',
  '交卷時間(台北)',
  '考生姓名',
  '考生ID',
  '年級',
  '當日輪替科目',
  '測驗科目',
  '層次代碼',
  '挑戰層次',
  '作答題數',
  '答對題數',
  '總分',
  '答對率(%)',
  '錯題數',
  '錯題摘要',
  '錯題JSON',
  '寄信狀態'
];

var OVERDUE_HEADERS = [
  '日期',
  '觸發時間(台北)',
  '觸發來源',
  '考生姓名',
  '狀態說明',
  '寄信狀態'
];

// ---------- 基礎工具（全面防除以零、防公式注入與執行預算保護） ----------

function toFiniteNum_(val, fallback) {
  var fb = (typeof fallback === 'number' && isFinite(fallback)) ? fallback : 0;
  if (val === '' || val === null || val === undefined || typeof val === 'boolean') return fb;
  var n = Number(val);
  return (typeof n === 'number' && isFinite(n)) ? n : fb;
}

function clampNum_(val, minVal, maxVal, fallback) {
  var n = toFiniteNum_(val, fallback);
  if (typeof minVal === 'number' && n < minVal) n = minVal;
  if (typeof maxVal === 'number' && n > maxVal) n = maxVal;
  return n;
}

function safePct_(correct, total) {
  var c = toFiniteNum_(correct, 0);
  var t = toFiniteNum_(total, 0);
  if (t <= 0) return 0;
  return clampNum_(Math.round((c / t) * 100), 0, 100, 0);
}

function safeWrongRate_(wrong, total) {
  var w = Math.max(0, toFiniteNum_(wrong, 0));
  var t = toFiniteNum_(total, 0);
  if (t <= 0) return 0;
  return clampNum_(Math.round((w / t) * 100), 0, 100, 0);
}

function safeAvg_(sum, count) {
  var s = toFiniteNum_(sum, 0);
  var n = toFiniteNum_(count, 0);
  if (n <= 0) return 0;
  var avg = Math.round((s / n) * 10) / 10;
  return isFinite(avg) ? avg : 0;
}

function stripCtrl_(str) {
  if (str == null) return '';
  return String(str).replace(/\r\n?/g, '\n').replace(CONTROL_CHARS_RE, '');
}

function normalizeId_(raw, fallback) {
  if (raw === 0) return '0';
  if (raw != null) {
    var s = stripCtrl_(raw).trim();
    if (s !== '') return s;
  }
  if (fallback === 0) return '0';
  return fallback != null ? stripCtrl_(fallback).trim() : '';
}

function hasFormulaPrefix_(val) {
  if (val == null || typeof val === 'number' || typeof val === 'boolean') return false;
  var s = stripCtrl_(val);
  return s !== '' && FORMULA_PREFIX_RE.test(s);
}

function sanitizeFormulaText_(val) {
  if (val == null) return '';
  var s = stripCtrl_(val);
  if (!s) return '';
  if (s.charAt(0) === "'") return s;
  return FORMULA_PREFIX_RE.test(s) ? ("'" + s) : s;
}

function escHtml_(str) {
  return stripCtrl_(str).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function getProp_(key, fallback) {
  var val = PropertiesService.getScriptProperties().getProperty(key);
  return (val && String(val).trim() !== '') ? String(val).trim() : (fallback || '');
}

function getAdminEmail_() {
  var configured = getProp_('ADMIN_EMAIL', '');
  if (configured) return configured;
  try {
    return Session.getEffectiveUser().getEmail() || '';
  } catch (e) {
    return '';
  }
}

function getSpreadsheet_() {
  var sheetId = getProp_('SPREADSHEET_ID', '');
  if (sheetId) return SpreadsheetApp.openById(sheetId);
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('找不到綁定試算表，請於指令碼屬性設定 SPREADSHEET_ID 或由試算表開啟 Apps Script。');
  }
  return active;
}

function getOrCreateSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (headers && headers.length) {
    if (sheet.getLastRow() === 0) {
      var headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setNumberFormat('@');
      headerRange.setValues([headers]);
      sheet.setFrozenRows(1);
    } else {
      // 標題列自動對齊：補齊缺漏欄位，避免欄位偏移導致查詢或去重失敗
      var existingRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
      var needUpdate = false;
      var aligned = [];
      for (var c = 0; c < headers.length; c++) {
        var cur = String(existingRow[c] || '').trim();
        if (!cur) {
          aligned.push(headers[c]);
          needUpdate = true;
        } else {
          aligned.push(cur);
        }
      }
      if (needUpdate) {
        var fixRange = sheet.getRange(1, 1, 1, headers.length);
        fixRange.setNumberFormat('@');
        fixRange.setValues([aligned]);
      }
    }
  }
  return sheet;
}

function readDetailWindow_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return { rows: [], startRow: 2, totalRows: 0, truncated: false };
  var totalDataRows = lastRow - 1;
  var count = Math.min(totalDataRows, MAX_SCAN_ROWS);
  var startRow = Math.max(2, lastRow - count + 1);
  var rows = sheet.getRange(startRow, 1, count, DETAILS_HEADERS.length).getValues();
  return {
    rows: rows,
    startRow: startRow,
    totalRows: totalDataRows,
    truncated: totalDataRows > MAX_SCAN_ROWS
  };
}

function formatTaipeiDate_(dateObj) {
  return Utilities.formatDate(dateObj || new Date(), TIMEZONE, 'yyyy-MM-dd');
}

function formatTaipeiDateTime_(dateObj) {
  return Utilities.formatDate(dateObj || new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

function normalizeSheetDate_(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return formatTaipeiDate_(val);
  }
  var s = stripCtrl_(val).trim();
  if (s.charAt(0) === "'") s = s.slice(1).trim();
  return s;
}

function normalizeSheetDateTime_(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return formatTaipeiDateTime_(val);
  }
  var s = stripCtrl_(val).trim();
  if (s.charAt(0) === "'") s = s.slice(1).trim();
  return s;
}

function normalizeStoredId_(val) {
  var s = normalizeId_(val, '');
  if (s.charAt(0) === "'") s = s.slice(1).trim();
  return s;
}

function getTaipeiWeekdaySubject_(dateObj) {
  var d = dateObj || new Date();
  var dayNum = Number(Utilities.formatDate(d, TIMEZONE, 'u')) % 7; // 1..7 -> 0=Sun..6=Sat
  return WEEKDAY_ROTATION[dayNum] || '國文';
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------- 彙整四大統計資料引擎 ----------

function computeAllStats_(ss) {
  var startedAt = Date.now();
  var detailSheet = getOrCreateSheet_(ss, SHEET_DETAILS, DETAILS_HEADERS);
  var win = readDetailWindow_(detailSheet);
  var rows = win.rows;
  var budgetReached = false;

  var dailyMap = {};
  var subjectMap = {};
  CORE_SUBJECTS.forEach(function (s) {
    subjectMap[s] = { subject: s, attempts: 0, total: 0, correct: 0, scoreSum: 0 };
  });
  var tierMap = {
    base: { key: 'base', label: TIER_LABELS.base, attempts: 0, total: 0, correct: 0, scoreSum: 0 },
    easy: { key: 'easy', label: TIER_LABELS.easy, attempts: 0, total: 0, correct: 0, scoreSum: 0 },
    medium: { key: 'medium', label: TIER_LABELS.medium, attempts: 0, total: 0, correct: 0, scoreSum: 0 },
    hard: { key: 'hard', label: TIER_LABELS.hard, attempts: 0, total: 0, correct: 0, scoreSum: 0 }
  };
  var wrongTopicMap = {};
  var recentWrongs = [];

  for (var i = 0; i < rows.length; i++) {
    if ((i & 63) === 0 && (Date.now() - startedAt) > EXEC_BUDGET_MS) {
      budgetReached = true;
      break;
    }
    var r = rows[i];
    var dateStr = normalizeSheetDate_(r[1]);
    if (!dateStr) continue;
    var submittedAt = normalizeSheetDateTime_(r[2]);
    var studentName = stripCtrl_(r[3] || '考生').trim();
    var weekdaySubj = stripCtrl_(r[6] || r[7] || '').trim();
    var subject = stripCtrl_(r[7] || weekdaySubj || '').trim();
    var tierKey = stripCtrl_(r[8] || 'base').trim().toLowerCase();
    if (!tierMap[tierKey]) tierKey = 'base';
    var qCount = Math.max(0, Math.floor(toFiniteNum_(r[10], 0)));
    var cCount = clampNum_(Math.floor(toFiniteNum_(r[11], 0)), 0, qCount, 0);
    var score = clampNum_(toFiniteNum_(r[12], 0), 0, 100, 0);
    var wrongJson = stripCtrl_(r[16]).trim();

    // 區塊 A：每日戰報
    if (!dailyMap[dateStr]) {
      dailyMap[dateStr] = {
        date: dateStr,
        subject: weekdaySubj || subject,
        baseDone: false,
        tiers: {},
        totalQuestions: 0,
        totalCorrect: 0,
        scoreSum: 0,
        attempts: 0
      };
    }
    var dm = dailyMap[dateStr];
    if (tierKey === 'base') dm.baseDone = true;
    dm.tiers[tierKey] = true;
    dm.totalQuestions += qCount;
    dm.totalCorrect += cCount;
    dm.scoreSum += score;
    dm.attempts += 1;

    // 區塊 B：各科目能力
    if (subjectMap[subject]) {
      var sm = subjectMap[subject];
      sm.attempts += 1;
      sm.total += qCount;
      sm.correct += cCount;
      sm.scoreSum += score;
    }

    // 區塊 C：三層次（基本 / 簡 / 中 / 難）
    var tm = tierMap[tierKey];
    tm.attempts += 1;
    tm.total += qCount;
    tm.correct += cCount;
    tm.scoreSum += score;

    // 區塊 D：錯題單元排行與最近錯題
    if (wrongJson) {
      try {
        var parsedWrongs = JSON.parse(wrongJson);
        if (Array.isArray(parsedWrongs)) {
          for (var w = 0; w < parsedWrongs.length; w++) {
            var item = parsedWrongs[w] || {};
            var wSubj = String(item.subject || subject || '綜合').trim();
            var wTopic = String(item.topic || '核心觀念').trim();
            var wtKey = wSubj + '||' + wTopic;
            if (!wrongTopicMap[wtKey]) {
              wrongTopicMap[wtKey] = { subject: wSubj, topic: wTopic, count: 0 };
            }
            wrongTopicMap[wtKey].count += 1;
            recentWrongs.push({
              date: dateStr,
              time: submittedAt,
              student: studentName,
              tier: TIER_LABELS[tierKey] || tierKey,
              subject: wSubj,
              topic: wTopic,
              question: String(item.question || '').slice(0, 90),
              studentAnswer: String(item.studentAnswer || '未作答'),
              correctAnswer: String(item.correctAnswer || '')
            });
          }
        }
      } catch (e) {}
    }
  }

  var dailyList = Object.keys(dailyMap).sort().reverse().map(function (dk) {
    var d = dailyMap[dk];
    var extraTiers = [];
    if (d.tiers.easy) extraTiers.push('簡');
    if (d.tiers.medium) extraTiers.push('中');
    if (d.tiers.hard) extraTiers.push('難');
    return {
      date: d.date,
      subject: d.subject,
      baseDone: d.baseDone,
      tierProgress: extraTiers.length ? extraTiers.join(' → ') : '尚未加練',
      totalQuestions: d.totalQuestions,
      totalCorrect: d.totalCorrect,
      avgScore: safeAvg_(d.scoreSum, d.attempts)
    };
  });

  var subjectList = CORE_SUBJECTS.map(function (s) {
    var sm = subjectMap[s];
    var wrongCnt = Math.max(0, sm.total - sm.correct);
    return {
      subject: s,
      attempts: sm.attempts,
      total: sm.total,
      correct: sm.correct,
      wrong: wrongCnt,
      avgScore: safeAvg_(sm.scoreSum, sm.attempts),
      accuracyRate: safePct_(sm.correct, sm.total),
      wrongRate: safeWrongRate_(wrongCnt, sm.total)
    };
  });

  var tierList = ['base', 'easy', 'medium', 'hard'].map(function (k) {
    var tm = tierMap[k];
    var wrongCnt = Math.max(0, tm.total - tm.correct);
    return {
      key: tm.key,
      label: tm.label,
      attempts: tm.attempts,
      total: tm.total,
      correct: tm.correct,
      wrong: wrongCnt,
      passRate: safePct_(tm.correct, tm.total),
      wrongRate: safeWrongRate_(wrongCnt, tm.total)
    };
  });

  var topWrongTopics = Object.keys(wrongTopicMap).map(function (k) {
    return wrongTopicMap[k];
  }).sort(function (a, b) {
    return b.count - a.count;
  }).slice(0, 10);

  return {
    sheetName: SHEET_DETAILS,
    scannedRows: rows.length,
    totalRows: win.totalRows,
    truncated: win.truncated || budgetReached,
    todayStr: formatTaipeiDate_(new Date()),
    nowStr: formatTaipeiDateTime_(new Date()),
    todaySubject: getTaipeiWeekdaySubject_(new Date()),
    todayRecord: dailyMap[formatTaipeiDate_(new Date())] || null,
    dailyList: dailyList,
    subjectList: subjectList,
    tierList: tierList,
    topWrongTopics: topWrongTopics,
    recentWrongs: recentWrongs.slice(-10).reverse()
  };
}

function queryStudentRecords_(ss, params) {
  var startedAt = Date.now();
  var sheet = getOrCreateSheet_(ss, SHEET_DETAILS, DETAILS_HEADERS);
  var win = readDetailWindow_(sheet);
  var rows = win.rows;
  var filterStudentId = normalizeId_(params && (params.studentId || params.student_id || params.student), '');
  var filterDate = stripCtrl_(params && params.date).trim();
  var filterSubject = stripCtrl_(params && params.subject).trim();
  var filterSubId = normalizeId_(params && params.submissionId, '');
  var limit = clampNum_(Math.floor(toFiniteNum_(params && params.limit, 50)), 1, 100, 50);

  var records = [];
  var wrongs = [];
  for (var i = rows.length - 1; i >= 0; i--) {
    if ((i & 63) === 0 && (Date.now() - startedAt) > EXEC_BUDGET_MS) break;
    var r = rows[i];
    var subId = normalizeStoredId_(r[0]);
    if (!subId) continue;
    var dateStr = normalizeSheetDate_(r[1]);
    var stuId = normalizeStoredId_(r[4]);
    var subj = stripCtrl_(r[7] || r[6] || '').trim();
    if (filterSubId && subId !== filterSubId) continue;
    if (filterStudentId && stuId !== filterStudentId) continue;
    if (filterDate && dateStr !== filterDate) continue;
    if (filterSubject && subj !== filterSubject) continue;

    var qCount = Math.max(0, Math.floor(toFiniteNum_(r[10], 0)));
    var cCount = clampNum_(Math.floor(toFiniteNum_(r[11], 0)), 0, qCount, 0);
    var score = clampNum_(toFiniteNum_(r[12], 0), 0, 100, 0);
    var parsedWrongs = [];
    var wrongJson = stripCtrl_(r[16]).trim();
    if (wrongJson) {
      try {
        var arr = JSON.parse(wrongJson);
        if (Array.isArray(arr)) {
          for (var w = 0; w < arr.length; w++) {
            var it = arr[w] || {};
            var normW = {
              submissionId: subId,
              date: dateStr,
              id: normalizeId_(it.id != null ? it.id : it.qid, 'W-' + (w + 1)),
              subject: stripCtrl_(it.subject || subj || '綜合').trim(),
              topic: stripCtrl_(it.topic || it.chapter || '核心觀念').trim(),
              question: stripCtrl_(it.question || '').trim(),
              studentAnswer: stripCtrl_(it.studentAnswer || '未作答').trim(),
              correctAnswer: stripCtrl_(it.correctAnswer || it.answer || '').trim()
            };
            parsedWrongs.push(normW);
            if (wrongs.length < limit) wrongs.push(normW);
          }
        }
      } catch (e) {}
    }
    if (records.length < limit) {
      records.push({
        submissionId: subId,
        date: dateStr,
        submittedAt: normalizeSheetDateTime_(r[2]),
        studentName: stripCtrl_(r[3] || '考生').trim(),
        studentId: stuId,
        grade: stripCtrl_(r[5] || '八').trim(),
        weekdaySubject: stripCtrl_(r[6]).trim(),
        subject: subj,
        tier: stripCtrl_(r[8] || 'base').trim().toLowerCase(),
        tierLabel: stripCtrl_(r[9]).trim(),
        totalCount: qCount,
        correctCount: cCount,
        score: score,
        accuracyRate: safePct_(cCount, qCount),
        wrongRate: safeWrongRate_(Math.max(0, qCount - cCount), qCount),
        wrongCount: parsedWrongs.length,
        wrongQuestions: parsedWrongs
      });
    }
    if (records.length >= limit && wrongs.length >= limit) break;
  }

  return {
    sheetName: SHEET_DETAILS,
    totalRows: win.totalRows,
    scannedRows: rows.length,
    records: records,
    wrongs: wrongs
  };
}

function rebuildAdminSummarySheet_(ss) {
  var stats = computeAllStats_(ss);
  var sheet = getOrCreateSheet_(ss, SHEET_SUMMARY, null);
  sheet.clearContents();

  var out = [];
  out.push(['國二段考闖關・後台成績統計總表', '更新時間(台北)：' + stats.nowStr, '', '', '', '']);
  out.push(['', '', '', '', '', '']);

  // 區塊 A：每日戰報統計
  out.push(['【區塊 A：每日戰報統計】', '', '', '', '', '']);
  out.push(['日期', '當日科目', '基本 5 題完成', '加練層次進度(簡/中/難)', '當日總作答題數', '當日平均分']);
  if (stats.dailyList.length === 0) {
    out.push(['尚無紀錄', '-', '否', '-', 0, 0]);
  } else {
    stats.dailyList.slice(0, 30).forEach(function (d) {
      out.push([d.date, d.subject, d.baseDone ? '已完成' : '未完成', d.tierProgress, d.totalQuestions, d.avgScore]);
    });
  }
  out.push(['', '', '', '', '', '']);

  // 區塊 B：各科目能力統計
  out.push(['【區塊 B：各科目能力統計】', '', '', '', '', '']);
  out.push(['科目', '累計測驗次數', '總題數', '答對題數', '平均分數', '答對率(%)']);
  stats.subjectList.forEach(function (s) {
    out.push([s.subject, s.attempts, s.total, s.correct, s.avgScore, s.accuracyRate + '%']);
  });
  out.push(['', '', '', '', '', '']);

  // 區塊 C：簡 > 中 > 難三層次統計
  out.push(['【區塊 C：基本 5 題 ＋ 簡／中／難三層次統計】', '', '', '', '', '']);
  out.push(['難度層次', '層次代碼', '測驗次數', '作答題數', '答對題數', '通過率(%)']);
  stats.tierList.forEach(function (t) {
    out.push([t.label, t.key, t.attempts, t.total, t.correct, t.passRate + '%']);
  });
  out.push(['', '', '', '', '', '']);

  // 區塊 D：高頻錯題單元排行 Top 10
  out.push(['【區塊 D：高頻錯題單元排行 Top 10】', '', '', '', '', '']);
  out.push(['排名', '科目', '單元名稱', '累計錯誤次數', '', '']);
  if (stats.topWrongTopics.length === 0) {
    out.push(['-', '尚無錯題紀錄', '-', 0, '', '']);
  } else {
    stats.topWrongTopics.forEach(function (wt, idx) {
      out.push([idx + 1, wt.subject, wt.topic, wt.count, '', '']);
    });
  }

  var safeOut = out.map(function (row) {
    return row.map(function (cell) {
      return typeof cell === 'string' ? sanitizeFormulaText_(cell) : cell;
    });
  });
  var sumRange = sheet.getRange(1, 1, safeOut.length, 6);
  sumRange.setNumberFormat('@');
  sumRange.setValues(safeOut);
  SpreadsheetApp.flush();
  return stats;
}

// ---------- Web App 進入點：doGet(e) 後台成績／錯題查詢 API ＋ HTML 統計看板 ----------

function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  var action = String(params.action || '').trim().toLowerCase();
  var fmt = String(params.format || '').trim().toLowerCase();
  var expectedToken = getProp_('API_TOKEN', '');

  if (action === 'questions' || action === 'home' || action === 'check') {
    return jsonOutput_({
      ok: false,
      unsupportedAction: action,
      service: 'jh-cap-exam-backend',
      message: '此端點僅提供成績同步與統計查詢，請使用前端題庫或離線快取'
    });
  }

  if (action === 'records' || action === 'wrongs' || action === 'stats' || action === 'dryrun' || fmt === 'json') {
    if (expectedToken && String(params.token || '').trim() !== expectedToken) {
      return jsonOutput_({ ok: false, error: '未授權的存取權杖 (token)' });
    }
    try {
      var ssApi = getSpreadsheet_();
      if (action === 'records') {
        var qRec = queryStudentRecords_(ssApi, params);
        return jsonOutput_({
          ok: true,
          action: 'records',
          sheetName: qRec.sheetName,
          totalRows: qRec.totalRows,
          records: qRec.records
        });
      }
      if (action === 'wrongs') {
        var qWr = queryStudentRecords_(ssApi, params);
        var stWr = computeAllStats_(ssApi);
        return jsonOutput_({
          ok: true,
          action: 'wrongs',
          sheetName: qWr.sheetName,
          totalRows: qWr.totalRows,
          wrongs: qWr.wrongs,
          topWrongTopics: stWr.topWrongTopics
        });
      }
      if (action === 'dryrun') {
        var dryRes = handleExamSubmitted_({
          dryRun: true,
          submissionId: params.submissionId || 'dry-get-check',
          totalCount: params.totalCount != null ? Number(params.totalCount) : 0,
          correctCount: params.correctCount != null ? Number(params.correctCount) : 0,
          studentName: params.studentName || '＝1＋1',
          wrongQuestions: [{ id: '101', subject: '數學', topic: '－50', question: '＝1＋1', studentAnswer: '－50', correctAnswer: 'A' }]
        });
        return jsonOutput_(dryRes);
      }
      var statsJson = computeAllStats_(ssApi);
      return jsonOutput_({
        ok: true,
        service: 'jh-cap-exam-backend',
        sheetName: SHEET_DETAILS,
        timezone: TIMEZONE,
        today: statsJson.todayStr,
        now: statsJson.nowStr,
        todaySubject: statsJson.todaySubject,
        todayBaseDone: !!(statsJson.todayRecord && statsJson.todayRecord.baseDone),
        subjectList: statsJson.subjectList,
        tierList: statsJson.tierList,
        topWrongTopics: statsJson.topWrongTopics,
        recentWrongs: statsJson.recentWrongs
      });
    } catch (apiErr) {
      return jsonOutput_({ ok: false, error: apiErr && apiErr.message ? apiErr.message : String(apiErr) });
    }
  }

  var ss = getSpreadsheet_();
  var stats = computeAllStats_(ss);

  var tr = stats.todayRecord;
  var todayDone = !!(tr && tr.baseDone);
  var todayTierTags = [];
  if (tr && tr.tiers) {
    if (tr.tiers.base) todayTierTags.push('✅ 基本 5 題');
    if (tr.tiers.easy) todayTierTags.push('✅ 簡單層');
    if (tr.tiers.medium) todayTierTags.push('✅ 中等層');
    if (tr.tiers.hard) todayTierTags.push('✅ 困難層');
  }

  var subjBars = stats.subjectList.map(function (s) {
    return '<div class="bar-row">' +
      '<div class="bar-meta"><span>' + escHtml_(s.subject) + '（' + s.total + ' 題・均分 ' + s.avgScore + '）</span><span>' + s.accuracyRate + '%</span></div>' +
      '<div class="bar-track"><div class="bar-fill" style="width:' + s.accuracyRate + '%"></div></div>' +
    '</div>';
  }).join('');

  var tierColors = { base: '#2563eb', easy: '#16a34a', medium: '#d97706', hard: '#7c3aed' };
  var tierBars = stats.tierList.map(function (t) {
    return '<div class="bar-row">' +
      '<div class="bar-meta"><span>' + escHtml_(t.label) + '（' + t.total + ' 題）</span><span>' + t.passRate + '%</span></div>' +
      '<div class="bar-track"><div class="bar-fill" style="width:' + t.passRate + '%;background:' + (tierColors[t.key] || '#2563eb') + '"></div></div>' +
    '</div>';
  }).join('');

  var topWrongHtml = stats.topWrongTopics.length
    ? stats.topWrongTopics.map(function (w, idx) {
        return '<div class="list-row"><span>#' + (idx + 1) + ' ' + escHtml_(w.subject + '・' + w.topic) + '</span><strong>錯 ' + w.count + ' 次</strong></div>';
      }).join('')
    : '<p class="muted">目前尚無錯題紀錄。</p>';

  var recentWrongHtml = stats.recentWrongs.length
    ? stats.recentWrongs.map(function (w) {
        return '<div class="wrong-item">' +
          '<div class="wrong-head">' + escHtml_(w.date + '・' + w.tier + '・' + w.subject + '／' + w.topic) + '</div>' +
          '<div>' + escHtml_(w.question) + '</div>' +
          '<div class="muted">錯選：<b style="color:#dc2626">' + escHtml_(w.studentAnswer) + '</b>｜正解：<b style="color:#15803d">' + escHtml_(w.correctAnswer) + '</b></div>' +
        '</div>';
      }).join('')
    : '<p class="muted">最近無答錯紀錄，表現很棒！</p>';

  var html = '<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>國二段考闖關・後台成績統計看板</title>' +
    '<style>' +
      '*{box-sizing:border-box}body{margin:0;padding:14px;background:#f1f5f9;color:#0f172a;font-family:system-ui,-apple-system,"Noto Sans TC",sans-serif;line-height:1.5}' +
      '.wrap{max-width:860px;margin:0 auto;display:grid;gap:12px}' +
      '.card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px 16px;box-shadow:0 2px 8px rgba(15,23,42,.05)}' +
      'h1{margin:0 0 4px;font-size:18px}h2{margin:0 0 10px;font-size:15px;color:#1e293b}' +
      '.status{display:inline-block;padding:4px 10px;border-radius:999px;font-size:12.5px;font-weight:800}' +
      '.ok{background:#dcfce7;color:#166534}.warn{background:#fee2e2;color:#b91c1c}' +
      '.muted{color:#64748b;font-size:12.5px;margin:4px 0}' +
      '.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}' +
      '.bar-row{margin-bottom:9px}.bar-meta{display:flex;justify-content:space-between;font-size:13px;font-weight:700;margin-bottom:3px}' +
      '.bar-track{height:10px;border-radius:999px;background:#e2e8f0;overflow:hidden}.bar-fill{height:100%;border-radius:999px;background:#2563eb}' +
      '.list-row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px}' +
      '.wrong-item{padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:13px}.wrong-head{font-weight:800;color:#1d4ed8;font-size:12px}' +
    '</style></head><body><div class="wrap">' +
    '<div class="card">' +
      '<h1>📊 國二段考闖關・後台成績統計看板</h1>' +
      '<div class="muted">更新時間（台北）：' + escHtml_(stats.nowStr) + '｜今日輪替主科：<strong>' + escHtml_(stats.todaySubject) + '</strong></div>' +
      '<div style="margin-top:8px"><span class="status ' + (todayDone ? 'ok' : 'warn') + '">' +
        (todayDone ? '✅ 今日基本 5 題已交卷' : '⏳ 今日基本 5 題尚未交卷（21:00 自動稽核）') +
      '</span></div>' +
      '<div class="muted" style="margin-top:6px">今日完成層次：' + escHtml_(todayTierTags.length ? todayTierTags.join(' ｜ ') : '尚未開始') +
      (tr ? ('｜累計 ' + tr.totalQuestions + ' 題・平均 ' + safeAvg_(tr.scoreSum, tr.attempts) + ' 分') : '') + '</div>' +
    '</div>' +
    '<div class="grid2">' +
      '<div class="card"><h2>📚 各科目平均分與答對率</h2>' + subjBars + '</div>' +
      '<div class="card"><h2>🔥 基本 5 題 ＋ 簡／中／難三層次通過率</h2>' + tierBars + '</div>' +
    '</div>' +
    '<div class="grid2">' +
      '<div class="card"><h2>🎯 高頻錯題單元排行 Top 10</h2>' + topWrongHtml + '</div>' +
      '<div class="card"><h2>📝 最近錯題明細（最新 10 筆）</h2>' + recentWrongHtml + '</div>' +
    '</div>' +
    '</div></body></html>';

  return HtmlService.createHtmlOutput(html)
    .setTitle('國二段考闖關・後台成績統計看板')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ---------- doPost(e)：接收交卷與 21:00 警報 ----------

function doPost(e) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOutput_({ ok: false, error: '系統忙碌中，請稍後重試' });
  }
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var data = JSON.parse(rawBody);
    var expectedToken = getProp_('API_TOKEN', '');
    if (expectedToken && String(data.token || '') !== expectedToken) {
      return jsonOutput_({ ok: false, error: '未授權的存取權杖 (token)' });
    }

    var act = String(data.action || '').trim().toLowerCase();
    var eventType = String(data.eventType || '').trim().toUpperCase();
    if (!eventType) {
      if (act === 'notify_submit') {
        eventType = 'EXAM_SUBMITTED';
      } else if (act === 'submit') {
        // 防舊版未帶分數與錯題的 action='submit' 提前佔用 submissionId 寫成 0 分
        var hasSummaryScore = (data.score != null) || (data.totalCount != null) || (data.questionCount != null);
        if (!hasSummaryScore) {
          return jsonOutput_({
            ok: false,
            error: 'INCOMPLETE_SUBMIT_PAYLOAD_USE_NOTIFY_SUBMIT',
            message: '請改用完整 EXAM_SUBMITTED / notify_submit 單次送出，避免覆寫 0 分'
          });
        }
        eventType = 'EXAM_SUBMITTED';
      } else if (act === 'overdue_alert') {
        eventType = 'OVERDUE_2100_ALERT';
      }
    }

    if (eventType === 'EXAM_SUBMITTED') {
      return jsonOutput_(handleExamSubmitted_(data));
    }
    if (eventType === 'OVERDUE_2100_ALERT') {
      var dateStr = String(data.date || formatTaipeiDate_(new Date())).trim();
      var studentName = String(data.studentName || '考生').trim();
      var msg = String(data.message || '前端 21:00 輔助偵測：今日尚未完成基本 5 題').trim();
      return jsonOutput_(handleOverdueAlert_(dateStr, 'FRONTEND_2100_ALERT', studentName, msg));
    }
    return jsonOutput_({ ok: false, error: '不支援的 eventType: ' + eventType });
  } catch (err) {
    return jsonOutput_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

// ---------- 核心事件 1：交卷立即寫明細、更新統計總表並寄信 ----------

function handleExamSubmitted_(data) {
  var isDryRun = !!(data && (data.dryRun === true || String(data.dryRun || '').toLowerCase() === 'true'));
  var ss = getSpreadsheet_();
  var sheet = getOrCreateSheet_(ss, SHEET_DETAILS, DETAILS_HEADERS);

  var todayStr = stripCtrl_(data.date || formatTaipeiDate_(new Date())).trim();
  var submissionId = normalizeId_(data.submissionId != null ? data.submissionId : data.request_id, 'sub-' + Date.now());

  // 依 submissionId 去重（A 欄，含掃描上限保護）
  var normalizedSubKey = normalizeStoredId_(submissionId);
  var lastRow = sheet.getLastRow();
  var isDuplicate = false;
  var duplicateRow = -1;
  if (lastRow >= 2) {
    var scanCount = Math.min(lastRow - 1, MAX_SCAN_ROWS);
    var scanStart = Math.max(2, lastRow - scanCount + 1);
    var existingIds = sheet.getRange(scanStart, 1, scanCount, 1).getValues();
    for (var i = 0; i < existingIds.length; i++) {
      if (normalizeStoredId_(existingIds[i][0]) === normalizedSubKey) {
        isDuplicate = true;
        duplicateRow = scanStart + i;
        break;
      }
    }
  }

  var escapedFields = [];
  function guardCell_(fieldName, rawVal) {
    var s = stripCtrl_(rawVal).trim();
    if (hasFormulaPrefix_(s)) escapedFields.push(fieldName);
    return sanitizeFormulaText_(s);
  }

  var submittedAt = guardCell_('submittedAt', data.submittedAt || formatTaipeiDateTime_(new Date()));
  var studentName = guardCell_('studentName', data.studentName || data.student_name || '考生');
  var studentId = guardCell_('studentId', data.studentId || data.student_id || '');
  var grade = guardCell_('grade', data.grade || '八');
  var weekdaySubject = guardCell_('weekdaySubject', data.weekdaySubject || data.subject || getTaipeiWeekdaySubject_(new Date()));
  var subject = guardCell_('subject', data.subject || weekdaySubject);
  var tier = stripCtrl_(data.tier || 'base').trim().toLowerCase();
  if (!TIER_LABELS[tier]) tier = 'base';
  var tierLabel = guardCell_('tierLabel', data.tierLabel || TIER_LABELS[tier]);

  var rawCount = toFiniteNum_(data.questionCount != null ? data.questionCount : (data.totalCount != null ? data.totalCount : 0), 0);
  var totalCount = clampNum_(Math.floor(rawCount), 0, MAX_QUESTIONS_PER_TIER, 0);
  var correctCount = clampNum_(Math.floor(toFiniteNum_(data.correctCount, 0)), 0, totalCount, 0);
  var wrongCount = Math.max(0, totalCount - correctCount);
  var accuracyRate = safePct_(correctCount, totalCount);
  var wrongRate = safeWrongRate_(wrongCount, totalCount);
  var score = clampNum_(data.score != null ? toFiniteNum_(data.score, accuracyRate) : accuracyRate, 0, 100, accuracyRate);

  var rawWrongList = Array.isArray(data.wrongQuestions) ? data.wrongQuestions.slice(0, 20) : [];
  var wrongList = [];
  var wrongSummaryLines = [];
  for (var w = 0; w < rawWrongList.length; w++) {
    var item = rawWrongList[w] || {};
    var cleanItem = {
      id: guardCell_('wrongQuestions[' + w + '].id', normalizeId_(item.id != null ? item.id : item.qid, 'W-' + (w + 1))),
      subject: guardCell_('wrongQuestions[' + w + '].subject', item.subject || subject),
      topic: guardCell_('wrongQuestions[' + w + '].topic', item.topic || item.chapter || '核心觀念'),
      question: guardCell_('wrongQuestions[' + w + '].question', stripCtrl_(item.question || '').slice(0, 140)),
      studentAnswer: guardCell_('wrongQuestions[' + w + '].studentAnswer', item.studentAnswer || '未作答'),
      correctAnswer: guardCell_('wrongQuestions[' + w + '].correctAnswer', item.correctAnswer || item.answer || '')
    };
    wrongList.push(cleanItem);
    wrongSummaryLines.push(
      (w + 1) + '. [' + cleanItem.subject + '／' + cleanItem.topic + '] ' +
      cleanItem.question.slice(0, 80) +
      '（錯選：' + cleanItem.studentAnswer + '｜正解：' + cleanItem.correctAnswer + '）'
    );
  }
  var wrongSummaryText = sanitizeFormulaText_(wrongSummaryLines.length ? wrongSummaryLines.join('\n') : '無錯題（全對！）');
  var wrongJsonText = sanitizeFormulaText_(JSON.stringify(wrongList).slice(0, 30000));

  if (isDryRun) {
    return {
      ok: true,
      dryRun: true,
      eventType: 'EXAM_SUBMITTED',
      sheetName: SHEET_DETAILS,
      duplicate: isDuplicate,
      wouldWriteRow: !isDuplicate,
      rowsDelta: 0,
      existingRow: duplicateRow,
      submissionId: submissionId,
      totalCount: totalCount,
      correctCount: correctCount,
      wrongCount: wrongList.length,
      score: score,
      accuracyRate: accuracyRate,
      wrongRate: wrongRate,
      escapedFields: escapedFields
    };
  }

  if (isDuplicate) {
    return {
      ok: true,
      eventType: 'EXAM_SUBMITTED',
      sheetName: SHEET_DETAILS,
      duplicate: true,
      submissionId: submissionId,
      row: duplicateRow,
      message: '此 submissionId 已紀錄，略過重複寫入與寄信'
    };
  }

  var adminEmail = getAdminEmail_();
  var mailStatus = adminEmail ? '寄信處理中' : '未設定管理者信箱';

  var rowValues = [[
    sanitizeFormulaText_(submissionId),
    sanitizeFormulaText_(todayStr),
    submittedAt,
    studentName,
    studentId,
    grade,
    weekdaySubject,
    subject,
    tier,
    tierLabel,
    totalCount,
    correctCount,
    score,
    accuracyRate,
    wrongList.length,
    wrongSummaryText,
    wrongJsonText,
    sanitizeFormulaText_(mailStatus)
  ]];

  var targetRow = Math.max(2, sheet.getLastRow() + 1);
  var range = sheet.getRange(targetRow, 1, 1, DETAILS_HEADERS.length);
  range.setNumberFormat('@');
  range.setValues(rowValues);
  SpreadsheetApp.flush();

  if (adminEmail) {
    try {
      var mailSubject = '【國二段考交卷】' + studentName + ' ' + todayStr + ' ' + weekdaySubject +
        '【' + tierLabel + '】' + score + ' 分（答對 ' + correctCount + '/' + totalCount + '）';
      var mailBody = [
        '管理者您好，考生已完成今日國二段考闖關並即時交卷：',
        '',
        '• 交卷編號：' + submissionId,
        '• 日期／時間：' + todayStr + '（' + submittedAt + '）',
        '• 考生資訊：' + studentName + '（' + grade + '年級）',
        '• 當日輪替科目：' + weekdaySubject,
        '• 挑戰層次：' + tierLabel + '（' + tier + '）',
        '• 測驗成績：' + score + ' 分（答對 ' + correctCount + ' / ' + totalCount + ' 題，答對率 ' + accuracyRate + '%，答錯率 ' + wrongRate + '%）',
        '• 錯題數量：' + wrongList.length + ' 題',
        '',
        '--- 錯題摘要 ---',
        wrongSummaryText,
        '',
        '（後台「' + SHEET_SUMMARY + '」與網頁統計看板已同步更新）'
      ].join('\n');
      MailApp.sendEmail(adminEmail, mailSubject, mailBody);
      mailStatus = '已寄信 (' + formatTaipeiDateTime_(new Date()) + ')';
    } catch (mailErr) {
      mailStatus = '寄信失敗: ' + (mailErr && mailErr.message ? mailErr.message : String(mailErr));
    }
    try {
      var mailCell = sheet.getRange(targetRow, DETAILS_HEADERS.length);
      mailCell.setNumberFormat('@');
      mailCell.setValue(sanitizeFormulaText_(mailStatus));
      SpreadsheetApp.flush();
    } catch (updateMailErr) {}
  }

  rebuildAdminSummarySheet_(ss);

  return {
    ok: true,
    eventType: 'EXAM_SUBMITTED',
    sheetName: SHEET_DETAILS,
    duplicate: false,
    submissionId: submissionId,
    tier: tier,
    row: targetRow,
    score: score,
    accuracyRate: accuracyRate,
    wrongRate: wrongRate,
    wrongCount: wrongList.length,
    mailStatus: mailStatus
  };
}

// ---------- 核心事件 2：21:00 未完成「基本 5 題」自動檢查與冪等寄信 ----------

function hasBaseSubmissionForDate_(sheet, dateStr) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  var scanCount = Math.min(lastRow - 1, MAX_SCAN_ROWS);
  var scanStart = Math.max(2, lastRow - scanCount + 1);
  // B 欄=日期, I 欄=層次代碼 (col 2..9)
  var vals = sheet.getRange(scanStart, 2, scanCount, 8).getDisplayValues();
  for (var i = vals.length - 1; i >= 0; i--) {
    var rowDate = stripCtrl_(vals[i][0]).trim();
    var rowTier = stripCtrl_(vals[i][7]).trim().toLowerCase();
    if (rowDate === dateStr && (rowTier === 'base' || rowTier === '')) {
      return true;
    }
  }
  return false;
}

function handleOverdueAlert_(dateStr, sourceLabel, studentName, detailMsg) {
  var ss = getSpreadsheet_();
  var detailSheet = getOrCreateSheet_(ss, SHEET_DETAILS, DETAILS_HEADERS);
  var overdueSheet = getOrCreateSheet_(ss, SHEET_OVERDUE, OVERDUE_HEADERS);

  // 檢查今日是否已完成至少「基本 5 題 (tier='base')」
  if (hasBaseSubmissionForDate_(detailSheet, dateStr)) {
    return {
      ok: true,
      eventType: 'OVERDUE_2100_ALERT',
      skipped: true,
      reason: '今日已完成基本 5 題交卷紀錄'
    };
  }

  var props = PropertiesService.getScriptProperties();
  var sentKey = 'OVERDUE_EMAILED_' + dateStr;
  var alreadyEmailed = props.getProperty(sentKey);
  if (!alreadyEmailed) {
    var oLastRow = overdueSheet.getLastRow();
    if (oLastRow >= 2) {
      var oDates = overdueSheet.getRange(2, 1, oLastRow - 1, 6).getDisplayValues();
      for (var i = 0; i < oDates.length; i++) {
        if (String(oDates[i][0]).trim() === dateStr && String(oDates[i][5]).indexOf('已寄信') === 0) {
          alreadyEmailed = String(oDates[i][1]);
          break;
        }
      }
    }
  }
  if (alreadyEmailed) {
    return {
      ok: true,
      eventType: 'OVERDUE_2100_ALERT',
      duplicate: true,
      date: dateStr,
      message: '今日已寄發過 21:00 未交卷提醒信，略過重複寄信'
    };
  }

  var nowStr = formatTaipeiDateTime_(new Date());
  var mailStatus = '未設定管理者信箱';
  var adminEmail = getAdminEmail_();
  if (adminEmail) {
    try {
      var subject = '【緊急提醒】今日 21:00 考生尚未完成基本 5 題段考挑戰（' + dateStr + '）';
      var body = [
        '管理者您好：',
        '',
        '系統於台灣時間 ' + nowStr + ' 檢查「' + SHEET_DETAILS + '」工作表，',
        '截至今日 21:00 尚未收到 ' + (studentName || '考生') + ' 的今日基本 5 題（tier=base）交卷紀錄。',
        '',
        '• 檢查日期：' + dateStr,
        '• 今日輪替主科：' + getTaipeiWeekdaySubject_(new Date()),
        '• 觸發來源：' + sourceLabel,
        '• 狀態說明：' + detailMsg,
        '',
        '請提醒孩子盡快前往國二段考闖關網頁完成今日基本 5 題！'
      ].join('\n');
      MailApp.sendEmail(adminEmail, subject, body);
      mailStatus = '已寄信 (' + nowStr + ')';
      props.setProperty(sentKey, nowStr);
    } catch (mailErr) {
      mailStatus = '寄信失敗: ' + (mailErr && mailErr.message ? mailErr.message : String(mailErr));
    }
  }

  var targetRow = Math.max(2, overdueSheet.getLastRow() + 1);
  var range = overdueSheet.getRange(targetRow, 1, 1, OVERDUE_HEADERS.length);
  range.setNumberFormat('@');
  range.setValues([[
    sanitizeFormulaText_(dateStr),
    sanitizeFormulaText_(nowStr),
    sanitizeFormulaText_(sourceLabel),
    sanitizeFormulaText_(studentName || '考生'),
    sanitizeFormulaText_(detailMsg),
    sanitizeFormulaText_(mailStatus)
  ]]);
  SpreadsheetApp.flush();

  return {
    ok: true,
    eventType: 'OVERDUE_2100_ALERT',
    duplicate: false,
    date: dateStr,
    row: targetRow,
    mailStatus: mailStatus
  };
}

/**
 * 每日台灣時間 21:00 自動執行：檢查今日是否已完成至少基本 5 題 (tier='base')
 */
function checkDailySubmissionAt2100() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    var todayStr = formatTaipeiDate_(new Date());
    var studentName = getProp_('STUDENT_NAME', '考生');
    var result = handleOverdueAlert_(
      todayStr,
      'GAS_2100_TRIGGER',
      studentName,
      '每日 21:00 排程巡檢：今日尚未完成基本 5 題 (tier=base)'
    );
    Logger.log(JSON.stringify(result));
  } finally {
    lock.releaseLock();
  }
}

/**
 * 一鍵建立每日台灣時間 21:00 觸發器（自動清除重複舊觸發器）
 */
function setupDaily2100Trigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'checkDailySubmissionAt2100') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('checkDailySubmissionAt2100')
    .timeBased()
    .inTimezone(TIMEZONE)
    .everyDays(1)
    .atHour(21)
    .nearMinute(0)
    .create();
  Logger.log('✅ 已成功建立每日台灣時間 21:00 的 checkDailySubmissionAt2100 觸發器！');
}
