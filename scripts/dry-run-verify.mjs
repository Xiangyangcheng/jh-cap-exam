#!/usr/bin/env node
/**
 * jh-cap-exam 本機 --dry-run 邊界預檢腳本（支援 Node.js >= 16）
 * 執行方式：node scripts/dry-run-verify.mjs --dry-run
 * 驗證：
 *   - Test 1：零作答分母防護（attempts = 0, wrong = 0 不產生 NaN / Infinity）
 *   - Test 2：重複 ID 與公式注入（＝1＋1、－50、=1+1、-50）--dry-run 攔截，正式列數不變
 *   - Test 3：localStorage QuotaExceededError 自動退避 memoryStore，錯題本讀寫不中斷
 *   - Safety-1：安全網模組異常或開關關閉不阻斷交卷、20 筆環形緩衝、去敏與連續 3 次異常觸發安全模式
 *   - Safety-2：作答中／交卷中偵測新版絕不強制更新與干擾，離開作答後才顯示非阻斷提醒
 *   - Safety-3：version.json 讀取失敗／逾時／無效 JSON 靜默降級與 10 分鐘冷卻保護
 *   - Static Audit：零硬編碼 token、Code.gs 契約、version.json 與 ?v= 版本參數一致
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const Guard = require(path.join(rootDir, 'js', 'exam-sync-guard.js'));
const AppSafetyNet = require(path.join(rootDir, 'js', 'app-safety-net.js'));
const AppUpdater = require(path.join(rootDir, 'js', 'app-updater.js'));

const results = [];
function assertCase(id, condition, title, detail) {
  results.push({ id, ok: !!condition, title, detail });
  const icon = condition ? '✅ PASS' : '❌ FAIL';
  console.log(`${icon} [${id}] ${title} :: ${detail}`);
}

// Test 1：零作答分母防護
const pct0 = Guard.safePct(0, 0);
const wrongRate0 = Guard.safeWrongRate(0, 0);
const avg0 = Guard.safeAvg(0, 0);
const dryZero = Guard.dryRunSubmission({ submissionId: 'zero-1', totalCount: 0, correctCount: 0, score: NaN }, []);
const t1Ok = Number.isFinite(pct0) && pct0 >= 0 &&
  Number.isFinite(wrongRate0) && wrongRate0 >= 0 &&
  Number.isFinite(avg0) && avg0 >= 0 &&
  Number.isFinite(dryZero.score) && Number.isFinite(dryZero.wrongRate) && dryZero.jsonSafe === true;
assertCase('Test 1', t1Ok, '零作答分母防護（attempts=0, wrong=0）',
  `safePct=${pct0}, safeWrongRate=${wrongRate0}, safeAvg=${avg0}, jsonSafe=${dryZero.jsonSafe}`);

// Test 2：重複 ID 與公式注入 --dry-run 攔截
const formalRows = ['sub-001', 'sub-002'];
const beforeCount = formalRows.length;
const dryDup = Guard.dryRunSubmission({
  submissionId: ' sub-001 ',
  totalCount: 5,
  correctCount: 3,
  studentName: '＝1＋1',
  subject: '數學',
  wrongQuestions: [
    { id: ' 101 ', subject: '數學', topic: '－50', question: '=1+1', studentAnswer: '－50', correctAnswer: 'A' },
    { id: 0, subject: '數學', topic: '-50', question: '+cmd', studentAnswer: '-50', correctAnswer: 'B' }
  ]
}, formalRows);
const t2Ok = dryDup.dryRun === true &&
  dryDup.duplicate === true &&
  dryDup.wouldWriteRow === false &&
  dryDup.rowsDelta === 0 &&
  formalRows.length === beforeCount &&
  Guard.escapeFormulaText('＝1＋1') === "'＝1＋1" &&
  Guard.escapeFormulaText('－50') === "'－50" &&
  Guard.escapeFormulaText('=1+1') === "'=1+1" &&
  Guard.escapeFormulaText('-50') === "'-50" &&
  dryDup.sanitizedPayload.wrongQuestions[1].id === '0';
assertCase('Test 2', t2Ok, '重複 ID 與公式注入 --dry-run 攔截',
  `duplicate=${dryDup.duplicate}, rowsDelta=${dryDup.rowsDelta}, rows=${beforeCount}->${formalRows.length}, escaped=${dryDup.escapedFields.length}`);

// Test 3：localStorage QuotaExceededError 退避至 memoryStore
const quotaAdapter = {
  getItem() { return null; },
  setItem() {
    const err = new Error('QuotaExceededError');
    err.name = 'QuotaExceededError';
    throw err;
  },
  removeItem() {}
};
Guard.ResilientStorage.setStorageAdapter(quotaAdapter);
Guard.ResilientStorage.clearMemoryStore();
const writeWrong = Guard.saveWrongBankFromReview('sub-quota-1', '2026-12-17', [
  { id: 101, subject: '數學', topic: '乘法公式', question: '98 × 102', studentAnswer: 'B', correctAnswer: 'A', isCorrect: false, feynman: '平方差公式' }
], '數學');
const readWrong = Guard.loadWrongBank();
const stStatus = Guard.ResilientStorage.getStatus();
Guard.ResilientStorage.setStorageAdapter(null);
const t3Ok = writeWrong.ok === true &&
  writeWrong.backend === 'memoryStore' &&
  stStatus.mode === 'memoryStore' &&
  stStatus.lastError === 'QuotaExceededError' &&
  readWrong.length === 1 &&
  readWrong[0].id === '101' &&
  readWrong[0].feynman === '平方差公式';
assertCase('Test 3', t3Ok, 'localStorage QuotaExceededError 退避 memoryStore',
  `backend=${writeWrong.backend}, lastError=${stStatus.lastError}, wrongStored=${readWrong.length}`);

// Static Audit：index.html & backend/Code.gs 安全與契約檢查
const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const codeGs = fs.readFileSync(path.join(rootDir, 'backend', 'Code.gs'), 'utf8');
const noHardcodedTokenInDefault = !/token:\s*'[A-Za-z0-9_-]{8,}'/.test(indexHtml);
const gasHasLock = codeGs.includes('LockService.getScriptLock()') && codeGs.includes('tryLock(10000)');
const gasHasNumberFormat = codeGs.includes("setNumberFormat('@')");
const gasHasDoGetQueries = codeGs.includes("action === 'records'") && codeGs.includes("action === 'wrongs'");
const gasHasBudget = codeGs.includes('EXEC_BUDGET_MS = 240000') && codeGs.includes('MAX_SCAN_ROWS');
const gasHasDryRun = codeGs.includes('isDryRun') && codeGs.includes('rowsDelta: 0');
const urlJoinOk = Guard.appendQueryParams('https://script.google.com/macros/s/abc/exec?v=1', { action: 'wrongs' }) ===
  'https://script.google.com/macros/s/abc/exec?v=1&action=wrongs' &&
  !Guard.validateGasExecUrl('https://script.google.com/macros/s/abc/dev').ok;

assertCase('Static-1', noHardcodedTokenInDefault, '前端安全：移除 DEFAULT_CONFIG 硬編碼明文 token', `noHardcodedToken=${noHardcodedTokenInDefault}`);
assertCase('Static-2', gasHasLock && gasHasNumberFormat && gasHasDoGetQueries && gasHasBudget && gasHasDryRun,
  'GAS 後端：LockService、純文字格式、doGet 查詢契約、240s 預算與 dryRun',
  `lock=${gasHasLock}, textFmt=${gasHasNumberFormat}, doGet=${gasHasDoGetQueries}, budget=${gasHasBudget}, dryRun=${gasHasDryRun}`);
assertCase('Static-3', urlJoinOk, '路徑與參數：indexOf("?") 拼接與 /dev 端點攔截', `urlJoinOk=${urlJoinOk}`);

// ============================================================================
// Safety-1：安全模組異常／開關關閉不阻斷交卷 ＋ 20 筆環形緩衝 ＋ 去敏 ＋ 連續 3 次異常觸發安全模式
// ============================================================================
let promptTriggered = false;
const net = AppSafetyNet.createInstance({
  flags: { safetyNet: true, assetVersion: '20261217.2' },
  search: '',
  onPromptSafeMode() { promptTriggered = true; }
});
net.init();
// 模擬連續 25 次異常（含敏感個資與金鑰字串，驗證環形緩衝上限 20 與去敏）
for (let i = 1; i <= 25; i++) {
  net.recordError('error', `Crash #${i} token=secret123456 user@example.com student=王小明`, 'app.js:10');
}
const netState = net.getState();
const netLogs = net.getLogs();
const logsSerialized = JSON.stringify(netLogs);
const noSensitiveLeak = !logsSerialized.includes('secret123456') &&
  !logsSerialized.includes('user@example.com') &&
  !logsSerialized.includes('王小明');
// 模擬外掛內部呼叫拋出例外時，runSafely 靜默吸收且後續交卷預檢完全不受阻斷
const brokenPluginFallback = net.runSafely(() => { throw new Error('PLUGIN_CRASH'); }, 'SAFE_FALLBACK');
net.enableSafeMode();
const submitUnderSafeMode = Guard.dryRunSubmission({
  submissionId: 'sub-under-safemode-1',
  totalCount: 5,
  correctCount: 4,
  score: 80,
  wrongQuestions: [{ id: '101', subject: '數學', topic: '因式分解', question: 'Q', studentAnswer: 'A', correctAnswer: 'B' }]
}, []);
// 開關關閉時靜默停用
const netOff = AppSafetyNet.createInstance({ flags: { safetyNet: false } });
const netOffRes = netOff.init();
const s1Ok = netLogs.length === 20 &&
  netLogs[0].seq === 6 &&
  netLogs[19].seq === 25 &&
  promptTriggered === true &&
  noSensitiveLeak === true &&
  brokenPluginFallback === 'SAFE_FALLBACK' &&
  net.isSafeMode() === true &&
  submitUnderSafeMode.ok === true &&
  submitUnderSafeMode.wouldWriteRow === true &&
  netOffRes.active === false;
net.destroy();
assertCase('Safety-1', s1Ok, '安全模組異常不阻斷交卷、20 筆環形緩衝、去敏與 3 次異常觸發安全模式',
  `bufLen=${netLogs.length}, prompt=${promptTriggered}, redacted=${noSensitiveLeak}, submitOk=${submitUnderSafeMode.ok}, flagOff=${!netOffRes.active}`);

// ============================================================================
// Safety-2：作答中／交卷中偵測新版絕不強制更新與彈窗，離題後才顯示非阻斷提醒
// ============================================================================
let quizBusyFlag = true;
let updateNotifiedCount = 0;
let manualReloadCount = 0;
let fakeClock = 1700000000000;
const updaterQuiz = AppUpdater.createInstance({
  flags: { autoUpdateNotice: true, assetVersion: '20261217.2' },
  protocol: 'https:',
  onLine: true,
  now: () => fakeClock,
  isQuizBusy: () => quizBusyFlag,
  onUpdateAvailable() { updateNotifiedCount += 1; },
  onManualReload() { manualReloadCount += 1; },
  fetch: async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ version: '20261218.1', notes: '題庫更新' })
  })
});
const resWhileBusy = await updaterQuiz.checkForUpdate({ force: true });
const busyState = updaterQuiz.getState();
// 離開作答後呼叫 flushPendingBanner 才顯示非阻斷提醒，仍絕不自動重整
quizBusyFlag = false;
const flushedAfterQuiz = updaterQuiz.flushPendingBanner();
const afterState = updaterQuiz.getState();
const s2Ok = resWhileBusy.ok === true &&
  resWhileBusy.hasUpdate === true &&
  resWhileBusy.deferredDueToQuiz === true &&
  resWhileBusy.bannerShown === false &&
  resWhileBusy.autoReloaded === false &&
  updateNotifiedCount === 1 &&
  flushedAfterQuiz === true &&
  busyState.reloadTriggeredCount === 0 &&
  afterState.reloadTriggeredCount === 0 &&
  manualReloadCount === 0;
updaterQuiz.destroy();
assertCase('Safety-2', s2Ok, '作答中不觸發強制更新與干擾，離題後才顯示非阻斷更新提醒',
  `deferred=${resWhileBusy.deferredDueToQuiz}, bannerDuringQuiz=${resWhileBusy.bannerShown}, flushedAfter=${flushedAfterQuiz}, autoReload=${afterState.reloadTriggeredCount}`);

// ============================================================================
// Safety-3：version.json 讀取失敗／逾時／無效 JSON 靜默降級與 10 分鐘冷卻保護
// ============================================================================
let fetchHitCount = 0;
let clock3 = 1800000000000;
const updaterFail = AppUpdater.createInstance({
  flags: { autoUpdateNotice: true, assetVersion: '20261217.2' },
  protocol: 'https:',
  onLine: true,
  now: () => clock3,
  isQuizBusy: () => false,
  fetch: async () => {
    fetchHitCount += 1;
    if (fetchHitCount === 1) throw new Error('NETWORK_DOWN');
    if (fetchHitCount === 2) return { ok: true, status: 200, text: async () => '<html>404</html>' };
    return new Promise(() => {}); // 模擬永不回應觸發逾時
  }
});
const failNet = await updaterFail.checkForUpdate({ force: false });
// 10 分鐘冷卻內再次檢查應直接略過（fetchHitCount 維持 1）
clock3 += 60 * 1000;
const cooldownSkip = await updaterFail.checkForUpdate({ force: false });
// 超過 10 分鐘後遇到壞 JSON 靜默降級
clock3 += 10 * 60 * 1000;
const failBadJson = await updaterFail.checkForUpdate({ force: false });
// 逾時（設 40ms 速測）靜默降級
const failTimeout = await updaterFail.checkForUpdate({ force: true, timeoutMs: 40 });
const s3Ok = failNet.ok === false && failNet.degraded === true && failNet.autoReloaded === false &&
  cooldownSkip.skipped === true && cooldownSkip.reason === 'COOLDOWN_ACTIVE' &&
  failBadJson.ok === false && failBadJson.degraded === true && failBadJson.reason === 'JSON_PARSE_ERROR' &&
  failTimeout.ok === false && failTimeout.degraded === true && failTimeout.reason === 'TIMEOUT' &&
  fetchHitCount === 3;
updaterFail.destroy();
assertCase('Safety-3', s3Ok, 'version.json 失敗／壞 JSON／逾時靜默降級與 10 分鐘冷卻生效',
  `net=${failNet.reason}, cooldown=${cooldownSkip.reason}, badJson=${failBadJson.reason}, timeout=${failTimeout.reason}, hits=${fetchHitCount}`);

// Static-4：version.json 與 index.html ?v= 版本參數及開關掛載一致性
const verJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'version.json'), 'utf8'));
const verStr = String(verJson.version || '').trim();
const hasFeatureFlags = indexHtml.includes('window.JH_FEATURE_FLAGS') && indexHtml.includes(`assetVersion: '${verStr}'`);
const scriptSrcMatches = [...indexHtml.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
const allScriptsVersioned = scriptSrcMatches.length >= 8 && scriptSrcMatches.every((src) => src.includes(`?v=${verStr}`));
const hasIdleDeferral = indexHtml.includes('runIdleDeferred') && indexHtml.includes('requestIdleCallback');
const s4Ok = !!verStr && hasFeatureFlags && allScriptsVersioned && hasIdleDeferral;
assertCase('Static-4', s4Ok, 'version.json、JH_FEATURE_FLAGS、全站 ?v= 與 idle 排程一致',
  `version=${verStr}, scripts=${scriptSrcMatches.length}, allVersioned=${allScriptsVersioned}, idle=${hasIdleDeferral}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n摘要：通過 ${results.length - failed.length} / ${results.length}`);
process.exit(failed.length === 0 ? 0 : 1);
