/**
 * jh-cap-exam 後台即時交卷通知與每日 21:00 未交卷監控引擎 (Google Apps Script)
 * ============================================================================
 * 1. 嚴禁於公開倉庫明文寫入真實金鑰或隱私信箱；請於 GAS「專案設定 -> 指令碼屬性」
 *    設定 ADMIN_EMAIL、SPREADSHEET_ID（選填，預設使用綁定試算表）與 API_TOKEN（選填）。
 * 2. 支援事件：
 *    - EXAM_SUBMITTED：寫入「成績與錯題紀錄」（依 submissionId 冪等去重）並立即寄信通知管理者。
 *    - OVERDUE_2100_ALERT：寫入「未交卷異常紀錄」（每日冪等防重複寄信）並立即寄信提醒。
 * 3. 排程監控：
 *    - 執行一次 setupDaily2100Trigger() 即可建立每日台灣時間 21:00 自動執行的
 *      checkDailySubmissionAt2100() 觸發器。
 */

var TIMEZONE = 'Asia/Taipei';
var SHEET_RESULTS = '成績與錯題紀錄';
var SHEET_OVERDUE = '未交卷異常紀錄';

var RESULTS_HEADERS = [
  'submissionId',
  '日期',
  '交卷時間(台北)',
  '考生姓名',
  '考生ID',
  '年級',
  '科目',
  '總分',
  '答對題數',
  '總題數',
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

// ---------- 基礎設定與時間工具 ----------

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
  if (sheetId) {
    return SpreadsheetApp.openById(sheetId);
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('找不到綁定試算表，請於指令碼屬性設定 SPREADSHEET_ID 或由試算表開啟 Apps Script。');
  }
  return active;
}

function getOrCreateSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function formatTaipeiDate_(dateObj) {
  return Utilities.formatDate(dateObj || new Date(), TIMEZONE, 'yyyy-MM-dd');
}

function formatTaipeiDateTime_(dateObj) {
  return Utilities.formatDate(dateObj || new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------- Web App 進入點 ----------

function doGet(e) {
  return jsonOutput_({
    ok: true,
    service: 'jh-cap-exam-backend',
    timezone: TIMEZONE,
    today: formatTaipeiDate_(new Date()),
    now: formatTaipeiDateTime_(new Date())
  });
}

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

    var eventType = String(data.eventType || '').trim().toUpperCase();
    if (!eventType) {
      var act = String(data.action || '').trim().toLowerCase();
      if (act === 'notify_submit' || act === 'submit') eventType = 'EXAM_SUBMITTED';
      else if (act === 'overdue_alert') eventType = 'OVERDUE_2100_ALERT';
    }

    if (eventType === 'EXAM_SUBMITTED') {
      return jsonOutput_(handleExamSubmitted_(data));
    }
    if (eventType === 'OVERDUE_2100_ALERT') {
      var dateStr = String(data.date || formatTaipeiDate_(new Date())).trim();
      var studentName = String(data.studentName || '考生').trim();
      var msg = String(data.message || '前端 21:00 輔助偵測：考生尚未交卷').trim();
      return jsonOutput_(handleOverdueAlert_(dateStr, 'FRONTEND_2100_ALERT', studentName, msg));
    }
    return jsonOutput_({ ok: false, error: '不支援的 eventType: ' + eventType });
  } catch (err) {
    return jsonOutput_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

// ---------- 核心事件 1：交卷立即紀錄、去重與寄信通知 ----------

function handleExamSubmitted_(data) {
  var ss = getSpreadsheet_();
  var sheet = getOrCreateSheet_(ss, SHEET_RESULTS, RESULTS_HEADERS);

  var todayStr = String(data.date || formatTaipeiDate_(new Date())).trim();
  var submissionId = String(data.submissionId || data.request_id || ('sub-' + Date.now())).trim();

  // 依 submissionId 去重（A 欄）
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var existingIds = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < existingIds.length; i++) {
      if (String(existingIds[i][0]).trim() === submissionId) {
        return {
          ok: true,
          eventType: 'EXAM_SUBMITTED',
          duplicate: true,
          submissionId: submissionId,
          row: i + 2,
          message: '此 submissionId 已紀錄，略過重複寫入與寄信'
        };
      }
    }
  }

  var submittedAt = String(data.submittedAt || formatTaipeiDateTime_(new Date())).trim();
  var studentName = String(data.studentName || data.student_name || '考生').trim();
  var studentId = String(data.studentId || data.student_id || '').trim();
  var grade = String(data.grade || '').trim();
  var subject = String(data.subject || '會考綜合').trim();
  var score = Number(data.score != null ? data.score : 0);
  var correctCount = Number(data.correctCount != null ? data.correctCount : 0);
  var totalCount = Number(data.totalCount != null ? data.totalCount : 0);
  var accuracyRate = data.accuracyRate != null
    ? Number(data.accuracyRate)
    : (totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0);
  var wrongList = Array.isArray(data.wrongQuestions) ? data.wrongQuestions : [];

  var wrongSummaryLines = [];
  for (var w = 0; w < wrongList.length; w++) {
    var item = wrongList[w] || {};
    wrongSummaryLines.push(
      (w + 1) + '. [' + (item.subject || subject) + '／' + (item.topic || '核心觀念') + '] ' +
      String(item.question || '').slice(0, 80) +
      '（錯選：' + (item.studentAnswer || '未作答') + '｜正解：' + (item.correctAnswer || '') + '）'
    );
  }
  var wrongSummaryText = wrongSummaryLines.length ? wrongSummaryLines.join('\n') : '無錯題（全對！）';
  var wrongJsonText = JSON.stringify(wrongList).slice(0, 30000);

  var mailStatus = '未設定管理者信箱';
  var adminEmail = getAdminEmail_();
  if (adminEmail) {
    try {
      var mailSubject = '【會考交卷通知】' + studentName + ' ' + todayStr + ' ' + subject +
        ' ' + score + ' 分（答對 ' + correctCount + '/' + totalCount + '，錯 ' + wrongList.length + ' 題）';
      var mailBody = [
        '管理者您好，考生已完成今日會考挑戰並即時交卷：',
        '',
        '• 交卷編號：' + submissionId,
        '• 日期／時間：' + todayStr + '（' + submittedAt + '）',
        '• 考生資訊：' + studentName + (grade ? '（' + grade + '年級）' : ''),
        '• 測驗科目：' + subject,
        '• 測驗成績：' + score + ' 分（答對 ' + correctCount + ' / ' + totalCount + ' 題，答對率 ' + accuracyRate + '%）',
        '• 錯題數量：' + wrongList.length + ' 題',
        '',
        '--- 錯題摘要 ---',
        wrongSummaryText,
        '',
        '（本信由 jh-cap-exam 後台 Apps Script 自動即時寄發）'
      ].join('\n');
      MailApp.sendEmail(adminEmail, mailSubject, mailBody);
      mailStatus = '已寄信 (' + formatTaipeiDateTime_(new Date()) + ')';
    } catch (mailErr) {
      mailStatus = '寄信失敗: ' + (mailErr && mailErr.message ? mailErr.message : String(mailErr));
    }
  }

  var rowValues = [[
    submissionId,
    todayStr,
    submittedAt,
    studentName,
    studentId,
    grade,
    subject,
    score,
    correctCount,
    totalCount,
    accuracyRate,
    wrongList.length,
    wrongSummaryText,
    wrongJsonText,
    mailStatus
  ]];

  var targetRow = Math.max(2, sheet.getLastRow() + 1);
  var range = sheet.getRange(targetRow, 1, 1, RESULTS_HEADERS.length);
  range.setNumberFormat('@');
  range.setValues(rowValues);
  SpreadsheetApp.flush();

  return {
    ok: true,
    eventType: 'EXAM_SUBMITTED',
    duplicate: false,
    submissionId: submissionId,
    row: targetRow,
    mailStatus: mailStatus
  };
}

