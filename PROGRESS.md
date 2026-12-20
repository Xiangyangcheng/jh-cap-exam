# jh-cap-exam 開發與維運進度 (PROGRESS.md)

## 2026-12-20（第九輪）：國中會考輕量對戰皮膚（A 方案）實作
- **已更新/新增檔案**：
  - 新建 `css/battle-skin.css`：處理對戰模式純 transform/opacity 動畫、震動、Combo 字樣。
  - 新建 `js/battle-assets.js`：五科原創內嵌輕量 SVG 幾何敵人與金邊皇冠菁英怪判定。
  - 新建 `js/battle-mode.js`：負責 ?battle=1 強制開啟、2027-01-21 自動啟用之 Feature Flag、DOM Mutation 監聽以動態替換「開始戰鬥/結束戰鬥」文案、攔截答題選項點擊 (`.opt`) 禁止當題連點、展示動畫與結算 Payload 寫入 `[UI:Battle_v1]` 標記。
  - 修改 `index.html`：掛載 css/battle-skin.css 與 JS 檔案，確保無破壞性注入。
- **特點與合規性**：
  - 零扣血、不中斷作答流程；錯題自動放入既有錯題本（敵人逃跑），符合資料層零破壞。
  - 低規友善，內建 `prefers-reduced-motion` 降級且附有關閉動畫切換按鈕。
  
## 2026-12-16（第八輪）：日式瑪利歐銀河電影版地圖 ＋ 三級特效探測器 ＋ 零依賴 Web Audio 音效引擎與全端防呆除錯
- **已更新檔案**：`~/jh-cap-exam/index.html`、`~/stitch-gemini-3d/index.html`、`~/central-ai-skills/skills/retro-mario-chiptune-audio/SKILL.md`。
- **核心升級與除錯落地**：
  1. **僅限地圖關卡的《超級瑪利歐銀河電影版》S 型星軌 (`renderMap`)**：6 站劇情關卡（🍄 蘑菇王國・星塵祭典 → 🔭 羅潔塔彗星天文台［基本 5 題］→ 🍯 蜂蜜王國・星之碎片［簡 5 題］→ 🛸 庫巴 Jr. 暗黑銀河艦隊［中 5 題］→ 🌋 星際黑洞・最終決戰［難 5 題］→ 🏰 銀河和平・段考大捷），搭配日式 Q 版瑪利歐角色平滑沿星軌移動、頂磚塊跳躍與點擊快速進入已解鎖層次；其餘頁面佈局維持手機 `100dvh` 單屏零滑動不變。
  2. **三級硬體特效自適應分級器 (`probeGraphicsTier` / `detectDeviceEffectsSupport`)**：修正 Safari/平板 `deviceMemory === undefined` 誤判，精準分為 `off` / `lite` / `full` 三級（滿配粒子 `<= 18` 確保 `60fps`），地圖右上角附 `✨ 自動 / 完整 / 輕量 / 關閉` 切換鈕並安全存入 `localStorage`（附記憶體備援）。
  3. **零依賴 Web Audio 合成器 (`MarioAudioEngine`)**：支援 `ensureAudioReady()` 喚醒 `suspended`/`interrupted`、全域 `{ passive: true }` `touchstart`/`pointerdown`/`keydown` 解鎖、`60ms` 同音節流、`activeOscillators <= 6` 上限與 `onended` 強制 `disconnect()`；內建 `jump`、`coin`、`starLaunch`、`stageClear`、`wrong` 五組音效與無聲視覺脈衝＋安全 `navigator.vibrate(12)` 雙重補位。
  4. **跨站除錯 (`~/stitch-gemini-3d/index.html`)**：補齊無痕模式 `localStorage.setItem` 的 `try/catch` 防護、舊版 `<dialog>.showModal()` 降級、同步導入 `probeGraphicsTier()` 與輕量 `StitchAudio`，並支援接收 `scenario` 與 `mnemonic` 參數。
- **待辦**：於外層 Termux 一次驗證並推送 `jh-cap-exam`、`stitch-gemini-3d` 與 `central-ai-skills`。

