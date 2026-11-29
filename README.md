<p align="center">
  <img src="build/yumeframe.png" width="128" height="128" alt="YumeFrame Logo" />
</p>

<h1 align="center">YumeFrame</h1>

<p align="center">
  <strong>Spatial Storyboard & Script Canvas for AI Video Pre-Production</strong><br />
  面向 AI 影片前製的二次元視覺化分鏡與劇本無限畫布
</p>

<p align="center">
  <img src="docs/preview-sakura.png" alt="YumeFrame Sakura Theme" width="49%" />
  <img src="docs/preview-starlight.png" alt="YumeFrame Starlight Theme" width="49%" />
</p>

---

## 1. 問題定義與空間建模哲學

在以生成式影像與影片模型（如 Veo、Sora、Kling、Google Flow 等）為核心的創作流程中，傳統工具存在兩個結構性斷裂：

1. **檔案總管與文字編輯器分離**：劇本、提示詞（Prompt）與多輪生成出來的候選圖片／影片片段散落在不同視窗，創作者無法在同一視野中核對「劇本意圖」與「實際生成畫面」之間的一致性。
2. **線性時間軸不適合前製探索**：剪輯軟體（NLE）強制單一時間線，難以平行擺放同一個鏡頭的多個抽卡版本、角色參考圖、運鏡備註與分支敘事結構。

**YumeFrame** 採用與 Obsidian Canvas 同源的**二維無限空間畫布 + 有向圖（DAG）拓撲模型**，刻意剝離所有冗餘面板、內嵌生成呼叫與重型轉碼流程，將軟體收斂為一個專注於「**邏輯化組織劇本、提示詞與已生成畫面**」的純粹桌面工作空間。

---

## 2. 核心領域模型與狀態機

畫布上的所有視覺元素歸約為四種正交節點原語（Primitives）與一種有向語意邊（Directed Edge）：

| 元素類型 | 識別碼 | 語意定位 | 核心欄位與行為 |
| :--- | :--- | :--- | :--- |
| **文字卡** | `text` | 總劇本、對白、世界觀與靈感筆記 | 雙擊畫布空白處即建即打；支援標題、多行正文與一鍵複製全文。 |
| **分鏡鏡頭卡** | `shot` | 劇本與畫面的結構化對照單元 | 整合鏡號（`S01`）、名稱、預估時長、進度狀態、媒體拖放槽、劇本敘述與可折疊 Prompt 複製列。 |
| **畫面卡** | `media` | 獨立影片或圖片視覺素材 | 支援自系統檔案總管拖入或剪貼簿貼上；全域可拖移、行內播放、雙擊全螢幕燈箱與單行註解。 |
| **場次分組框** | `group` | 幕（Act）或場景（Scene）邏輯邊界 | 空間包圍卡片形成邏輯場次；拖動框體連動框內卡片，並支援單一場次自動排整。 |
| **語意連線** | `labeled` | 敘事順序與生成派生關係 | 四向自由路由（`top` / `right` / `bottom` / `left`）；支援自訂關係標籤（如 `拆鏡`、`接續鏡頭`、`備選`）、色票與虛線樣式。 |

### 鏡頭生命週期狀態機

每張 `shot` 卡片內建四階段循環狀態機，使分鏡大綱得以即時統計整部企劃的完成率：

```mermaid
stateDiagram-v2
    [*] --> idea: 新增空白鏡頭卡
    idea --> pending: 撰寫完劇本與 Prompt
    pending --> generated: 拖入生成影片或圖片（自動推進）
    idea --> generated: 直接拖入畫面素材（自動推進）
    generated --> final: 人工確認定稿
    final --> idea: 點擊狀態標籤重置迭代
```

狀態推進規則在拖入畫面素材時自動觸發：若原狀態為 `idea` 或 `pending`，系統自動升級為 `generated`；若已為 `generated` 或 `final`，則保留創作者既有標記，避免覆寫人工審核結果。

---

## 3. 系統架構與程序邊界

YumeFrame 基於 **Electron + React 19 + TypeScript + Zustand + `@xyflow/react`** 建構，嚴格隔離渲染層（Renderer）與系統 I/O 層（Main Process）：

