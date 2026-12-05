# 低碳採購試算：計算模組與資料

- `calculation.mjs`：碳路領航計算組 v4.0（AR6）交付的 JS 運算函式（material、transport、buildModel、summarize、solveWithGLPK），原檔未修改。
- `automotive.json`：同版本的唯一正式輸入（汽車零件材料子組件模擬案例，非裕隆真實資料；係數為 IPCC AR6 GWP100 公開代理值：材料為國際 EPD／產業平均（EF 3.1），運輸為 GLEC Framework v3.1 預設值）。
- 更新方式：計算組改版時，用新版的這兩個檔案直接覆蓋，再到 `decision.html` 確認 CP=0 與預設碳價的結果和計算組 `results/comparison.csv` 一致。