## 2026-12-16（第七輪）：每日輪替科目 ＋「基本 5 題 → 簡／中／難」漸進加練 ＋ 前後台完整成績統計看板
- **已更新檔案**：`index.html`、`backend/Code.gs`、`backend/README_GAS.md`。
- **前台升級 (`index.html`)**：
  1. **每日自動輪替主考科 (`DAILY_ROTATION`)**：週日跨科錯題總檢／週一國文／週二英文／週三數學／週四自然／週五社會／週六本週最弱科加強（依累計答對率自動判定），同步顯示於「今日任務」與「本週七日進度條」徽章，維持手機首頁 `100dvh` 單屏無滑動。
  2. **「基本 5 題」＋「簡 > 中 > 難」三層次漸進挑戰**：題目正規化支援 `difficulty`（舊題自動推論歸類），嚴格鎖定每層上限 `MAX_QUESTIONS_PER_TIER = 5`；完成基本 5 題後依序解鎖「🌱 簡單 → ⚡ 中等 → 👑 困難 → 🏆 全制霸」。
  3. **前台即時統計彈窗 (`#stats-modal-backdrop`)**：點擊「本週」卡片開啟，以純 CSS 進度條呈現今日完成層次、五科累計均分／答對率與三層次掌握度（全面使用 `safePct`/`safeAvg` 防除以零）。
  4. **完整統計封包上報**：每次交卷立即傳送含 `weekdaySubject`、`tier`、`tierLabel`、`questionCount`、`wrongQuestions`、`subjectStats`、`tierStats` 的 `EXAM_SUBMITTED` 封包。
- **後台升級 (`backend/Code.gs`)**：
  1. `doPost(e)` 寫入「成績與錯題明細」（`submissionId` 去重）並即時重算「**後台成績統計總表**」（區塊 A 每日戰報／B 五科能力／C 基本＋簡中難三層次／D 高頻錯題 Top 10）與即時寄信通知。
  2. `doGet(e)` 直接回傳手機／電腦適配的零外部依賴 HTML 後台統計看板（加 `?format=json` 回傳 JSON）。
  3. `checkDailySubmissionAt2100()` 檢查今日是否已完成至少「基本 5 題（`tier === 'base'`）」，未完成即寄發緊急提醒信。
- **待辦**：於外層 Termux 執行檢核與推送至 GitHub Pages，並將新版 `backend/Code.gs` 貼回 GAS 部署新版本。

## 2026-12-16（第六輪）：英文題目新增「📝 逐字稿備選模式（Transcript Fallback Mode）」
- **已更新檔案**：`index.html`（維持零外部重型 CDN、手機 `100dvh` 單屏無滑動、三層語音容錯與既有前後台通知功能）。
- **核心升級**：
  1. **並排切換膠囊鈕**：英文題操作列並排「🔊 朗讀 / 重聽（剩餘 2 次）」、「📝 顯示逐字稿」（點擊切換為「🙈 隱藏逐字稿」，`min-height: 44px`）與「🐢 慢速 0.8x」。
  2. **框內安全捲動逐字稿**：透過 `formatTranscriptHtml()` 將 `Boy:` / `Girl:` / `Clerk:` / `Student:` / `Mom:` 等角色標示高亮換行呈現於 `.transcript-drawer`（`max-height: 128px; overflow-y: auto`），絕不撐爆手機畫面。
  3. **語音失敗自動啟用**：`degradeListeningToText()` 自動開啟逐字稿備選模式並提示「📝 已自動切換為逐字稿閱讀模式，可直接閱讀英文情境作答」。
  4. **作答紀錄與 One-by-One 費曼檢討聯動**：於草稿、交卷封包與批改紀錄寫入 `usedTranscriptFallback`（僅供學習參考、不影響計分），One-by-One 錯題卡固定呈現格式化完整英文逐字稿、費曼白話、抓關鍵字技巧、押韻口訣與「📝 逐字稿輔助」徽章。
- **待辦**：於外層 Termux 執行檢核並推送至 GitHub Pages。

