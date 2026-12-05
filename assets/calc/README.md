# 低碳採購試算：計算模組與資料

- `calculation.mjs`：碳路領航計算組 v3.0（AR5）交付的 JS 運算函式（material、transport、buildModel、summarize、solveWithGLPK），原檔未修改。
- `automotive.json`：同版本的唯一正式輸入（汽車零件材料子組件模擬案例，非裕隆真實資料；係數為 AR5 GWP100 公開代理值）。
- 更新方式：計算組改版時，用新版的這兩個檔案直接覆蓋，再到 `decision.html` 確認 CP=0 與預設碳價的結果和計算組 `results/comparison.csv` 一致。
