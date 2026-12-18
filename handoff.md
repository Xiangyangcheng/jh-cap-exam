# jh-cap-exam 跨對話接續手冊（handoff.md）

- **專案路徑**：`/data/data/com.termux/files/home/jh-cap-exam`
- **Git 分支**：`main`（已上傳 10 秒影音素材基準提交：`a29dc8e`；本次整合變更待人工驗證後推送）
- **最後更新**：2026-12-18（單行交接：完成全鏈路健檢修復、手機／4GB 筆電效能 P0–P1 優化、純文件型 `DESIGN.md`［含淺／深色 Tokens］，以及純前端「標記待查」紫框鈕＋`reviewMode` 即時／交卷後核對雙模式；未動 `backups/`，沙盒受限待外層跑 `dry-run`、`node --check` 與推送）

---

## 一、下次接案啟動必做動作
1. 優先讀取本專案根目錄之 `AGENTS.md`（專案核心鐵律）與本檔 `handoff.md`。
2. 唯讀檢查目前未提交變更與檔案現況後，依「輕量委派（最多 2～3 個純唯讀子任務）→ 變更前確認 → 主 Agent 單線寫入 → 獨立審查關卡 → 使用者確認後單行 Git 推送 → 收工更新本檔」流程推進。

---

## 二、專案核心模組檔案清單

| 檔案路徑 | 職責說明 |
| :--- | :--- |
| `index.html` | 主單頁系統（國二段考倒數、S 型銀河路線圖、單行集點條 `#galaxy-reward-bar`、測驗計分與費曼解析、單一完整 `EXAM_SUBMITTED` 交卷同步＋離線錯題本與診斷彈窗、Web Audio `MarioAudioEngine` 含 8 世代／雙銀河短旋律） |
| `js/exam-sync-guard.js` | 跨裝置容錯儲存與資料防呆模組（`ResilientStorage` 含 `QuotaExceededError` 退避 `memoryStore`、`normalizeQuestionId` 支援數字 `0` 與 `trim()`、`safePct`/`safeWrongRate`/`safeAvg` 防除以零、`escapeFormulaText` 防公式注入、`appendQueryParams`、`validateGasExecUrl`、本地錯題解析本 `jh_g8_wrong_bank_v1`、`dryRunSubmission` 預檢與零個資診斷緩衝區） |
| `backend/Code.gs` | Google Apps Script 後端引擎（`doPost` 含 `LockService.tryLock(10000)`、`submissionId` 去重、攔截缺分數舊版 `submit`、`dryRun` 預檢、全欄位公式注入轉義＋`setNumberFormat('@')`；`doGet` 支援 `records`/`wrongs`/`stats`/`dryrun`/`format=json` 與 HTML 看板，共用 `SHEET_DETAILS` 並含 `MAX_SCAN_ROWS = 5000` 與 `240000ms` 執行預算防線） |
| `js/mario-evolution-data.js` | 8 大世代 3D 瑪利歐演進史常數表（1996～2021）、餘數循環純函式 `getEvolutionByStage(n)`、獨立集點儲存 `jh_g8_mario_evo_v1`、選項 A 里程碑規則與防重複機制 |
| `js/mario-stage-3d.js` | 零 `.glb` 輕量 Three.js 程式化 3D 關卡引擎（金黃問號方塊、紅磚城堡塔樓、旋轉金屬星星獎盃）、單一 WebGL Context 釋放與純 CSS 3D＋像素 SVG 無縫降級 |
| `js/mario-clear-overlay.js` | 嚴格 100 分（5/5）觸發之 10 秒過關演出（8 世代獨立低面數幾何 `< 250 tris`、3 階卡通著色／分世代三點打光／多色 `Points <= 18`／三段運鏡、CSS 3D/SVG 降級、倒數進度條、跳過鍵與完整資源釋放） |
| `js/epic-audio-controller.js` | 期末大關輕量音訊控制與容錯降級模組（`window.EpicAudioController`、按需懶載入 `./assets/victory-fanfare-10s.mp3`、`ENABLE_BGM_45S = false` 預留 `./assets/victory-bgm-45s.mp3` 零 404、防疊音、靜音同步、環境快篩／3 秒逾時／`onerror`／autoplay 被擋靜默降級 Web Audio、離場雙重完整釋放） |
| `js/epic-clear-overlay.js` | 期末大關 10 秒影片彩蛋防崩潰模組（`triggerFinalExamEpicClear`、環境快篩、首屏零預載動態掛載 `./assets/victory-clear.{webm,mp4}`、播前釋放 Three.js WebGL、3 秒載入逾時、10 秒強制收尾、`visibilitychange`/跳過/`Esc` 徹底釋放 `<video>` 與 `<audio>`、整合劇院靜音鈕） |
| `tests/mario-stage-boundary-test.html` | 瀏覽器自動化邊界驗證頁（TC-01～TC-09H：涵蓋 80 分不觸發、1～4 點、5/10 點雙銀河、8 世代循環、三視口與 WebGL 釋放、`cpp-3d-styles` 視覺配方與影音零預載、期末彩蛋四種情境與 `ENABLE_BGM_45S` 零 404 總稽核） |
| `tests/sync-audit-boundary-test.html` | 交卷同步、錯題鏈與防崩潰邊界驗證頁（Test 1～Test 6：零作答分母防護、重複 ID 與公式注入 `--dry-run` 攔截、`QuotaExceededError` 退避 `memoryStore` 完整互動交卷、非 JSON HTML 回應不假陽性成功、題號 `0`/`trim()` 與 URL 拼接、零報錯稽核） |
| `scripts/dry-run-verify.mjs` | Termux 本機 Node `--dry-run` 邊界與安全靜態預檢腳本（支援 `node scripts/dry-run-verify.mjs --dry-run`） |
| `AGENTS.md` | 本專案核心開發鐵律（所有代理人接案必讀） |