```mermaid
flowchart LR
    subgraph Renderer["Renderer Process (React 19 + Zustand)"]
        Canvas["Infinite Canvas (@xyflow/react v13)"]
        Cards["Card Primitives (Text / Shot / Media / Group)"]
        Hud["Floating Glass HUD & Collapsible Outline"]
        Store["State Store + 40-Step Undo/Redo Stack"]
    end

    subgraph Preload["Preload Bridge (contextIsolation: true)"]
        Api["window.yume (Typed IPC Surface)"]
    end

    subgraph Main["Main Process (Node.js / Electron)"]
        IPC["IPC Handlers"]
        BoardStore["BoardStore (Atomic JSON + Asset Isolation)"]
        Proto["yume-media:// Protocol (HTTP 206 Range Streaming)"]
        Migrator["Non-Destructive Legacy Migrator"]
    end

    Disk[("Local Storage (~/.config/YumeFrame/yumeframe/boards/)")]

    Canvas <--> Store
    Cards <--> Store
    Hud <--> Store
    Store -- IPC Invoke --> Api --> IPC
    IPC --> BoardStore --> Disk
    Migrator -. First-Launch Copy .-> Disk
    Cards -- Video / Image URL --> Proto --> Disk
```

### 安全與媒體串流設計

- **零 Node 暴露**：Renderer 啟用 `contextIsolation: true`，僅透過 `src/preload/index.ts` 暴露強型別的 `window.yume` 介面。
- **自訂串流協定 `yume-media://`**：本機高碼率影片（`.mp4` / `.mov` / `.webm` / `.mkv`）若直接透過檔案讀取容易導致時間軸無法隨機跳轉。主程序於 `src/main/index.ts` 實作支援標準 `Range: bytes=start-end` 標頭的 `206 Partial Content` 串流回應，確保多支高畫質影片卡片在同一畫布上仍能即時拖曳進度條。

---

## 4. 關鍵演算法與工程不變量

### 4.1 空間包含判定與非鎖定群組連動

與傳統節點圖強制建立嚴格 Parent-Child 樹狀約束（導致卡片拖不出分組框）不同，YumeFrame 在 `src/shared/layout.ts` 採用**動態幾何中心包含判定**：

```text
isInsideGroup(card, group) <=>
  card.type != 'group'
  AND group.x <= card.x + card.width / 2  <= group.x + group.width
  AND group.y <= card.y + card.height / 2 <= group.y + group.height
```

- **拖動場次框時**：於 `onNodeDragStart` 擷取所有滿足 `isInsideGroup` 的卡片初始座標快照，於 `onNodeDrag` 即時疊加位移向量 `(dx, dy)`，實現整組無延遲連動。
- **拖動單張卡片時**：卡片不受硬性父層裁剪束縛，可隨時拖出舊場次並移入新場次，釋放滑鼠後大綱結構立即重新收斂。

### 4.2 拓撲分層與確定性分鏡排整

劇本大綱（`computeOutline`）與自動排整（`autoArrangeNodes`）共用 `computeLayers` 拓撲分層核心（Kahn 演算法變體）：

1. **群集切分**：依空間包含關係將卡片劃分至各 `group` 場次；未落入任何分組框的卡片歸入獨立自由群集。
2. **有向層級推導**：對群集內部連線計算入度（in-degree），以入度為 0 的節點作為第 `0` 層起點，沿邊鬆弛更新目標層級 `layer[v] = max(layer[v], layer[u] + 1)`。若創作者建立循環參考邊（cycle），未收斂節點自動回退至原始 X 座標投影層級，保證演算法必然終止且不遺失節點。
3. **三級確定性排序**：大綱顯示與同層縱向排列遵守嚴格字典序：
   `1. 拓撲層級 (layer)` -> `2. 鏡號自然數序 (S01 < S02 < S10)` -> `3. 視覺座標 (Y, X)`。
4. **外框自適應貼齊**：排整完群集內卡片後，系統依欄位最大寬高重新計算群集外接矩形並加上固定內距（`padX = 36`, `padTop = 70`, `padBottom = 36`），自動調整場次分組框尺寸。所有排整操作在執行前均寫入 Undo 歷史堆疊，可透過 `Ctrl+Z` 單鍵撤銷。

