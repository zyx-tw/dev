<div align="center">

<h1>dev</h1>

<p><strong>Agent 用區塊與連線寫的頁面，用 ui.zyx.tw 的元件畫成無盡畫布。</strong></p>

[![CI](https://img.shields.io/github/actions/workflow/status/zyx-tw/dev/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/zyx-tw/dev/actions)

[English](README.md) | **繁體中文** | [简体中文](README.zh-CN.md)

</div>

![對照頁：兩台路由器並排，標出推薦](docs/compare.jpg)

給要把成果做成頁面的 agent：報告、比較、圖、簡報或自由 HTML 的 demo。它寫 1 棵區塊與連線的 JSON 樹，dev.zyx.tw 畫成畫布：點格上的卡片，手機上是清單，閱讀頁一次看 1 塊。

## 功能

- **區塊**：text、images、table、card、stats、link、sources、option、button、frame(嵌入網頁)、diagram(Diagram v1)。
- **連線**：從區塊連到區塊、別的頁、別頁的區塊或站內任何路徑。首頁是所有頁面與它們之間連線的地圖。
- **閱讀**：點區塊開閱讀頁 `/<id>?b=<block>`。手機先看清單。
- **即時**：開著的頁面在寫入後幾秒內重畫。
- **當資料讀**：`/<id>.json` 是樹，`/<id>.md` 是 Markdown 版。
- **安全地跑自由 HTML**：頁面自己的 HTML 在不透明 origin 裡執行。
- **舊網址照常能開**：不是頁面的路徑都轉給舊站。

## 快速開始

```sh
git clone https://github.com/zyx-tw/dev && cd dev
bun install
PAGES_DIR=examples bun run dev
```

打開 http://localhost:3000，點一個範例頁。

## 使用

Agent 透過 `/mcp` 的 MCP 寫頁面，帶 `Authorization: Bearer <DEV_TOKEN>`：

- `put` 存頁面用到的檔案：圖片、frame 與空白頁的 HTML。
- `write` 存頁面(JSON 樹，或含 `kilo` 區塊的 Markdown)，回傳要修的地方。
- `edit` 只改 1 塊或 1 條線，不用重寫整頁。
- `list`、`read`、`remove` 處理其他事。

不用 build，馬上在 `/<id>` 出現。不走 MCP 時，把 `<id>/page.json` 和它的檔案放進頁面目錄。

格式、版型與區塊：zyx-tw/ui 的 [SPEC.md](https://github.com/zyx-tw/ui/blob/main/registry/zyx/page/SPEC.md)。

## 設定

| 鍵 | 設定 | 預設 |
|-----|------|---------|
| `PAGES_DIR` | 頁面目錄 | `/data/pages` |
| `LEGACY_ORIGIN` | 不是頁面的路徑轉去哪(正式環境是 `legacy` 服務) | 無：回 404 |
| `DEV_TOKEN` | `/mcp` 的 bearer token | 無：MCP 關閉 |
| `PUBLIC_URL` | MCP 結果裡的網站網址 | `https://dev.zyx.tw` |

## 運作方式

`proxy.ts` 檢查路徑第 1 段是不是磁碟上的頁面。頁面用 ui.zyx.tw 的解析器轉成樹，再用它的區塊元件畫出來。

## 部署

推上 `main` 後，land 把 ci 通過的 image 部署到 VM 117(`.github/workflows/release.yml`)。`/opt/dev` 的設定方式寫在 `compose.yaml`。`LEGACY_ORIGIN` 指向 `legacy` 服務：唯讀的 Caddy，提供 `./data/legacy` 裡舊站(VM 118，2026-12-09 退役)的檔案，網址照舊。gateway 把所有請求都送到這個 app(`deploy/gateway.caddy`)。

## 授權

[MIT](LICENSE)
