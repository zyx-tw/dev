<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENTS.md

Rules for changing this repository.

## Layout

- `proxy.ts`: decides who answers a path. The home, `/healthz`, existing pages (`/<id>`, `/<id>.json`, `/<id>.md`, `/<id>/<file>`) and this build's `/_next/static` files are this app; every other path goes to the old site's files at `LEGACY_ORIGIN`.
- `app/[id]/page.tsx`: draws a page by its layout. `app/[id]/[file]/route.ts` serves the tree, the source and the files stored with a page.
- `lib/pages.ts`: pages on disk, `<PAGES_DIR>/<id>/page.md` plus their files. `lib/names.ts`: the id and file name rules and the picture rule.
- `lib/page/parse.ts` and `components/page-blocks.tsx` come from ui.zyx.tw (`@zyx/page-format`, `@zyx/page-blocks`). Change them in zyx-tw/ui first, then copy them here.
- `app/mcp/route.ts` and `lib/mcp.ts`: the MCP tools (list, read, write, put, remove) behind `DEV_TOKEN`. `lib/store.ts` is the only code that writes to `PAGES_DIR`; `lib/check.ts` says what a page should fix.
- A diagram page (network map, architecture diagram) is a `canvas` page whose HTML holds a Diagram v1 spec and loads `https://ui.zyx.tw/canvas/v1.js`. The runtime and its rules live in zyx-tw/ui (`registry/zyx/canvas/`); this app adds nothing for it.
- `examples/`: one page per layout, the fixture of `deploy/smoke.sh`. Real pages live on the service, in its page directory.

## Rules

1. The page format is `registry/zyx/page/SPEC.md` in zyx-tw/ui. This app never adds a field the spec does not have.
2. A page's own HTML and SVG run from an opaque origin: the iframe carries `sandbox` without `allow-same-origin`, and the file's response carries the same CSP `sandbox`. Keep both.
3. An address the old site served keeps working. The old site (VM 118) was retired on 2026-12-09; its files are `./data/legacy` on the service, served read-only by the `legacy` service in `compose.yaml`. That tree is frozen: new pages go through the MCP tools, never into it. One exception: the vacuum pages (`vacuum*`, `vacuum-assets/`) are a static export of the fde workspace, and a firmware or board change rebuilds them with `vacuum-export.sh` in the sandbox kit, then copies the tree to the service. A change to `proxy.ts` or the legacy config is tested with the old addresses in the sandbox kit (`deploy/legacy-diff.sh`).
4. Pages are not in the image. Nothing in the app writes to `PAGES_DIR` except `lib/store.ts`, which the MCP tools call.
5. A change passes `bunx prettier --check`, `bun run lint`, `bun run typecheck` and `bash deploy/smoke.sh` against the built image.
6. `proxyClientMaxBodySize` in `next.config.ts` stays above the /mcp limit: the proxy cuts a longer body without an error.
7. The old files keep their old origin rules: they are served as they were, without the CSP `sandbox` of rule 2, because many load their own assets and scripts from this host.
