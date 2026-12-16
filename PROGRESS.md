# jh-cap-exam 開發與維運進度 (PROGRESS.md)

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
