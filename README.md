# 天際 SkyGlow

預測哪裡、什麼時候能看到好看的日出、夕陽，之後延伸到遠眺、夜景與雲海。首發市場是台灣。

- 完整規劃書：[`docs/plan.html`](docs/plan.html)（線上版：https://claude.ai/artifact/4kxtecH3QpNBzWr4WWiQPx）
- Phase 0 預測看板：https://claude.ai/artifact/PuJ8Tb2CDbZmr55Ybf5qd8
- **網頁版 App（PWA）**：https://greathankyun.github.io/skyglow/
- **Android 安裝檔**：[Releases → android-latest](https://github.com/greathankyun/skyglow/releases/tag/android-latest) 下載 `SkyGlow.apk`

## App（`app/`）

Expo（React Native）專案，同一份程式碼產出 PWA 與 Android／iOS app。

單一頁總覽，不用切換分頁：

- **我的位置**：依目前位置在手機上直接向 Open-Meteo 取資料計算（`src/lib/model.ts`，與 `phase0/predict.py` 同一套規則），顯示下一個日出／夕陽和 5 天分數格
- **景點 5 天總覽**：10 個景點 × 5 天的分數矩陣（讀 GitHub Pages 上每 6 小時更新的 `data.json`），最上方標出今天夕陽與明天日出的最佳景點
- 點任一格跳出詳細：色調、機率、雲層、原因、光路低雲剖面、Google 地圖

```bash
cd app
npm install
npx expo start          # 手機裝 Expo Go 掃 QR code 即可預覽
npx expo export --platform web && node scripts/pwa.mjs   # 產生 PWA 到 app/dist
```

### 自動化（`.github/workflows/`）

- `pages.yml`：推到 main 或每 6 小時，建置 PWA、跑 `phase0/predict.py` 產生 `data.json`，部署到 GitHub Pages
- `android.yml`：app 程式有變動時打包 Android APK，發布到 `android-latest` release

iOS 版需要 Apple 開發者帳號（每年 US$99）才能上架；在那之前 iPhone 請用 Safari 開網頁版，按「分享 → 加入主畫面」。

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
