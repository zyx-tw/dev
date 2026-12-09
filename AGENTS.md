<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENTS.md

Rules for changing this repository.

## Layout

- `proxy.ts`: decides who answers a path. The home, `/healthz`, existing pages (`/<id>`, `/<id>.json`, `/<id>.md`, `/<id>/<file>`) and this build's `/_next/static` files are this app; every other path goes to the old site's files at `LEGACY_ORIGIN`.
- `app/[id]/page.tsx`: draws a page. Every layout but canvas and blank is a page canvas (`components/page-screen.tsx`): blocks as cards with the lines between them, a list on a phone, and one block's reading page at `/<id>?b=<block>`. An open page asks `/<id>.json` every 2.5 s (ETag, 304) and redraws after a write; a blank or canvas page (`components/live-frame.tsx`) also asks its HTML file and reloads the frame when a put replaces it, and any page drawn by the other renderer after a layout change asks the server to draw it again. `app/page.tsx` is the home map: one card per page that is not a draft, lines between pages (`lib/map.ts`).
- `app/[id]/[file]/route.ts` serves the tree, the source and the files stored with a page.
- `lib/pages.ts`: pages on disk, `<PAGES_DIR>/<id>/page.json` (the tree) or `page.md` (Markdown), plus their files. `lib/page/tree.ts` reads a JSON page. `lib/names.ts`: the id and file name rules and the picture rule.
- `lib/page/parse.ts`, `lib/page-place.ts`, `components/page-blocks.tsx` and `components/page-canvas.tsx` come from ui.zyx.tw (`@zyx/page-format`, `@zyx/page-blocks`, `@zyx/page-canvas`). Change them in zyx-tw/ui first, then copy them here.
- `app/mcp/route.ts` and `lib/mcp.ts`: the MCP tools (list, read, write, edit, put, remove) behind `DEV_TOKEN`. `lib/store.ts` is the only code that writes to `PAGES_DIR`; `lib/check.ts` says what a page should fix.
- A network map or architecture diagram is a `diagram` block holding a Diagram v1 spec; the runtime (`https://ui.zyx.tw/canvas/v1.js`) and its rules live in zyx-tw/ui (`registry/zyx/canvas/`). Older diagram pages are `canvas` pages whose HTML loads it, and keep working.
- `examples/`: one page per layout, the fixture of `deploy/smoke.sh`. Real pages live on the service, in its page directory.

## Rules

1. The page format is `registry/zyx/page/SPEC.md` in zyx-tw/ui. This app never adds a field the spec does not have.
2. A page's own HTML and SVG run from an opaque origin: the iframe carries `sandbox` without `allow-same-origin`, and the file's response carries the same CSP `sandbox`. Keep both.
3. An address the old site served keeps working. The old site (VM 118) was retired on 2026-12-09; its files are `./data/legacy` on the service, served read-only by the `legacy` service in `compose.yaml`. That tree is frozen: new pages go through the MCP tools, never into it. One exception: the vacuum pages (`vacuum*`, `vacuum-assets/`) are a static export of the fde workspace, and a firmware or board change rebuilds them with `vacuum-export.sh` in the sandbox kit, then copies the tree to the service. A change to `proxy.ts` or the legacy config is tested with the old addresses in the sandbox kit (`deploy/legacy-diff.sh`).
4. Pages are not in the image. Nothing in the app writes to `PAGES_DIR` except `lib/store.ts`, which the MCP tools call.
5. A change passes `bunx prettier --check`, `bun run lint`, `bun run typecheck` and `bash deploy/smoke.sh` against the built image.
6. `proxyClientMaxBodySize` in `next.config.ts` stays above the /mcp limit: the proxy cuts a longer body without an error.
7. A frame block runs a page's own HTML file with the `sandbox` of rule 2, a path on this site with none (old pages load their scripts and fonts from this host, and an opaque origin breaks them), and an https page with its own origin (`allow-same-origin` is safe there: it is another site already). `lib/embed.ts` asks an https site once, on write and edit, whether it lets dev.zyx.tw frame it (headers only, public addresses only, the checked address pinned, 3 s), and a JSON page gets `embed: false` on a frame whose site refuses; a Markdown page is told to add it. Page views never make the server fetch anything.
8. Two ways to change a page. Content (pages, demos, reports) goes through the MCP tools and is live at once, no PR. A live demo in fde mode is a `draft: true` page written over MCP while the reader watches it update; a demo that needs its own server stays on the fde sandbox and the page links to it (Chrome blocks a public page from framing a tailnet address). Saving the demo means writing it without `draft`. The framework (this repo, the page format, the components) goes through PR, CI, deploy and a screenshot check.
9. An HTML file stored with a page loads the ui.zyx.tw kit (`https://ui.zyx.tw/kit/v1.css` and `v1.js`) and writes its controls with `Zyx.ui`; `lib/check.ts` (`htmlProblems`) reports a file that does not, or that sets its own colors or font sizes, on put, write and read.
10. The old files keep their old origin rules: they are served as they were, without the CSP `sandbox` of rule 2, because many load their own assets and scripts from this host.
