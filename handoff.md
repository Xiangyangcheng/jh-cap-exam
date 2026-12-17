# jh-cap-exam 跨對話接續手冊（handoff.md）

- **專案路徑**：`/data/data/com.termux/files/home/jh-cap-exam`
- **Git 分支**：`main`（上次已推送基準提交：`608fd31`）
- **最後更新**：2026-12-17

---

## 一、下次接案啟動必做動作
1. 優先讀取本專案根目錄之 `AGENTS.md`（專案核心鐵律）與本檔 `handoff.md`。
2. 唯讀檢查目前未提交變更與檔案現況後，依「輕量委派（最多 2～3 個純唯讀子任務）→ 變更前確認 → 主 Agent 單線寫入 → 獨立審查關卡 → 使用者確認後單行 Git 推送 → 收工更新本檔」流程推進。

---

## 二、專案核心模組檔案清單

| 檔案路徑 | 職責說明 |
| :--- | :--- |
| `index.html` | 主單頁系統（國二段考倒數、S 型銀河路線圖、單行集點條 `#galaxy-reward-bar`、測驗計分與費曼解析、Web Audio `MarioAudioEngine` 含 8 世代／雙銀河短旋律） |
| `js/mario-evolution-data.js` | 8 大世代 3D 瑪利歐演進史常數表（1996～2021）、餘數循環純函式 `getEvolutionByStage(n)`、獨立集點儲存 `jh_g8_mario_evo_v1`、選項 A 里程碑規則與防重複機制 |
| `js/mario-stage-3d.js` | 零 `.glb` 輕量 Three.js 程式化 3D 關卡引擎（金黃問號方塊、紅磚城堡塔樓、旋轉金屬星星獎盃）、單一 WebGL Context 釋放與純 CSS 3D＋像素 SVG 無縫降級 |
| `js/mario-clear-overlay.js` | 嚴格 100 分（5/5）觸發之 10 秒過關演出（8 世代與第 5 點《銀河》／第 10 點《銀河 2》專屬畫面、單一低面數 WebGL＋CSS 3D/SVG 降級、倒數進度條、跳過鍵與完整資源釋放） |
| `tests/mario-stage-boundary-test.html` | 瀏覽器自動化邊界驗證頁（TC-01～TC-07：80 分不觸發、1～4 點推進、5/10 點雙銀河真實 10 秒關閉釋放與防重觸、8 世代第 1～9 關循環、多視口無跑版與零報錯） |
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
- **待使用者於小米平板 8 瀏覽器實機驗證與推送**（因前次對話終端機受限於 `bash: permission denied`，尚未執行實機瀏覽器測試與 Git 推送）：
  1. 本機啟動測試伺服器：`cd ~/jh-cap-exam && python3 -m http.server 8080`
  2. 以平板瀏覽器開啟 `http://127.0.0.1:8080/tests/mario-stage-boundary-test.html` 執行 TC-01～TC-07 確認全數 PASS，並實機檢視 `http://127.0.0.1:8080/` 觸控與流暢度。
  3. 確認無誤後執行單行 Git 提交與推送。

---

## 四、跨裝置接手與平板日常提醒
1. **「收工」自動交接**：每次任務告一段落或使用者說「收工」時，立即將最新進度、未提交狀態與下一步精簡回寫本檔（`handoff.md`），確保小米平板 8 與 4GB RAM 筆電無縫切換接手。
2. **平板 Termux 輕量原則**：維持單一 AGY 主視窗，避免同時開啟兩個以上 AGY 視窗或執行重度打包；視覺與 10 秒過關畫面請直接用平板瀏覽器實機預覽驗證觸控與流暢度。


---

## 五、規則升級紀錄
- **2026-12-17**：於 `AGENTS.md` 第 6 節追加「雙端協作七步鐵律（本地 AI ＋ 雲端 AI 通用）」（保留原第 1～5 節零刪除），統一本地 AGY／CLI 與雲端 AI 跨裝置接力流程。
