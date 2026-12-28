# watch-wechat-video

讓 Claude 看完微信視頻號影片並整理重點的 [Agent Skill](https://code.claude.com/docs/en/skills)。
A Claude skill that watches WeChat Channels (视频号) videos from a share link and summarises them.

貼上 `https://weixin.qq.com/sph/...` 連結，說「幫我看這個影片」即可。

## 運作方式

1. 在你的 Chrome 開一個新分頁，透過騰訊元寶把分享連結換成官方網頁播放頁。
2. 擷取全片的代表畫面，確認有沒有簡報或圖表，並找出字幕位置。
3. 每 0.4 秒掃一次字幕帶，每句留一張，由 Claude 逐頁讀完並檢查遺漏。
4. 關閉分頁，回報結論與附時間碼的重點。

影片只留在分頁的記憶體裡，不會存檔，也不會傳到第三方解析網站。Claude 讀的是頁面截圖。

## 需求

- Claude Code 或 Claude 桌面版
- 已連線的 Claude in Chrome 擴充功能

## 安裝

macOS / Linux / Git Bash：

```bash
git clone https://github.com/ryantsai1111-cpu/watch-wechat-video ~/.claude/skills/watch-wechat-video
```

Windows PowerShell：

```powershell
git clone https://github.com/ryantsai1111-cpu/watch-wechat-video "$env:USERPROFILE\.claude\skills\watch-wechat-video"
```

## 限制

- 聽不到聲音。沒有燒錄字幕的影片只能看畫面。
- 依賴騰訊元寶目前的網頁介面，改版後可能失效；若要求登入，需自行登入。
- 只支援視頻號連結；私密、付費或已刪除的影片無法讀取。
- 目前只用少量影片實測過。

## 使用須知

僅供個人觀看與整理。請尊重創作者的著作權，並遵守微信與騰訊的服務條款。本專案與騰訊、Anthropic 無關。

## 致謝

用元寶解析分享連結的做法參考自
[Bearshineliu/wechat-channels-downloader](https://github.com/Bearshineliu/wechat-channels-downloader)（MIT）。

## 授權

[MIT](LICENSE)
