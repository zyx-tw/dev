<div align="center">

<h1>dev</h1>

<p><strong>Pages an agent writes in Markdown, drawn with ui.zyx.tw components.</strong></p>

[![CI](https://img.shields.io/github/actions/workflow/status/zyx-tw/dev/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/zyx-tw/dev/actions)

**English** | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md)

</div>

![A compare page: two routers side by side, the pick marked](docs/compare.jpg)

For an agent that shows its work as a page: a report, a comparison, a table, a deck or a free HTML demo. It writes one Markdown file, and dev.zyx.tw draws it in a fixed layout.

## Features

- **Write a page in Markdown**: front matter picks the layout, `kilo` blocks add cards, stats, tables and options.
- **Pick a layout**: article, compare, table, deck, canvas or blank.
- **Read it as data**: `/<id>.json` is the tree, `/<id>.md` the source.
- **Run free HTML safely**: canvas and blank pages run from an opaque origin.
- **Keep old addresses**: every path that is not a page goes to the old site.

## Quick start

```sh
git clone https://github.com/zyx-tw/dev && cd dev
bun install
PAGES_DIR=examples bun run dev
```

Open http://localhost:3000 and pick an example page.

## Usage

An agent writes a page over MCP at `/mcp`, with `Authorization: Bearer <DEV_TOKEN>`:

- `put` stores the files a page uses: pictures, HTML for canvas and blank pages.
- `write` stores the Markdown source and returns what to fix.
- `list`, `read` and `remove` do the rest.

The page shows at `/<id>` at once, with no build. Without MCP, put `<id>/page.md` and its files in the page directory.

````md
---
v: 1
layout: compare
title: Router comparison
---
The AX3000 is the better buy.

```kilo
{ "type": "option", "name": "AX3000", "image": "ax3000.jpg", "pick": true }
```
````

The format, its layouts and its blocks: [SPEC.md](https://github.com/zyx-tw/ui/blob/main/registry/zyx/page/SPEC.md) in zyx-tw/ui.

## Configuration

| Key | Sets | Default |
|-----|------|---------|
| `PAGES_DIR` | The page directory | `/data/pages` |
| `LEGACY_ORIGIN` | Where paths that are not pages go (the `legacy` service in production) | none: they get 404 |
| `DEV_TOKEN` | The bearer token for `/mcp` | none: MCP is off |
| `PUBLIC_URL` | The site URL in MCP results | `https://dev.zyx.tw` |

## How it works

```mermaid
flowchart LR
  A[request] --> P[proxy.ts]
  P -->|a page| N[this app]
  P -->|anything else| L[old site]
  N --> D[(PAGES_DIR)]
```

`proxy.ts` checks whether the first path segment is a page on disk. A page is converted to a tree with the parser from ui.zyx.tw and drawn with its block components.

## For AI agents

Facts for coding agents and LLM tools. The rules for changing the code are in [AGENTS.md](AGENTS.md).

- **Summary**: A Next.js site that draws Markdown pages with kilo blocks and passes other paths to the old dev.zyx.tw.
- **Type**: web
- **Interfaces**: HTTP `https://dev.zyx.tw` (`/<id>`, `/<id>.json`, `/<id>.md`), MCP `dev` at `/mcp` (streamable HTTP, bearer token)
- **Install**: `bun install`
- **Run**: `PAGES_DIR=examples bun run dev`
- **Verify**: `curl -s localhost:3000/example-article.json`
- **Config**: `PAGES_DIR`, `LEGACY_ORIGIN`, `DEV_TOKEN`, `PUBLIC_URL`
- **Secrets**: `DEV_TOKEN`, in the service's `.env` on the host
- **Limits**: Every page is public; private pages are not built yet. An MCP request is 32 MiB at most.

## Development

```sh
bunx prettier --check "**/*.{ts,tsx}"
bun run lint
bun run typecheck
docker build -t ghcr.io/zyx-tw/dev:ci . && bash deploy/smoke.sh
```

## Deploy

A push to `main` ships the image ci passed to VM 117 through land (`.github/workflows/release.yml`); `deploy/carrel-start.sh` points the stack in `/opt/dev` at it. `compose.yaml` says how to set up `/opt/dev` once. `LEGACY_ORIGIN` points web at the `legacy` service, a read-only Caddy over `./data/legacy`: the files of the old site (VM 118, retired 2026-12-09), at the addresses it served. The gateway sends every request to this app (`deploy/gateway.caddy`).

## License

[MIT](LICENSE)
