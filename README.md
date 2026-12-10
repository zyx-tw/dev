<div align="center">

<h1>dev</h1>

<p><strong>Pages an agent writes as blocks and lines, drawn as an endless canvas with ui.zyx.tw components.</strong></p>

[![CI](https://img.shields.io/github/actions/workflow/status/zyx-tw/dev/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/zyx-tw/dev/actions)

**English** | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md)

</div>

![A compare page: two routers side by side, the pick marked](docs/compare.jpg)

For an agent that shows its work as a page: a report, a comparison, a diagram, a deck or a free HTML demo. It writes one JSON tree of blocks and lines, and dev.zyx.tw draws it as a canvas: cards on a dot grid, a list on a phone, one block at a time on a reading page.

## Features

- **Blocks**: text, images, video, table, card, stats, link, sources, option, button, frame (a web page inside) and diagram (Diagram v1).
- **Lines**: from a block to a block, another page, a block on another page or any path on the site. The home page is the map of every page and the lines between them.
- **Read it**: click a block for its reading page, `/<id>?b=<block>`. A phone starts on the list.
- **Live**: an open page redraws within seconds of a write.
- **Read it as data**: `/<id>.json` is the tree, `/<id>.md` the page as Markdown.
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

- `put` stores the files a page uses: pictures, HTML for frames and blank pages.
- `write` stores the page, its tree as JSON (or Markdown with `kilo` blocks), and returns what to fix.
- `edit` changes one block or one line without writing the whole page.
- `list`, `read` and `remove` do the rest.

The page shows at `/<id>` at once, with no build. Without MCP, put `<id>/page.json` and its files in the page directory.

```json
{
  "v": 1,
  "title": "Router plan",
  "blocks": [
    { "id": "goal", "type": "text", "title": "Goal", "md": "One router for the room." },
    { "id": "cost", "type": "stats", "title": "Cost", "items": [{ "label": "Router", "value": "NT$4,200" }] }
  ],
  "edges": [{ "from": "goal", "to": "cost", "label": "costs" }]
}
```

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
