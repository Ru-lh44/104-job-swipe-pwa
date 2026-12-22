# 104 職缺滑卡瀏覽工具（Mobile-first PWA）

依據已核准的需求規格書實作的個人專用 104 職缺滑卡工具，支援：
- **左右滑動卡片**：右滑收藏、左滑略過、點擊開啟 104 原始職缺網頁、復原上一張。
- **永久去重**：以 `jobNo` 為主鍵，收藏與略過的職缺重抓時不再出現。
- **歷史清單**：獨立「已收藏清單」（可取消收藏、防重寄匯出 Gmail）與「已略過紀錄」（可關鍵字篩選、救回收藏或移回待審）。
- **搜尋設定**：關鍵字、地區、經歷、薪資、更新日期、排序方式；手動觸發分頁抓取、不設上限、可中途停止。
- **安全防護**：全面 HTML 跳脫防 XSS、嚴格驗證 `https://*.104.com.tw` 網址、支援 `API_TOKEN` 驗證與請求間隔節流。
- **離線與展示模式**：未填入 Google Apps Script URL 時自動進入本機展示模式；連線後支援樂觀更新與斷線重試佇列。

---

## 專案結構

```text
104-job-swipe-pwa/
├── gas/
│   ├── Code.gs            # Google Apps Script 後端 API（Sheets 讀寫、分頁抓取、Gmail 匯出）
│   └── appsscript.json    # GAS 專案設定與 OAuth Scopes
├── public/
│   ├── index.html         # 手機優先 PWA 介面
│   ├── styles.css         # 滑卡互動動畫與響應式樣式
│   ├── app.js             # 手勢滑卡、狀態管理、離線佇列、展示模式與 API 串接
│   ├── manifest.json      # PWA 設定檔（可加入手機主畫面）
│   ├── sw.js              # Service Worker 靜態資源快取
│   └── icon.svg           # PWA 圖示
└── README.md
```

---

## 快速開始（本機預覽／展示模式）

在 `public/` 目錄啟動任意靜態伺服器即可於瀏覽器體驗：

```powershell
cd C:\Users\Home\.gemini\antigravity\scratch\104-job-swipe-pwa\public
python -m http.server 8080
```

開啟 `http://localhost:8080`（未填 GAS URL 時會自動啟用**展示模式**，可直接測試滑卡、復原、已收藏／已略過清單與匯出 Gmail 流程）。

---

## 部署後端（Google 試算表 + Apps Script + Gmail）

1. 建立一份新的 **Google 試算表**（工作表名稱不限，系統首次呼叫時會自動建立 `Jobs`、`SearchConfigs`、`ExportLogs`、`Settings` 四張分頁）。
2. 在試算表選單點選 **擴充功能 → Apps Script**。
3. 將 [gas/Code.gs](./gas/Code.gs) 的內容完整貼上並覆蓋 `Code.gs`，儲存。
4. （強烈建議）點選左側 **專案設定 → 指令碼屬性**，新增：
   - `API_TOKEN`：自訂一組高強度隨機字串，避免外部未授權請求存取。
5. 點選右上角 **部署 → 新增部署作業**：
   - 類型選擇 **網頁應用程式**
   - 執行身分：**我**
   - 誰可以存取：**任何人**（實際存取由 `API_TOKEN` 把關）
6. 首次部署需完成 Google 帳號授權（讀寫試算表、對外發出 HTTP 請求、寄送 Gmail）。
7. 複製產生的 **Web App URL（以 `/exec` 結尾）**。

---

## 部署前端 PWA 至手機

將 `public/` 資料夾免費部署到任一 HTTPS 靜態託管平台（如 **GitHub Pages**、**Cloudflare Pages** 或 **Vercel**）：
1. 用手機瀏覽器開啟部署網址。
2. 切換到「**搜尋設定**」分頁，填入：
   - **Gmail 收件地址**
   - **Apps Script Web App URL**
   - **API_TOKEN**
3. 按下「**儲存並連線**」，頂部標籤轉為綠色 `已連線 GAS` 即完成設定。
4. 將網頁「**加入主畫面**」（iOS Safari：分享 → 加入主畫面；Android Chrome：選單 → 安裝應用程式），即可像原生 App 一樣滑卡使用。