## 2026-12-16（第五輪）：手機／平板英文朗讀三層語音容錯機制修復
- **已更新檔案**：`index.html`（維持零外部重型 CDN 與手機 `100dvh` 單屏佈局）。
- **三層語音容錯落地**：
  1. **第一層（Web Speech API 非同步語音包等待）**：監聽 `window.speechSynthesis.onvoiceschanged` 並於播放前輪詢等待最多 `500ms`；採寬鬆比對 `lang.toLowerCase().startsWith('en')`，找不到指定 voice 時不設定 `utterance.voice` 僅設 `utterance.lang = 'en-US'` 交由系統預設引擎發聲，附無聲卡住守衛。
  2. **第二層（線上標準美式語音備援）**：無 `speechSynthesis` 或觸發 `utterance.onerror` 時，改用原生 `new Audio()` 分段播放輕量 TTS 語音串流（支援 `0.8x` 與 `1.0x` `playbackRate`），結束或切題時自動 `pause()` 並清空 `src` 釋放資源（改採 ES5 斷句避免舊版 iOS Safari 正則報錯）。
  3. **第三層（無聲環境／沙盒自動降級展開題幹）**：前兩層皆失敗時，自動展開隱藏的英文題幹與逐字稿，顯示「🔇 目前瀏覽器限制語音播放，已自動顯示英文題目供閱讀作答（建議使用 Chrome 瀏覽器開啟以啟用英聽語音）」。
- **待辦**：於外層 Termux 執行檢核與推送至 GitHub Pages。

## 2026-12-16（第四輪）：國二學期段考動態推進 ＋ 情境化題庫與英文語音聽力 ＋ One-by-One 三層費曼解析 ＋ Q 版問問史迪奇
- **已更新檔案**：`index.html`（零外部重型 CDN，維持手機 `100dvh` 單屏無滑動、平板橫式 45%/55% 雙欄 HUD、草稿暫存、交卷即時通知＋離線佇列與 21:00 監控）。
- **四大核心升級落地**：
  1. **國二學期段考動態推進引擎 (`getActiveExamMilestone`)**：移除寫死的會考目標，內建高雄市教育局暨瑞祥高中附設國中部 115 學年度 8 大段考節點（並支援跨年循環與午夜 00:00 自動推進）；點擊頂部倒數卡片可開啟「📅 國二學期段考進度表」彈窗並微調最近一次段考日期（`localStorage['jh_g8_exam_overrides_v1']`）；SVG S 型地圖城堡同步顯示當期段考目標。
  2. **科學家右側「問問史迪奇」＋ 日式 Q 版互動動畫**：原「🤖 史迪奇陪讀」改為內嵌輕量日式 Q 版大眼史迪奇 SVG＋「問問史迪奇」防截斷膠囊鈕（`white-space: nowrap; flex-shrink: 0;`），具備耳朵微擺、輕快呼吸與點擊彈跳回饋（尊重 `prefers-reduced-motion`），360px 窄螢幕餘裕 50px 不裁切；並對齊跳轉 `../stitch-gemini-3d/` / `https://xiangyangcheng.github.io/stitch-gemini-3d/`。
  3. **國二生活情境題庫（第 3～4 冊）＋ 英文語音朗讀優先 (`Listening-First`)**：內建 5 科 25 題台灣國中生生活情境題（含高誘答選項、`scenario`/`feynman`/`tip`/`mnemonic`），並透過 `enrichQuestionFeedback()` 向下相容舊雲端題庫絕不出現空白或 `undefined`；英文題預設隱藏文字改由 `window.speechSynthesis`（`en-US`、`0.95x`、附「🔊 重聽朗讀限 2 次」與「🐢 慢速 0.8x」）出題，切題與離頁自動 `speechSynthesis.cancel()` 釋放資源。
  4. **One-by-One 三層費曼錯題逐題解析**：批改後以「第 N / 總錯題數 題」搭配進度指示燈與上一題／下一題大按鈕聚焦檢討，背面呈現「① 費曼白話講解（英文題含逐字稿＋重聽）＋ ② 考場秒殺技巧與押韻口訣 ＋ ③ 一鍵帶題問史迪奇與 Gemini」。
- **待辦**：於外層 Termux 執行檢核與推送 `jh-cap-exam` 至 GitHub Pages。