// ---------- 核心事件 2：21:00 未交卷檢查與冪等提醒 ----------

function hasSubmissionForDate_(sheet, dateStr) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  var dates = sheet.getRange(2, 2, lastRow - 1, 1).getDisplayValues();
  for (var i = 0; i < dates.length; i++) {
    if (String(dates[i][0]).trim() === dateStr) {
      return true;
    }
  }
  return false;
}

function handleOverdueAlert_(dateStr, sourceLabel, studentName, detailMsg) {
  var ss = getSpreadsheet_();
  var resultsSheet = getOrCreateSheet_(ss, SHEET_RESULTS, RESULTS_HEADERS);
  var overdueSheet = getOrCreateSheet_(ss, SHEET_OVERDUE, OVERDUE_HEADERS);

  // 若當日已有交卷紀錄，直接免發異常通知
  if (hasSubmissionForDate_(resultsSheet, dateStr)) {
    return {
      ok: true,
      eventType: 'OVERDUE_2100_ALERT',
      skipped: true,
      reason: '今日已有交卷紀錄'
    };
  }

  // 當日冪等防重複寄信機制（同時檢查 ScriptProperties 與異常工作表）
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
      var subject = '【緊急提醒】今日 21:00 考生尚未提交會考考卷（' + dateStr + '）';
      var body = [
        '管理者您好：',
        '',
        '系統於台灣時間 ' + nowStr + ' 檢查「' + SHEET_RESULTS + '」工作表，',
        '截至今日 21:00 尚未收到 ' + (studentName || '考生') + ' 的今日會考交卷紀錄。',
        '',
        '• 檢查日期：' + dateStr,
        '• 觸發來源：' + sourceLabel,
        '• 狀態說明：' + detailMsg,
        '',
        '請提醒孩子盡快前往會考闖關網頁完成今日挑戰！'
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
  range.setValues([[dateStr, nowStr, sourceLabel, studentName || '考生', detailMsg, mailStatus]]);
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
 * 每日台灣時間 21:00 自動執行的排程函式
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
      '每日 21:00 排程巡檢：尚未查獲今日交卷紀錄'
    );
    Logger.log(JSON.stringify(result));
  } finally {
    lock.releaseLock();
  }
}

/**
 * 一鍵安裝每日台灣時間 21:00 觸發器（會自動清除舊的重複觸發器）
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