### 4.3 影片卡片全域拖移與手勢消歧義

HTML5 原生 `<video controls>` 會攔截整個影片區域的指標事件，導致使用者在畫布中難以移動影片卡片。YumeFrame 在 `src/renderer/src/components/CanvasCards.tsx` 實作自訂 `DraggableVideo` 控制層，將操作語意以幾何位移閾值明確解耦：

- **位移距離 >= 5px**：視為畫布卡片拖移手勢，整張影片與圖片畫面（不含 `nodrag`）直接驅動 React Flow 節點位移。
- **位移距離 < 5px（原地輕點）**：觸發影片播放／暫停切換。
- **雙擊畫面**：開啟無干擾全螢幕燈箱（`MediaLightbox`）檢視細節。
- **底部 28px 懸浮控制條**：僅在此細長區域套用 `nodrag` 與事件阻斷，供精準拖曳時間軸與切換靜音。

### 4.4 原子化持久化、資產隔離與 Obsidian 互通

- **原子寫入不變量**：任何畫布編輯經 350ms 防抖後，由 `BoardStore.saveBoard` 先寫入 `board.json.tmp` 再執行 POSIX `rename` 覆蓋 `board.json`，防止異常中斷導致專案檔截斷損毀。
- **素材自包含隔離**：從本機拖入或由剪貼簿貼上的圖片與影片，皆透過自動去重命名複製至該畫布專屬的 `boards/<boardId>/media/` 目錄。即使原始下載目錄（如 `~/Downloads`）被清空，畫布內的素材依然完整可讀。
- **Obsidian Canvas 格式匯出**：內建 `boardToObsidianCanvas` 轉換器，將四類卡片、柔色編號與四向連線精確映射為標準 `.canvas` JSON，確保資料零鎖定。

---

## 5. 二次元雙主題視覺系統

視覺語彙延續輕量化二次元設計規範，捨棄粗重純黑外框與多餘圖示干擾，全站使用 1.7px 統一線寬之自製向量圖示，並將 CJK 標題字重校準至俐落的 `500`：

| 設計變數 | 櫻霧輕透 (`sakura`) | 星夜琉璃 (`starlight`) | 用途 |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#fdf7fa` | `#151322` | 無限畫布底色 |
| `--bg-card` | `#ffffff` | `#211d35` | 預設卡片表面 |
| `--border` | `#eed2e1` | `#362f54` | 卡片與懸浮膠囊細邊框 |
| `--accent-pink` | `#ec4899` | `#f472b6` | 選取焦點、主要行動按鈕與連線高亮 |
| `--accent-lilac` | `#9333ea` | `#a78bfa` | 輔助分層強調色 |
| `--text-primary` | `#2e2236` | `#f4effb` | 主正文與劇本文字 |

---

## 6. 操作指南與快捷鍵

| 操作方式 | 行為說明 |
| :--- | :--- |
| **左鍵拖曳空白處** | 平移無限畫布 |
| **滾輪縮放** | 以游標為中心縮放畫布（`18%` 至 `240%`） |
| **Shift + 左鍵拖曳** | 框選多張卡片進行批次移動或刪除（自動穿透場次分組框，不誤選場次框） |
| **左上角畫布切換區滾動滾輪** | 依自然數序快速切換上一張／下一張畫布 |
| **點擊鏡頭卡 Prompt 區** | 於畫面中央浮出大型編輯框檢視、修改與一鍵複製完整 Prompt |
| **場次框「橫排」／「整理」** | 一鍵單列橫向對齊框內卡片，或依連線拓撲自動排整 |
| **雙擊畫布空白處** | 立即在游標位置建立文字卡並自動聚焦打字 |
| **右鍵畫布空白處** | 開啟快捷建立選單（文字卡／鏡頭卡／場次框／匯入／排整） |
| **拖放檔案至畫布或鏡頭卡** | 直接匯入影片或圖片；拖入鏡頭卡會自動更新狀態 |
| **`Ctrl + V`** | 將剪貼簿中的截圖或文字直接貼上為畫布卡片 |
| **按住卡片畫面任意處拖曳** | 自由移動圖片卡、影片卡、文字卡或分組框 |
| **雙擊圖片或影片** | 開啟全螢幕燈箱檢視（`Esc` 關閉） |
| **點選連線** | 編輯連線關係標籤、更換色票、切換虛線或刪除 |
| **`Ctrl + Z` / `Ctrl + Y`** | 復原／重做（支援 40 步完整快照） |
| **`Delete` / `Backspace`** | 刪除已選取之卡片或連線 |