---

## 三、目前進度與待確認事項
- **已完成程式碼寫入與靜態回讀檢核**：
  - 程式化 3D 關卡物件與跨裝置 WebGL／CSS 3D 降級防護。
  - 8 大世代演進史（1996～2021）與選項 A 集點雙銀河里程碑（5 點《銀河 1》、10 點《銀河 2》）。
  - 路線圖單行集點進度條 `#galaxy-reward-bar` 與對應 Web Audio 年代感／空間管弦樂短旋律。
  - `tests/mario-stage-boundary-test.html` 完整 TC-01～TC-07 斷言套件。
  - `AGENTS.md` 與 `handoff.md` 建立完成並已固化「小米平板 8 輕量協作三原則」與「雙端協作七步鐵律（本地 AI ＋ 雲端 AI 通用）」。
  - **獨立審查缺陷已全數修補**：`pagehide`/`beforeunload`/`reset` 不再誤觸 `onComplete` 重建 WebGL；補上 `MarioStage3D` 雙向 WebGL `<= 1` 互斥；`playEraClear` 新增 `clearAudioSeq` 消除跳過延遲出聲競態；`tryShowForResult` 補傳 `triggeredMilestones`；`.mc-dialog` 支援極短橫屏安全捲動；手機 `< 768px` `.map-stage-board` 精準對齊；測試頁修正 1280px `iframe` 寬度壓縮、`file://` 提示與 TC-02 世代序列斷言。
  - **2026-12-17 三合一升級已完成寫入、獨立審查（Reviewer A/B）與缺陷修補**：
    1. **`cpp-3d-styles` 視覺質感升級**（零 C++ 編譯、零產出 MP4、零外部 `.glb`/`.mp3`）：
       - `js/mario-evolution-data.js` 補齊 8 世代 `style3d` 視覺配方（1996/2011 玩具日光彈跳、2007 銀河 5 點深藍紫＋羅潔塔青藍邊緣光＋慢速球體環繞拉遠、2010 銀河 2 10 點天藍耀西綠白金＋雙航跡流星＋衝刺飛越、2002 海島氣泡、2013 霓虹煙火、2017 紅金凱比拋物、2021 暗橘紅轉金色晴空光束）並強化 `sanitizeState()`。
       - `js/mario-stage-3d.js` 與 `js/mario-clear-overlay.js` 導入 3 階 cel-shading `DataTexture` `MeshToonMaterial`（全納 `sharedTextures` 完整 `dispose`）、各世代獨立低面數幾何（實算最高 184 tris `< 250`）、`Points = 16`（`<= 18`）、`shadowMap = false`、`pixelRatio <= 1.5` 與 10 秒三段運鏡；保留嚴格 100 分（5/5）、5/10 點里程碑與 10000ms 清理。
    2. **`AGENTS.md` 前端安全三項必查補強**（零刪除既有 92 行）：於「步驟五（05 審查自己的修改）」補入 XSS／`localStorage`／金鑰與隱私防外洩三項必查；同步修補 `mario-stage-3d.js`（`objectType` 白名單與 `bounceNode` 數值驗證）、`mario-clear-overlay.js`（`SAFE_BG_RE`/`SAFE_COLOR_RE` 封鎖 `url()` 注入）與 `index.html`（統計數值正規化、`audioUrl` `https?://` 驗證）。
    3. **期末大關 Google Flow 影片彩蛋與跨裝置防崩潰層**：
       - 新建 `js/epic-clear-overlay.js` 與 `index.html` 預設 `hidden` 之 `#epic-clear-overlay`（零預載無 `<video src>`、禁 `backdrop-filter: blur()`，採 `rgba(0,0,0,0.45)` 與純 GPU `transform`/`opacity` 疊加「期末大破關！」字卡與 44px 跳過鍵）。
       - 實作 `triggerFinalExamEpicClear({ titleText, stopWebGLFn, fallbackFn })`：環境快篩（`saveData` / `reduced-motion` / `content:` / `offline`）、播前必呼叫 `stopWebGLFn()`、3 秒載入逾時、10 秒強制收尾、`visibilitychange`/`onended`/`onerror`/跳過鍵完整釋放硬體解碼緩衝（`pause()` → 移除 `<source>` → `removeAttribute('src')` → `video.load()`）並沿用 `MarioAudioEngine` Web Audio `'epicFinal'` 合成旋律。
       - **獨立審查缺陷已全數修補**：修復 `index.html` `renderResult()` 未定義 `getTodayTiersDone` 改用 `doneList` 與同卷去重保護；`js/epic-clear-overlay.js` 加入單調 `runId` 防跨次 `playPromise.catch` 競態與 `cleanup()` 狀態歸零；`tests/mario-stage-boundary-test.html` 擴充 TC-08 與 TC-09A～09E 並隔離缺檔測試路徑與 `try/finally` 防按鈕鎖死。
  - **2026-12-17 10 秒期末大破關影音素材正式整合（對應 Commit `a29dc8e`，已完成單線寫入與雙獨立審查修補）**：
    - **新增檔案**：`js/epic-audio-controller.js`
    - **修改檔案**：`js/epic-clear-overlay.js`、`index.html`、`js/mario-stage-3d.js`、`tests/mario-stage-boundary-test.html`、`handoff.md`
    - **未動檔案（零破壞保留）**：`js/mario-evolution-data.js`、`js/mario-clear-overlay.js`（日常小關卡、100 分 5/5 集點、8 世代演進史與 5/10 點雙銀河維持不變）
    - **已就緒素材規格（Commit `a29dc8e`，總計約 2.1 MB）**：
      - `./assets/victory-clear.webm`（853 KB，540×960，VP9，10.00 秒，無音軌，優先載入）
      - `./assets/victory-clear.mp4`（1.1 MB，540×960，H.264，10 秒，無音軌，iOS/Safari 保底）
      - `./assets/victory-fanfare-10s.mp3`（118 KB，44.1 kHz 立體聲，10.00 秒，破關音效）
      - 尚未放入：`./assets/victory-bgm-45s.mp3`（45 秒 Lyria 4 BGM）
    - **防崩潰與缺檔零 404 容錯設計**：
      - 影片層：HTML 初始 `<video preload="none">` 無 `src`/`<source>`；觸發時才動態掛載 `webm`→`mp4`、`muted`、`playsinline`，橫向採 `object-fit: contain`＋深藍紫星空背景（`data-gfx-tier="off"` 降純色），字卡改用高對比深色半透明底條 `rgba(6,10,28,0.78)`（全程禁 `backdrop-filter: blur()` 與多層重陰影）；播前必停 `MarioStage3D.dispose()` 且 `renderMap()`／`MarioStage3D.mount()` 雙向互斥 WebGL；具 3 秒載入逾時熔斷、10 秒強制收尾，離場依序執行 `pause()` → 移除 `<source>` → `removeAttribute('src')` → 還原 `preload="none"` → `video.load()`。
      - 音訊層：HTML 初始 `<audio id="epic-clear-audio" preload="none">` 無 `src`；`ENABLE_BGM_45S = false` 停用時絕不請求 `victory-bgm-45s.mp3`（零 404）；播前強制呼叫 `MarioAudioEngine.stopClearAudio()` 與釋放舊 `<audio>` 防疊音；劇院右上提供 `>=44px`「🔊 靜音／🔇 開啟音效」按鈕並同步 `jh_g8_audio_mute_v1`；環境受限（`saveData` / `prefers-reduced-motion` / `content:` / `offline`）、`onerror`、3 秒逾時或自動播放被擋時，靜默釋放 `<audio>` 並退回 CSS 3D/SVG ＋ Web Audio `epicFinal`；於 `visibilitychange`、跳過、`Esc`、返回關卡地圖（`show('view-home')`）、`pagehide`/`beforeunload` 強制執行 `pause()` → `currentTime = 0` → `removeAttribute('src')` → `audio.load()`。
    - **雙獨立審查（Reviewer 1 + Reviewer 2）缺陷已全數修補**：
      1. 修復 `preload="none"` 未立即呼叫 `video.play()` 導致實機卡在 `NETWORK_IDLE` 觸發 3 秒逾時之高風險死鎖（觸發時暫切 `preload="auto"` 並於 `load()` 後立即 `play()`，結束釋放時還原 `preload="none"`）。
      2. 修復共用 DOM `<audio>` 的舊 `playPromise.then` 誤殺新音軌競態、`EpicAudioController` 獨立 Web Audio 降級態切背景未停播、靜音狀態點擊「🔇 開啟音效」於手勢堆疊預先呼叫 `ensureAudioReady()`、以及首頁預覽切分頁回前景自動補掛地圖層。
      3. 補齊 `SAFE_VIDEO_SRC_RE` 白名單與 `tests/mario-stage-boundary-test.html` `TC-09F`（相容 `data-gfx-tier="off"`）、`TC-09G`、`TC-09H`（涵蓋 `ENABLE_BGM_45S === false` 與 Slow 3G 音訊逾時）及統一 `try/finally` 狀態還原。
  - **2026-12-17 交卷同步、錯題鏈與 GAS 後端五維度深層稽核修復（已完成單線寫入與獨立審查修補，待實機驗證與重新部署 GAS 後推送）**：
    - **新增檔案**：`js/exam-sync-guard.js`、`tests/sync-audit-boundary-test.html`、`scripts/dry-run-verify.mjs`、`backups/pre-sync-audit-20261217/SNAPSHOT_MANIFEST.md`
    - **修改檔案**：`index.html`、`backend/Code.gs`、`js/mario-evolution-data.js`、`handoff.md`
    - **核心根因修復**：
      1. 徹底消除前端 `submitQuiz()` 先送空分數 `action:'submit'` 再送 `notify_submit` 同 `submissionId` 撞車（造成後台寫入 0 分空錯題並因冪等去重丟棄真實成績）之嚴重缺陷；改為先本機 `gradeQuiz()`＋持久化本地錯題解析本（`jh_g8_wrong_bank_v1`）與快照，再單次送出完整 `EXAM_SUBMITTED` payload。
      2. 修復 `notifyBackend()` 將非 JSON（GAS 權限登入頁 HTML）誤判為成功的假陽性，改為嚴格驗證 JSON `{ ok: true }`，失敗即進待補傳佇列並給予明確非阻斷提示。
      3. 全站本機讀寫切入 `ExamSyncGuard.ResilientStorage`，模擬 `QuotaExceededError` 或無痕模式自動退避 `memoryStore`；點擊狀態膠囊 `#sync-pill` 可開「🩺 同步診斷與本地錯題本」彈窗（零個資、零金鑰）。
      4. 移除 `DEFAULT_CONFIG.token` 寫死明文權杖（改由選填 `?token=` 寫入本機後立即從網址列清除）、限制 `?webhook=` 僅接受合法 GAS `/exec` 網址、修補 URL `?`/`&` 拼接與圖表 `iframe` 路徑白名單。
      5. `backend/Code.gs` 補齊 `doGet` 查詢 API（`records`、`wrongs`、`stats`、`dryrun` 共用 `SHEET_DETAILS`）、`doPost` 攔截缺分數舊版 `submit`、支援 `dryRun: true`（`rowsDelta: 0`）、強化 `LockService.tryLock(10000)`、歷史列 `Date` 物件日期正規化、公式前綴 ID 去重、全／半形公式轉義＋`setNumberFormat('@')` 與 `MAX_SCAN_ROWS = 5000`／`240000ms` 執行預算保護。
    - **獨立審查缺陷已全數修補**：修正 `tests/sync-audit-boundary-test.html` Test 3 `action=check` GET 干擾 POST 計數、補齊第 2 題互動與 `finally` 清理 `memoryStore`；修正 `Code.gs` 舊資料列 `Date` 物件日期轉換與前導 `'` ID 去重；補齊 `index.html` 換關 650ms `setTimeout` 空值防護並移除未用 `apiPostSubmit` 死碼；`scripts/dry-run-verify.mjs` 改用 `fileURLToPath`。