## 2026-12-16（第三輪）：作答草稿、精準批改、交卷即時通知與 21:00 未交卷前後台雙端監控實作
- **已更新／新建檔案**：
  - `index.html`：前台深層邏輯全面加固（完整保留手機 100dvh 零上下滑動、SVG S 型互動地圖與平板雙欄 HUD）。
  - `backend/Code.gs`：Google Apps Script 後台接收與每日 21:00 排程監控腳本。
  - `backend/README_GAS.md`：3 分鐘 GAS 貼上部署與觸發器安裝教學。
- **前台加固清單**：
  1. **即時草稿暫存 (`localStorage['jh_cap_draft_v1']`)**：含台北日期 `dateKey`，作答每步即時暫存、重新整理自動恢復作答、跨日自動清空舊草稿；並附「← 暫存回地圖」鈕。
  2. **防連點與唯一編號**：導入 `isSubmitting` 鎖定與唯一 `submissionId`。
  3. **精準批改引擎 `gradeQuiz()`**：透過 `normalizeAnswerKey()` 統一正規化 `trim().toUpperCase()`，支援 `A/B/C/D`、數字索引與選項文字對應，計算總分、答對率、各科／單元弱點統計，同步寫入 `localStorage['jh_cap_progress_v1']`（供史迪奇聊天室無縫接續）。
  4. **錯題分析與 3D 翻轉費曼卡**：依科目／單元產出弱點標籤摘要＋自適應高度 3D 翻轉錯題卡與同視窗史迪奇特訓跳轉鈕。
  5. **交卷立即通知 (`notifyBackend('EXAM_SUBMITTED', payload)`) 與離線補發佇列 (`localStorage['jh_cap_outbox_v1']`)**：10 秒逾時保護；成功寫入 `localStorage['jh_cap_submitted_' + todayStr]` 並顯示 `✅ 成績已即時通知後台`，失敗／離線自動入佇列並於載入與 `online` 事件自動補發（顯示 `⏳ 離線暫存，連網自動補發`；未設後台網址顯示 `💾 本機已存檔／待設定後台網址`）。
  6. **前端 21:00 未交卷輔助偵測**：頁面載入與每分鐘檢查台灣時間（`Asia/Taipei`），滿 `21:00` 未交卷時顯示提醒 `⏰ 已超過 21:00，請盡快完成今日會考挑戰！` 並冪等發送 `OVERDUE_2100_ALERT`（記錄 `jh_cap_overdue_sent_YYYY-MM-DD`）。
- **後台 GAS (`backend/Code.gs`)**：實作 `doGet`、`doPost`（處理 `EXAM_SUBMITTED` 依 `submissionId` 去重寫表＋立即 `MailApp.sendEmail` 通知管理者，與 `OVERDUE_2100_ALERT` 每日冪等防重寄）、`checkDailySubmissionAt2100()` 與 `setupDaily2100Trigger()`。
- **待辦**：於外層 Termux 執行靜態驗證並推送 `jh-cap-exam` 至 GitHub Pages；依 `backend/README_GAS.md` 貼上 `Code.gs` 至 GAS 並執行一次 `setupDaily2100Trigger()`。

