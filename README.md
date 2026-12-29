# Word Quest · 英文單字闖關

用 **Vue 3 (`<script setup lang="ts">`) + TypeScript + Tailwind CSS + Vite** 實作的英文單字選擇題闖關網頁，透過免費公開 API 動態出題，並內建本地持久化快取與離線保底。

## 功能特色

- **CEFR 難度分級**：`A1 → A2 → B1 → B2 → C1 → C2` 共 6 級，依 Datamuse 字頻動態篩選，初始為 `A1`。
- **連勝升級／連錯降級**：
  - 連續答對 **5 題**自動升級（顯示升級橫幅，連勝歸零；C2 滿 5 題顯示通關提示）。
  - 連續答錯 **2 題**自動降一級（A1 為最低級不降）。
  - 答錯時標示正確答案、顯示釋義與例句，按「下一題」繼續。
- **中文／英英解釋雙模式**：
  - 預設為「英文單字 + 4 個繁體中文選項」。
  - 可切換為英英解釋模式（解釋中的目標字會自動遮蔽為 `____`）。
  - 切換模式會清空預載佇列並鎖定狀態，避免升降級時混出另一種語言。
- **語音發音**：優先播放 Dictionary API 音檔，失敗或無音檔時自動退回瀏覽器 Web Speech API（`en-US`）。
- **省額度與離線保底**：
  - 背景 **Pre-fetching** 預載下一題；差 1 題升級／降級時同步預載目標等級。
  - `localStorage` 持久化快取（`dictCache`、`zhCache`、`wordLevel`、`dictMiss`），優先 0 請求組題，斷訊或額度耗盡時自動回收本地同語言字庫。
  - MyMemory 偵測到額度用盡（`quotaFinished` / `429`）會自動熔斷冷卻，不再重複消耗請求。
- **介面與操作**：支援暗色／亮色主題切換、手機 RWD（底部黏貼「下一題」按鈕、安全區域留白），電腦端支援快捷鍵 `1–4` 選答案、`Enter` 下一題。

## 快速開始

```bash
npm install
cp .env.example .env
npm run dev
```

建置與型別檢查：

```bash
npm run build
```

## 環境變數

於 `.env` 設定（可參考 `.env.example`）：

```env
VITE_MYMEMORY_EMAIL=you@example.com
```

- 選填。有填寫時，MyMemory 請求會帶上 `&de=` 參數，匿名上限從 **5,000 字元／天**提升至 **50,000 字元／天**。
- `.env` 已加入 `.gitignore`。注意 Vite 的 `VITE_*` 變數在 `npm run build` 時仍會打包進前端 JS，公開部署時請勿放敏感資訊。

## 動態出題 API 與額度

| API | 用途 | 免費額度 |
| --- | --- | --- |
| [Datamuse API](https://www.datamuse.com/api/) | 依字頻與詞性篩選同難度候選字 | 100,000 次／天 |
| [Free Dictionary API](https://dictionaryapi.dev/) | 取得單字詞性、音標、音檔、定義與例句 | 無官方硬性上限（fair use，過頻可能回 `429`） |
| [MyMemory API](https://mymemory.translated.net/doc/usagelimits.php) | 單字翻繁體中文 | 匿名 5,000／帶 email 50,000 字元／天 |

## 專案結構

```text
src/
├── api.ts                     # API 串接、重試、localStorage 快取、熔斷與出題邏輯
├── types.ts                   # CEFR 等級、單字與題目型別
├── App.vue                    # 主畫面與快捷鍵處理
├── components/
│   ├── OptionButton.vue       # 單題選項按鈕
│   └── LevelUpBanner.vue      # 升級／降級提示橫幅
└── composables/
    ├── useQuiz.ts             # 遊戲狀態、連勝／連錯、預載佇列
    ├── useSpeech.ts           # 音檔與 Web Speech API 發音
    └── useTheme.ts            # 暗色／亮色主題切換
```

## 常用調整

- 升級／降級題數：`src/composables/useQuiz.ts` 的 `STREAK_TO_LEVEL_UP`、`WRONG_TO_LEVEL_DOWN`。
- 各等級字頻區間：`src/api.ts` 的 `BANDS`。
- 清除本地快取或解除 MyMemory 熔斷：在瀏覽器 Console 執行 `localStorage.removeItem('zhBlockedUntil')` 或 `localStorage.clear()`。
