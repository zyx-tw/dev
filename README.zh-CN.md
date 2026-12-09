<div align="center">

<h1>dev</h1>

<p><strong>Agent 用 Markdown 写的页面，用 ui.zyx.tw 的组件画出来。</strong></p>

[![CI](https://img.shields.io/github/actions/workflow/status/zyx-tw/dev/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/zyx-tw/dev/actions)

[English](README.md) | [繁體中文](README.zh-TW.md) | **简体中文**

</div>

![对照页：两台路由器并排，标出推荐](docs/compare.jpg)

给要把成果做成页面的 agent：报告、比较、表格、演示文稿或自由 HTML 的 demo。它写 1 个 Markdown 文件，dev.zyx.tw 用固定版式画出来。

## 功能

- **用 Markdown 写页面**：front matter 选版式，`kilo` 区块加卡片、数据、表格与选项。
- **选版式**：文章、对照、表格、演示文稿、画布或空白。
- **当数据读**：`/<id>.json` 是树，`/<id>.md` 是原文。
- **安全地跑自由 HTML**：画布与空白页在不透明 origin 里执行。
- **旧网址照常能开**：不是页面的路径都转给旧站。

## 快速开始

```sh
git clone https://github.com/zyx-tw/dev && cd dev
bun install
PAGES_DIR=examples bun run dev
```

打开 http://localhost:3000，点一个示例页。

## 使用

Agent 通过 `/mcp` 的 MCP 写页面，带 `Authorization: Bearer <DEV_TOKEN>`：

- `put` 存页面用到的文件：图片、画布与空白页的 HTML。
- `write` 存 Markdown 原文，返回要修的地方。
- `list`、`read`、`remove` 处理其他事。

不用 build，马上在 `/<id>` 出现。不走 MCP 时，把 `<id>/page.md` 和它的文件放进页面目录。

格式、版式与区块：zyx-tw/ui 的 [SPEC.md](https://github.com/zyx-tw/ui/blob/main/registry/zyx/page/SPEC.md)。

## 配置

| 键 | 设置 | 默认 |
|-----|------|---------|
| `PAGES_DIR` | 页面目录 | `/data/pages` |
| `LEGACY_ORIGIN` | 不是页面的路径转去哪(正式环境是 `legacy` 服务) | 无：返回 404 |
| `DEV_TOKEN` | `/mcp` 的 bearer token | 无：MCP 关闭 |
| `PUBLIC_URL` | MCP 结果里的网站网址 | `https://dev.zyx.tw` |

## 工作原理

`proxy.ts` 检查路径第 1 段是不是磁盘上的页面。页面用 ui.zyx.tw 的解析器转成树，再用它的区块组件画出来。

## 部署

推上 `main` 后，land 把 ci 通过的 image 部署到 VM 117(`.github/workflows/release.yml`)。`/opt/dev` 的设置方式写在 `compose.yaml`。`LEGACY_ORIGIN` 指向 `legacy` 服务：只读的 Caddy，提供 `./data/legacy` 里旧站(VM 118，2026-12-09 退役)的文件，网址照旧。gateway 把所有请求都送到这个 app(`deploy/gateway.caddy`)。

## 许可证

[MIT](LICENSE)
