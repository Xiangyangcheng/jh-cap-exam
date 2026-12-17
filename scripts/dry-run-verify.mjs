#!/usr/bin/env node
/**
 * jh-cap-exam 本機 --dry-run 邊界預檢腳本（支援 Node.js >= 16）
 * 執行方式：node scripts/dry-run-verify.mjs --dry-run
 * 驗證：
 *   - Test 1：零作答分母防護（attempts = 0, wrong = 0 不產生 NaN / Infinity）
 *   - Test 2：重複 ID 與公式注入（＝1＋1、－50、=1+1、-50）--dry-run 攔截，正式列數不變
 *   - Test 3：localStorage QuotaExceededError 自動退避 memoryStore，錯題本讀寫不中斷
 *   - Static Audit：零硬編碼 token、Code.gs LockService / setNumberFormat('@') / doGet 契約與共用工作表常數
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const Guard = require(path.join(rootDir, 'js', 'exam-sync-guard.js'));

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

const failed = results.filter((r) => !r.ok);
console.log(`\n摘要：通過 ${results.length - failed.length} / ${results.length}`);
process.exit(failed.length === 0 ? 0 : 1);
