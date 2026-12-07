# 從 ISO 14064 到 ISO 14083

一個給零基礎讀者的互動式科普網站：從企業熟悉的 ISO 14064-1 溫室氣體盤查出發，一步步理解 ISO 14083 如何量化貨運與客運運輸鏈的排放。

- 純靜態網頁（HTML / CSS / 原生 JS），無建置步驟、無追蹤、無資料庫
- 直接開啟 `index.html` 即可瀏覽；本 repo 以 GitHub Pages 發布

## 內容

| 展區 | 主題 |
|---|---|
| 00 | 參觀路線 |
| 01 | ISO 14064 系列 |
| 02 | ISO 14064-1 組織層級盤查 |
| 03 | 為什麼需要 ISO 14083 |
| 04 | ISO 14083 運輸鏈（可互動） |
| 05 | 術語翻譯區（四層說明） |
| 06 | 貨運案例與排放分配（可互動） |
| 07 | 自我檢測（本展題庫＋iPAS 淨零碳規劃管理師公告試題中與本展相關的題目）：展區內每次隨機抽 8 題；完整 60 題在 `quiz.html`，分成 A、B 卷各 30 題。題庫在 `assets/quiz-bank.js`，每題的 `p` 欄位決定收在哪張卷 |
| 08 | 參考資料與資料誠信說明 |
| 延伸 | 低碳採購試算（`decision.html`）：把材料與運輸排放放進採購決策，在瀏覽器內用 MILP 求解 |

## 資料來源

案例 A 數值取自 CLECAT（譯自 Umweltbundesamt）《Greenhouse gas emissions in the transport sector — Guide to ISO 14083》；案例 B 為教學假設。完整出處見網站展區 08。

本網站為教育用途，不構成正式盤查、查證或認證建議。本 repo 不包含 ISO 標準全文。

## 延伸展區：低碳採購試算（decision.html）

- 計算模組與資料來自碳路領航計算組 v4.2（AR6 GWP100，8 家模擬供應商含歐洲 3 家，材料與運輸碳價可分開設定）：`assets/calc/calculation.mjs`、`assets/calc/automotive.json`（原檔未改）。模擬資料，非任何公司真實資料。
- 求解器：`assets/vendor/glpk/glpk.js`（glpk.js 4.0.2，GPL-3.0，原檔未改，授權見同資料夾 LICENSE）。
- 這一頁用到 JavaScript 模組與 Web Worker，**必須用網址開啟**（GitHub Pages，或在資料夾執行 `python -m http.server` 後開 `http://localhost:8000/decision.html`）；直接點開檔案不會啟動試算台。首頁不受影響，仍可直接開啟。
- 計算組改版時，用新版 `calculation.mjs`、`automotive.json` 覆蓋後，確認碳價 0 與預設碳價（頁面從 `automotive.json` 的 `config.default_cp` 與 `config.default_cp_transport` 讀取，目前都是 1,900）的結果和計算組 `results/comparison.csv` 一致。
- 採購需求可自訂：每個品項的數量都能改，0 代表這次不買；基準與最佳解用同一份需求重算，排不出解時會指出是哪個品項卡在最小訂購量或產能。
- AI 白話解說（選用）：`assets/decision-ai.js` 連使用者自己設定的 OpenAI 相容 API（建議用團隊的 New API 閘道；也可直連本機的 Strata，預設 `http://127.0.0.1:8080/v1`，這時要在 Strata 設定 `cors_origins`）。請求預設帶 `chat_template_kwargs.enable_thinking=false` 關掉模型思考（伺服器回 400/422 就改回不帶）；思考內容不論在 `reasoning_content`／`reasoning` 欄位或夾在回覆裡，都不當成答案。只有按下「連線」才會呼叫本機位址；端點、模型與 API key 只存在該瀏覽器的 localStorage。