- **後續補上 Lyria 4 45 秒 BGM（`./assets/victory-bgm-45s.mp3`）啟用方式**：
  1. 將壓縮完成之音檔放入 `~/jh-cap-exam/assets/victory-bgm-45s.mp3`（建議 128 kbps MP3、`<= 750 KB`）。
  2. 將 `js/epic-audio-controller.js` 頂部 `var ENABLE_BGM_45S = false;` 改為 `true`（或於執行期呼叫 `window.EpicAudioController.configure({ enableBgm: true })`），即可在 `victory-fanfare-10s.mp3` 播畢後自動無縫銜接播放（仍受靜音、切分頁與返圖即時釋放保護）。
- **待使用者於小米平板 8 / 4GB 筆電實機驗證、GAS 重新部署與推送**（因對話沙盒終端回傳 `bash: permission denied`，尚未實跑 `node` 預檢、瀏覽器實測與 Git 推送）：
  1. 執行本機 `--dry-run` 與語法檢查：`cd ~/jh-cap-exam && node scripts/dry-run-verify.mjs --dry-run && node --check js/exam-sync-guard.js && node --check js/mario-evolution-data.js && node --check js/epic-audio-controller.js && node --check js/epic-clear-overlay.js && node --check js/mario-stage-3d.js`
  2. 本機啟動伺服器：`cd ~/jh-cap-exam && python3 -m http.server 8080`
  3. 依序開啟驗證兩份邊界測試頁：
     - `http://127.0.0.1:8080/tests/sync-audit-boundary-test.html`（確認 **Test 1～Test 6** 全數 PASS、零報錯）
     - `http://127.0.0.1:8080/tests/mario-stage-boundary-test.html`（確認 **TC-01～TC-09H** 全數 PASS、零報錯與零 BGM 404）
  4. **Google Apps Script 後端更新部署**：將最新 `backend/Code.gs` 貼入 Apps Script 專案 →「部署 → 管理部署作業 → 編輯 → 新版本」部署為網頁應用程式（執行身分：我；存取權：**所有人**）；若指令碼屬性有設定 `API_TOKEN`，請清空或於瀏覽器網址帶一次 `?token=您的權杖`。
  5. 人工確認無誤後執行 Git 提交與推送（`backups/` 快照資料夾不納入提交）。

---

## 四、跨裝置接手與平板日常提醒
1. **「收工」自動交接**：每次任務告一段落或使用者說「收工」時，立即將最新進度、未提交狀態與下一步精簡回寫本檔（`handoff.md`），確保小米平板 8 與 4GB RAM 筆電無縫切換接手。
2. **平板 Termux 輕量原則**：維持單一 AGY 主視窗，避免同時開啟兩個以上 AGY 視窗或執行重度打包；視覺與 10 秒過關畫面請直接用平板瀏覽器實機預覽驗證觸控與流暢度。


---

## 五、規則升級紀錄
- **2026-12-17**：於 `AGENTS.md` 第 6 節追加「雙端協作七步鐵律（本地 AI ＋ 雲端 AI 通用）」（保留原第 1～5 節零刪除），統一本地 AGY／CLI 與雲端 AI 跨裝置接力流程。
- **2026-12-17**：於 `AGENTS.md` 第 6 節步驟五（05 審查自己的修改）追加「前端安全必查三項（輸入驗證與 XSS 防護、`localStorage` 安全防護、金鑰與隱私防外洩）」，並於第 5 節追加期末影音彩蛋與視覺配方邊界斷言（原有 92 行零刪除）。