## 2026-12-16（第二輪）：手機版（< 768px）單屏零上下滑動 ＋ SVG S 型互動闖關地圖精準改版
- **已更新檔案**：`index.html`（無破壞性保留所有題庫邏輯、2027-01-14 倒數、9 位科學家 SVG、四季主題、75+ 錯題圖表、自適應 3D 翻轉卡、平板橫式雙欄 HUD 與後台逾時／離線快取防呆）。
- **6 項手機改版實作完成**：
  1. **首頁鎖定單屏（Zero Vertical Scroll）**：`@media (max-width: 767px)` 下鎖定 `html, body` 與 `main.app-shell` 為 `height: 100dvh; max-height: 100dvh; overflow: hidden;`；僅在 `body.mode-quiz` / `body.mode-result` 開啟 `.hud-right` 內部安全滾動。
  2. **移除頂部紫色標題橫幅**：完全移除「闖關挑戰・國中會考」與副標 `<header>`，釋放頂部空間。
  3. **史迪奇陪讀移入科學家同列**：將「🤖 史迪奇陪讀」按鈕移至「居禮夫人」「化學」同一列右側（`margin-left: auto`），共用 `.scientist-field, .stitch-inline-btn` 字級（`11.5px` 手機／`12px` 桌機）、內距與膠囊高度，絕不撐高科學家卡片。
  4. **倒數卡直接置頂緊湊化**：倒數卡頂至最上方，將「第三次考試日期」與「☁️ 雲端同步／⚡ 離線快取」膠囊合併至單行 `.countdown-subrow`。
  5. **真實 SVG S 型蜿蜒路徑 ＋ 互動主角姿態 ＋ 跑馬燈修裁切**：以輕量 SVG 貝茲 S 型蜿蜒路徑＋3D 圓形浮島節點取代直列卡片，主角站在目前關卡上方具左右微擺與跳躍呼吸姿態（點擊關卡觸發節點彈跳＋主角揮手跳躍並自動恢復呼吸＋浮動 Toast，完整支援 `prefers-reduced-motion`）；修復名言跑馬燈左右圓框裁切改採柔邊漸隱。
  6. **全首頁緊湊縮放約 10%**：整體縮減字級、內距與 `gap: 7px`，靜態驗算 `360x800` 與 `390x844` 單屏高度（固定卡片＋間距約 `338px`，剩餘彈性地圖區 `462px` / `506px` 以 `preserveAspectRatio="xMidYMid meet"` 自適應）完全零溢出。
- **待辦**：於外層 Termux 執行 `git add index.html PROGRESS.md && git commit && git pull --rebase && git push origin main` 推送至 GitHub Pages。

## 2026-12-16（第一輪）：全鏈路輕量 3D 互動、平板／手機零溢出與史迪奇跨站接軌升級
- **已更新檔案**：`index.html`（單檔零外部重型 CDN 依賴，保留原有 2027-01-14 第三次模擬考倒數、9 位科學家 SVG 與每日名言、四季主題與 75+ 錯題圖表懶載入）。
- **前台升級**：
  1. 「今日地圖」升級為純 CSS 3D（`perspective` / `preserve-3d` + GPU `transform`/`opacity`）立體浮島 S 型階梯路徑與終點城堡，觸控環境零 `touchmove`/`pointermove` 抖動、點擊浮島提供 3D 彈跳回饋與過關彩帶粒子；僅桌面精準游標啟用微幅游標視差，完整支援 `prefers-reduced-motion`。
  2. 「錯題解析／費曼講解」升級為 CSS Grid 疊層自適應高度 3D 翻轉記憶卡（`display: grid; > * { grid-area: 1 / 1; }`），背面內建白話費曼重點與「🚀 帶這題去找史迪奇與 Gemini 陪我特訓」立體按鈕。
  3. 平板橫式（`768px~1280px` landscape）自動切換 45% 左側常駐 3D 地圖 ＋ 55% 右側操作區雙欄 HUD；平板直式採置中寬版流；手機直式（`360px~430px`）單欄零水平捲軸且全站觸控熱區 `>= 48px`。
  4. 雙向無縫串接「史迪奇 × Gemini 3D 互動聊天室」（同網域優先 `../stitch-gemini-3d/`、退回 `https://xiangyangcheng.github.io/stitch-gemini-3d/`），同視窗帶題跳轉（`?mode=feynman&subject=...&topic=...&q=...&wrong=...&ans=...`），同步寫入 `localStorage['jh_cap_progress_v1']`，並於頂部加入 48px「🤖 史迪奇陪讀室」快捷鈕。
- **後台同步端除錯與防呆（本倉庫無 `admin.html` / `.gs` 檔）**：
  1. 加入 `AbortController` 請求逾時中止（GET 10s / POST 15s）與 `localStorage['jh-cap-daily-cache-v1']` 離線題庫降級快取＋離線批改顯示，避免斷網白屏當機。
  2. 加入 `request_id` 冪等防重複提交與 `quiz.submitting` 防連點鎖定。
  3. 加入 `normalizeQuestion()` 過濾空白列、修剪空白並對齊 `id`/`subject`/`topic`/`question`/`options`/`answer`/`explanation`/`feynman` 欄位契約。
- **待辦**：於外層終端機完成 `git add . && git commit && git push origin main` 並於實機驗證 GitHub Pages 線上版。
