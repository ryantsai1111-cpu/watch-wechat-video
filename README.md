# watch-wechat-video

讓 Claude 看完影片並整理重點的 [Agent Skill](https://code.claude.com/docs/en/skills)。從微信視頻號開始，現在也支援其他網站和本機檔案。
A Claude skill that watches videos (WeChat Channels, YouTube, other sites, local files) and summarises them.

貼上一個或多個影片連結，說「幫我看這個影片」即可。

## 運作方式

1. **現成文字優先**：網站有提供逐字稿就直接讀。
2. **讀畫面字幕**：在你的 Chrome 開新分頁，掃描字幕區，每句留一張，由 Claude 逐頁讀完並檢查遺漏。白字、黑字、彩色字都能抓。
3. **聽聲音**：沒有字幕時，把影片檔交給本機腳本，用 faster-whisper 轉成逐字稿。

線上影片只在分頁裡讀取，不會存檔。視頻號會透過騰訊元寶換成官方播放頁。

## 需求

- Claude Code 或 Claude 桌面版，加上已連線的 Claude in Chrome 擴充功能
- 處理本機檔案：Python 3.9+、ffmpeg；逐字稿另需 `pip install faster-whisper`

## 安裝

macOS / Linux / Git Bash：

```bash
git clone https://github.com/ryantsai1111-cpu/watch-wechat-video ~/.claude/skills/watch-wechat-video
```

Windows PowerShell：

```powershell
git clone https://github.com/ryantsai1111-cpu/watch-wechat-video "$env:USERPROFILE\.claude\skills\watch-wechat-video"
```

已經裝過就在該資料夾執行 `git pull`。

## 限制

- 看不了：DRM 保護（Netflix 等）、沒有權限的付費或私密影片、直播中的影片。
- 沒有字幕的線上影片只能看畫面，要聲音內容請提供影片檔或錄影。
- 已在真實頁面測過視頻號和 YouTube；其他平台尚未逐一實測。
- 依賴各網站目前的介面，改版後可能要調整。

## 測試

```bash
pip install playwright pillow && playwright install chromium
python tests/make_videos.py /tmp/vr [CJK 字型路徑]
python tests/test_reader.py /tmp/vr
```

## 使用須知

僅供個人觀看與整理。請尊重創作者的著作權，並遵守各平台的服務條款。本專案與騰訊、Google、Anthropic 無關。

## 致謝

用元寶解析分享連結的做法參考自
[Bearshineliu/wechat-channels-downloader](https://github.com/Bearshineliu/wechat-channels-downloader)（MIT）。

## 授權

[MIT](LICENSE)
