# 天際 SkyGlow

預測哪裡、什麼時候能看到好看的日出、夕陽，之後延伸到遠眺、夜景與雲海。首發市場是台灣。

- 完整規劃書：[`docs/plan.html`](docs/plan.html)（線上版：https://claude.ai/artifact/4kxtecH3QpNBzWr4WWiQPx）
- Phase 0 預測看板：https://claude.ai/artifact/PuJ8Tb2CDbZmr55Ybf5qd8

## Phase 0 原型（`phase0/`）

用規則模型預測 10 個景點未來 5 天的日出夕陽好看程度。

- `spots.json`：景點清單（座標、海拔、看日出或夕陽）
- `predict.py`：從 Open-Meteo 抓 ECMWF IFS 0.25° 預報、ECMWF 系集（51 個成員）與 CAMS 空品資料，沿太陽方位 25–300 km 取樣低雲，算出分數、很美機率、色調與原因
- `dashboard/index.html`：預測看板頁面，會讀取同資料夾的 `data.json`

```bash
python3 phase0/predict.py phase0/dashboard   # 產生 phase0/dashboard/data.json
```

只用到 Python 標準函式庫，不需要安裝套件。每次執行也會把預測附加到 `phase0/history.jsonl`，之後拿來和實際回報對照。

### 評分公式（起始版）

```
Score = 100 × 光路 L × 畫布 C × 空氣 A × 本地遮蔽 B × 高度 H × 事件 E
```

細節見規劃書第 4 節。係數是起始假設，要用回報資料校正。
