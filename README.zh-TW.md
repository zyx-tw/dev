<div align="center">

<h1>dev</h1>

<p><strong>Agent 用 Markdown 寫的頁面，用 ui.zyx.tw 的元件畫出來。</strong></p>

[![CI](https://img.shields.io/github/actions/workflow/status/zyx-tw/dev/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/zyx-tw/dev/actions)

[English](README.md) | **繁體中文** | [简体中文](README.zh-CN.md)

</div>

![對照頁：兩台路由器並排，標出推薦](docs/compare.jpg)

給要把成果做成頁面的 agent：報告、比較、表格、簡報或自由 HTML 的 demo。它寫 1 個 Markdown 檔，dev.zyx.tw 用固定版型畫出來。

## 功能

- **用 Markdown 寫頁面**：front matter 選版型，`kilo` 區塊加卡片、數據、表格與選項。
- **選版型**：文章、對照、表格、簡報、畫布或空白。
- **當資料讀**：`/<id>.json` 是樹，`/<id>.md` 是原文。
- **安全地跑自由 HTML**：畫布與空白頁在不透明 origin 裡執行。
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

- `put` 存頁面用到的檔案：圖片、畫布與空白頁的 HTML。
- `write` 存 Markdown 原文，回傳要修的地方。
- `list`、`read`、`remove` 處理其他事。

不用 build，馬上在 `/<id>` 出現。不走 MCP 時，把 `<id>/page.md` 和它的檔案放進頁面目錄。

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
