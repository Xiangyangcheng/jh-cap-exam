# jh-cap-exam 開發與維運進度 (PROGRESS.md)

## 2026-12-16：全鏈路輕量 3D 互動、平板／手機零溢出與史迪奇跨站接軌升級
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