---

## 7. 安裝、選單註冊與開發指令

### 環境需求

- Node.js 22+
- Linux 桌面環境（推薦 XDG / KDE Plasma / GNOME；跨平台 Electron 架構亦可於其他系統運行）
- 選用：Python 3 + PySide6（僅在執行 `install-desktop.sh` 縮放 256px 圖示時使用；若未安裝會自動回退直接使用 512px 原圖）

### 安裝與啟動（免打包直啟）

```bash
git clone https://github.com/vaiorett/YumeFrame.git
cd YumeFrame
npm install
npm run build
./install-desktop.sh
```

執行 `./install-desktop.sh` 後，會將 512px／256px 圓角圖示安裝至 `~/.local/share/icons/hicolor/`，並在 `~/.local/share/applications/yumeframe.desktop` 建立系統選單項目。之後可直接於系統應用程式選單搜尋 **YumeFrame** 點擊開啟，或於終端機執行：

```bash
./run.sh
```

### 開發與自動化驗證

```bash
npm run dev        # 啟動 Electron 熱重載開發模式
npm run typecheck  # 執行主程序、Preload 與前端嚴格 TypeScript 檢查
npm test           # 執行 Vitest 測試（拓撲排整、大綱、持久化、素材匯入與遷移）
npm run build      # 編譯產出 out/main、out/preload 與 out/renderer
```

---

## 8. 專案目錄結構

```text
.
├── build/
│   └── yumeframe.png                  # 512x512 應用程式主圖示
├── docs/
│   ├── preview-sakura.png             # 櫻霧輕透主題實機截圖
│   └── preview-starlight.png          # 星夜琉璃主題實機截圖
├── src/
│   ├── shared/
│   │   ├── types.ts                   # 跨程序共用領域型別與 IPC 契約
│   │   └── layout.ts                  # 空間包含、Kahn 拓撲分層、自動排整與 Obsidian 轉換
│   ├── main/
│   │   ├── index.ts                   # Electron 主程序、yume-media:// 串流協定與 IPC 註冊
│   │   └── boardStore.ts              # 原子存檔、素材隔離複製與舊版資料無損遷移
│   ├── preload/
│   │   ├── index.ts                   # contextBridge 安全橋接層
│   │   └── index.d.ts                 # window.yume 全域型別宣告
│   └── renderer/
│       ├── index.html
│       └── src/
│           ├── App.tsx                # 無限畫布主視圖、手勢與貼上監聽
│           ├── store.ts               # Zustand 狀態樹、防抖存檔、群組連動與 Undo/Redo
│           ├── styles.css             # 櫻霧／星夜雙主題 CSS 設計系統
│           ├── assets/
│           │   └── yumeframe-icon.png # 介面頂部膠囊用 128x128 圖示
│           └── components/
│               ├── CanvasCards.tsx    # 四類卡片原語與 DraggableVideo 手勢播放器
│               ├── LabeledEdge.tsx    # 自訂語意箭頭與行內標籤工具列
│               ├── Overlays.tsx       # 懸浮玻璃 HUD、畫布切換、大綱抽屜、右鍵選單與燈箱
│               └── Icons.tsx          # 1.7px 統一線寬向量圖示組
├── tests/
│   └── canvas.test.ts                 # 邏輯演算法與持久化自動化測試
├── run.sh                             # 無終端直啟腳本
├── install-desktop.sh                 # XDG 應用程式選單與圖示安裝腳本
└── LICENSE                            # MIT License
```

---

## License

MIT License. See [LICENSE](LICENSE) for details.
