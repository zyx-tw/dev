import { lstat, readFile, stat } from "node:fs/promises"
import { join } from "node:path"

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"

import { htmlProblems, problems } from "@/lib/check"
import {
  checkPictures,
  newRefusals,
  refusalError,
  type ReadPicture,
} from "@/lib/compare"
import { askFrames, FRAMES_MAX, markRefused, refusedIn } from "@/lib/embed"
import { parsePage } from "@/lib/page/parse"
import { readTree, type Tree } from "@/lib/page/tree"
import { blockId, place } from "@/lib/page-place"
import { listStored, readStored, SOURCES, type Stored } from "@/lib/pages"
import {
  filesOf,
  pageDir,
  removePage,
  StoreError,
  writeFiles,
  updateSource,
  writeSource,
} from "@/lib/store"

// Linear on purpose: a nested repeat overflows the stack on a few MB.
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/

const SITE = process.env.PUBLIC_URL || "https://dev.zyx.tw"
const TEXT = /\.(html|svg|json)$/

const INSTRUCTIONS = `dev.zyx.tw shows pages that you write. A page is public at ${SITE}/<id> as soon as write stores it, and an open page updates within a few seconds of every write.

Every page is a canvas: blocks are cards on a dot grid, edges are lines between them and to other pages. A phone shows the same blocks as a list, and a click opens one block as a reading page (${SITE}/<id>?b=<block>).

Write a page as its tree, JSON:
{ "v": 1, "title": "Router plan", "blocks": [ { "id": "goal", "type": "text", "title": "Goal", "md": "..." }, ... ], "edges": [ { "from": "goal", "to": "cost", "label": "costs" } ] }
- Every block may have id ([a-z0-9-]{1,64}; without one it is b<n>), title (its name on the card, in the list and on its reading page), col (its column, from 0), w (width in px, 240 to 1600) and h (height: frame and diagram only).
- Do not write coordinates. A block without col goes one column right of the furthest earlier block with an edge to it, else column 0; a column runs top to bottom in list order, and a block an edge reaches from the left starts beside its source. The list order is the reading order on a phone.
- Leave w out: a block is as wide as its content, and prose stops at a readable measure.
- entry: the id of the block a reader starts on. The page opens centred on it at a size that reads (default: the first block). Put it first in the list too.
- A report, an analysis or a plan takes one of 2 shapes. One document: a single text block with headings, its tables after it in the same column. Or a relation map: an entry block with the conclusion, edges to one block per topic, each topic with edges to its details; set entry. Never a column of many small blocks.
- Blocks: text {md}, images {items: [{src, alt?, caption?}]}, video {src, poster?, alt?, caption?}, table {columns, rows, caption?}, card {title, subtitle?, value?, image?, icon?, href?}, stats {items: [{label, value, icon?, level?, progress?}]}, link {url, title?, site?}, sources {items: [{label, url?}]}, option {name, image?, summary?, points?, pick?}, button {label, href}, frame {src, embed?}, diagram {spec}.
- An edge goes from a block id to a block id on the page, another page (/wiselab-net), a block on another page (/wiselab-net#hex) or a path on dev.zyx.tw (/tui-ideas.html). label and dashed are optional.
- A frame shows a web page inside the block: a file stored with the page (demo.html, put it first), a path on dev.zyx.tw or an https URL. A site that refuses to be framed gets "embed": false (a link card); write and edit report it.
- An interactive page (filters, live data, a seat map) is one HTML file on the ui.zyx.tw kit: link https://ui.zyx.tw/kit/v1.css, load https://ui.zyx.tw/kit/v1.js and write controls with Zyx.ui (Select, Button, Tabs, Badge), layout with the kit's utilities. Never hand-write a theme, colors or font sizes: put and write report it. Starter: https://github.com/zyx-tw/ui/blob/main/registry/zyx/kit/README.md. Show it as a canvas page (src: the file) or as a frame block.
- A diagram's spec is a Diagram v1 spec (nodes, buses, edges, groups): a network map or an architecture diagram. Never hand-write the SVG. Read the rules first: https://github.com/zyx-tw/ui/blob/main/registry/zyx/canvas/SPEC.md
- draft: true keeps a page off the home map while you work on it.
- Pictures are sharp and large: capture at 2x density (pw shot does by default), at least 1200 px wide (780 for a phone), and only the part that matters, close up. A comparison page (an images block of 2 or more pictures) holds 1 sentence with the conclusion and 1 short caption under each picture: at most 40 words of text and 20 per caption, and no 2 pictures that look the same; how it was captured goes in the issue. A report (one text block with 2 or more headings, or a relation map with edges) may hold pictures side by side without these limits. write, edit and put refuse a page that breaks these and store nothing; an edit of an older page is refused only for what it adds.
- A Markdown image does not load: put pictures in an images block. Pictures are files stored with the page (put them) or https://dev.zyx.tw/ URLs. A video is an MP4 (or WebM) stored with the page in a video block, never wrapped in an HTML frame; the site fills its size and length.
- A page may also be written as Markdown with kilo blocks (source); it has no edges. The full format: https://github.com/zyx-tw/ui/blob/main/registry/zyx/page/SPEC.md

Work loop: put the files a page uses, write the page, read the problems write returns, fix them. A refused write says why and stores nothing. Change one block or one edge with edit instead of writing the whole page again. Pick an id that says what the page is, with the date: router-compare-1207.`

const text = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
})

const id = z
  .string()
  .regex(/^[a-z0-9-]+$/)
  .describe("The page id: its path, lowercase letters, digits and dashes.")

/** Errors the caller made read as written; anything else is the server's. */
function guard<A>(run: (args: A) => Promise<ReturnType<typeof text>>) {
  return async (args: A) => {
    try {
      return await run(args)
    } catch (e) {
      const message =
        e instanceof StoreError
          ? e.message
          : "The tool failed on the server, not on your input. Call it again with the same arguments."
      if (!(e instanceof StoreError)) console.error(e)
      return { ...text({ error: message }), isError: true }
    }
  }
}

export function makeServer() {
  const server = new McpServer(
    { name: "dev", version: "0.1.0" },
    { instructions: INSTRUCTIONS }
  )

  server.registerTool(
    "list",
    {
      description: "List every page, the newest first: id, title, layout, URL.",
      annotations: { readOnlyHint: true },
    },
    guard(async () =>
      text(
        (await listStored()).map(({ id, page, updated }) => ({
          id,
          title: page.title,
          layout: page.layout,
          updated: updated.toISOString(),
          url: `${SITE}/${id}`,
        }))
      )
    )
  )

  server.registerTool(
    "read",
    {
      description:
        "Read a page: its source, its files and what to fix. With file, one file stored with it: HTML, SVG and JSON as text, others as their size and URL.",
      inputSchema: { id, file: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    guard(async ({ id, file }: { id: string; file?: string }) => {
      if (file !== undefined) {
        const files = await filesOf(id)
        if (!files.includes(file))
          throw new StoreError(
            `${id} has no file ${file}. Its files: ${files.join(", ") || "none"}.`
          )
        const path = join(pageDir(id), file)
        return TEXT.test(file)
          ? text({ id, file, content: await readFile(path, "utf8") })
          : text({
              id,
              file,
              bytes: (await stat(path)).size,
              url: `${SITE}/${id}/${file}`,
            })
      }
      const stored = await readStored(id)
      if (!stored) throw new StoreError(`There is no page ${id}. Call list.`)
      const files = await filesOf(id)
      return text({
        id,
        url: `${SITE}/${id}`,
        ...(stored.kind === "page.json"
          ? { page: stored.page }
          : { source: stored.source }),
        files,
        problems: [
          ...(await pictureProblems(id, stored.page)),
          ...storedProblems(stored, files),
          ...(await storedHtmlProblems(id, files)),
        ],
      })
    })
  )

  server.registerTool(
    "write",
    {
      description:
        "Create or replace a page: page (its tree, JSON) or source (Markdown with kilo blocks), not both. It is public at once. Pictures too small, 2 pictures that look the same, or a comparison page with too much text are refused and nothing is stored; anything else is stored and the result lists what to fix.",
      inputSchema: {
        id,
        page: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("The page tree: v, title, blocks, edges."),
        source: z
          .string()
          .max(1_000_000)
          .optional()
          .describe("The page as Markdown: front matter, then the body."),
      },
    },
    guard(
      async ({
        id,
        page,
        source,
      }: {
        id: string
        page?: Record<string, unknown>
        source?: string
      }) => {
        if ((page === undefined) === (source === undefined))
          throw new StoreError(
            "Give page (JSON) or source (Markdown), not both."
          )
        if (page !== undefined) return writeTree(id, page)
        const parsed = parsePage(source!)
        const warnings = await guardPictures(id, parsed.page)
        await writeSource(id, "page.md", Buffer.from(source!))
        const files = await filesOf(id)
        return written(id, [
          ...warnings,
          ...problems(source!, parsed, files),
          ...(await storedHtmlProblems(id, files)),
          ...(await embedProblems(parsed.page)),
        ])
      }
    )
  )

  server.registerTool(
    "edit",
    {
      description:
        "Change part of a page: add or replace blocks by id, remove blocks, add or remove edges. A Markdown page becomes a JSON page. The result lists what to fix.",
      inputSchema: {
        id,
        set: z
          .array(z.record(z.string(), z.unknown()))
          .optional()
          .describe(
            "Blocks, each with an id: one with an existing id replaces it in place, a new one is added at the end (or after the block named in its after field)."
          ),
        remove: z
          .array(z.string())
          .optional()
          .describe("Ids of blocks to remove, with their edges."),
        link: z
          .array(z.record(z.string(), z.unknown()))
          .optional()
          .describe("Edges to add: {from, to, label?, dashed?}."),
        unlink: z
          .array(z.object({ from: z.string(), to: z.string() }))
          .optional()
          .describe("Edges to remove, by from and to."),
        title: z.string().optional(),
        draft: z.boolean().optional(),
        entry: z
          .string()
          .optional()
          .describe("The block id the page opens on."),
      },
    },
    guard(
      async (args: {
        id: string
        set?: Record<string, unknown>[]
        remove?: string[]
        link?: Record<string, unknown>[]
        unlink?: { from: string; to: string }[]
        title?: string
        draft?: boolean
        entry?: string
      }) => {
        let warnings: string[] = []
        const parsed = (await updateSource(args.id, async () => {
          const stored = await readStored(args.id)
          if (!stored)
            throw new StoreError(`There is no page ${args.id}. Write it first.`)
          const value = edited(stored.page, args)
          const result = readTree(value)
          warnings = await guardPictures(args.id, result.page, stored.page)
          return { kind: "page.json", body: treeBody(value), result }
        }))!
        const files = await filesOf(args.id)
        return written(args.id, [
          ...warnings,
          ...problems(null, parsed, files),
          ...(await storedHtmlProblems(args.id, files)),
          ...(await markFrames(args.id)),
        ])
      }
    )
  )

  server.registerTool(
    "put",
    {
      description:
        "Store files with a page, as they are: pictures, HTML for canvas and blank pages, data. A binary file is base64 with base64 true. Then write the page that uses them. When the page already shows a picture by that name, a picture too small or the same as another is refused and nothing is stored.",
      inputSchema: {
        id,
        files: z
          .array(
            z.object({
              name: z
                .string()
                .describe("A name like viewer.html or ax3000.jpg."),
              content: z.string(),
              base64: z.boolean().optional(),
            })
          )
          .min(1)
          .max(50),
      },
    },
    guard(
      async ({
        id,
        files,
      }: {
        id: string
        files: { name: string; content: string; base64?: boolean }[]
      }) => {
        if (
          files.some(({ name }) =>
            (SOURCES as readonly string[]).includes(name)
          )
        )
          throw new StoreError("Write the page itself with write.")
        // Every file is decoded before any is written, so bad base64 writes nothing.
        const bodies = files.map(({ name, content, base64 }) => {
          if (!base64) return { name, body: Buffer.from(content, "utf8") }
          const clean = content.replace(/\s+/g, "")
          if (clean.length % 4 !== 0 || !BASE64.test(clean))
            throw new StoreError(`${name}: content is not valid base64.`)
          return { name, body: Buffer.from(clean, "base64") }
        })
        await guardPut(id, bodies)
        await writeFiles(id, bodies)
        const found = bodies.flatMap(({ name, body }) =>
          /\.html?$/.test(name) ? htmlProblems(name, body.toString("utf8")) : []
        )
        return text({
          id,
          problems: found,
          written: bodies.map(({ name, body }) => ({
            name,
            bytes: body.length,
            url: `${SITE}/${id}/${name}`,
          })),
        })
      }
    )
  )

  server.registerTool(
    "remove",
    {
      description:
        "Remove one file stored with a page, or the whole page when file is left out. It cannot be undone.",
      inputSchema: { id, file: z.string().optional() },
      annotations: { destructiveHint: true },
    },
    guard(async ({ id, file }: { id: string; file?: string }) => {
      await removePage(id, file)
      return text({ id, removed: file ?? "the page" })
    })
  )

  return server
}

/** What a stored page should fix, by how it is written. */
function storedProblems(stored: Stored, files: string[]) {
  return stored.kind === "page.md"
    ? problems(stored.source, parsePage(stored.source), files)
    : problems(null, { page: stored.page, errors: stored.errors }, files)
}

/** A tree as it is stored, at most 1 MB. */
function treeBody(value: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(value, null, 2) + "\n")
  if (body.length > 1_000_000)
    throw new StoreError("The page is over 1 MB; put large data in files.")
  return body
}

async function writeTree(id: string, value: unknown) {
  const body = treeBody(value)
  const parsed = readTree(value)
  const warnings = await guardPictures(id, parsed.page)
  await writeSource(id, "page.json", body)
  const files = await filesOf(id)
  return written(id, [
    ...warnings,
    ...problems(null, parsed, files),
    ...(await storedHtmlProblems(id, files)),
    ...(await markFrames(id)),
  ])
}

/** What a Markdown page should mark: frames of sites that refuse to be framed. */
async function embedProblems(page: Tree) {
  const { refused, skipped } = await refusedIn(page)
  return [
    ...refused.map(
      (src) =>
        `frame ${src}: that site does not let dev.zyx.tw frame it. Add "embed": false to the block (it then shows a link card), or link to it with a button.`
    ),
    ...skippedProblem(skipped),
  ]
}

function skippedProblem(skipped: number) {
  return skipped
    ? [
        `${skipped} frames were not checked (at most ${FRAMES_MAX} new sites per write): write again to check them.`,
      ]
    : []
}

/**
 * After a JSON page is stored: ask the sites its frames name, then mark the
 * ones that refused `embed: false` on the page as it is now. The content is
 * stored before any site is asked, and the marking is its own queued change
 * on the latest page, so a slow site never holds or undoes another write.
 */
async function markFrames(id: string): Promise<string[]> {
  const stored = await readStored(id)
  if (!stored || stored.kind !== "page.json") return []
  const skipped = await askFrames(stored.page.blocks)
  let refused: string[] = []
  let tooBig = false
  await updateSource(id, async () => {
    const now = await readStored(id)
    if (!now || now.kind !== "page.json") return null
    // Patch the stored JSON itself, not the parsed view: every other field
    // and block stays as written.
    let raw: unknown
    try {
      raw = JSON.parse(now.source)
    } catch {
      return null
    }
    const marked = markRefused(raw)
    if (!marked.refused.length) return null
    let body: Buffer
    try {
      body = treeBody(marked.value)
    } catch {
      tooBig = true
      return null
    }
    refused = marked.refused
    return { kind: "page.json", body, result: null }
  })
  return [
    ...refused.map(
      (src) =>
        `frame ${src}: that site does not let dev.zyx.tw frame it, so the block now has "embed": false and shows a link card.`
    ),
    ...(tooBig
      ? [
          `Some frames refuse to be framed, but marking them would take the page over 1 MB: add "embed": false yourself.`,
        ]
      : []),
    ...skippedProblem(skipped),
  ]
}

function written(id: string, found: string[]) {
  return text({
    id,
    url: `${SITE}/${id}`,
    problems: found,
    next: found.length ? "Fix the problems, then write again." : "Done.",
  })
}

/** The page with an edit applied, as a plain tree to store. */
function edited(
  page: Tree,
  edit: {
    set?: Record<string, unknown>[]
    remove?: string[]
    link?: Record<string, unknown>[]
    unlink?: { from: string; to: string }[]
    title?: string
    draft?: boolean
    entry?: string
  }
): Record<string, unknown> {
  // Name every block, so an edit can find blocks written without an id.
  // Name every block as the canvas does (a repeated id becomes b<n>), so an
  // edit finds the block the reader sees under that id.
  const ids = place(page).blocks.map((p) => p.id)
  let blocks = page.blocks.map((b, i) => ({
    ...b,
    id: ids[i] ?? blockId(b, i),
  }))
  let edges = (page.edges ?? []).filter(
    (e): e is Record<string, unknown> => typeof e === "object" && e !== null
  )
  for (const block of edit.set ?? []) {
    if (typeof block.id !== "string" || typeof block.type !== "string")
      throw new StoreError("Every block in set needs a string id and type.")
    const { after, ...clean } = block
    const at = blocks.findIndex((b) => b.id === clean.id)
    if (at >= 0) blocks[at] = clean as (typeof blocks)[number]
    else {
      const anchor = blocks.findIndex((b) => b.id === after)
      if (after !== undefined && anchor < 0)
        throw new StoreError(
          `after names ${String(after)}, which is not a block.`
        )
      blocks.splice(
        anchor < 0 ? blocks.length : anchor + 1,
        0,
        clean as (typeof blocks)[number]
      )
    }
  }
  const gone = new Set(edit.remove ?? [])
  if (gone.size) {
    blocks = blocks.filter((b) => !gone.has(b.id))
    edges = edges.filter(
      (e) => !gone.has(e.from as string) && !gone.has(e.to as string)
    )
  }
  for (const u of edit.unlink ?? [])
    edges = edges.filter((e) => !(e.from === u.from && e.to === u.to))
  edges.push(...(edit.link ?? []))
  const out: Record<string, unknown> = { ...page, blocks, edges }
  if (edit.title !== undefined) out.title = edit.title
  if (edit.draft !== undefined) out.draft = edit.draft || undefined
  if (edit.entry !== undefined) out.entry = edit.entry
  if (!edges.length) delete out.edges
  return out
}

/** What the HTML files stored with a page should fix. */
async function storedHtmlProblems(id: string, files: string[]) {
  const out: string[] = []
  for (const file of files.filter((f) => /\.html?$/.test(f))) {
    const path = join(pageDir(id), file)
    if ((await stat(path)).size > 2_000_000) continue
    out.push(...htmlProblems(file, await readFile(path, "utf8")))
  }
  return out
}

const OWN_PICTURE = /^[a-z0-9-]+\.(png|jpg|jpeg|webp|gif)$/
const SITE_PICTURE =
  /^https:\/\/dev\.zyx\.tw\/([a-z0-9-]{1,64})\/([a-z0-9-]+\.(?:png|jpg|jpeg|webp|gif))$/

/** Where a picture of page `id` lives: its page and file name, or null. */
function pictureAt(id: string, src: string) {
  const site = SITE_PICTURE.exec(src)
  if (site) return { page: site[1], file: site[2] }
  return OWN_PICTURE.test(src) ? { page: id, file: src } : null
}

/**
 * Reads the pictures page `id` shows: files about to be put first, then the
 * plain files stored with a page (its own or another on this site).
 */
function pictureReader(
  id: string,
  pending: Map<string, Buffer> = new Map()
): ReadPicture {
  return async (src) => {
    const at = pictureAt(id, src)
    if (!at) return null
    if (at.page === id && pending.has(at.file)) return pending.get(at.file)!
    try {
      const path = join(pageDir(at.page), at.file)
      const info = await lstat(path)
      if (!info.isFile() || info.size > 50_000_000) return null
      return await readFile(path)
    } catch {
      return null
    }
  }
}

/**
 * Refuses a page whose pictures break the rules; returns the warnings. An
 * edit of a page that was `before` is refused only for what it adds.
 */
async function guardPictures(
  id: string,
  page: Tree,
  before?: Tree
): Promise<string[]> {
  const { refused, warnings } = await checkPictures(page, pictureReader(id))
  const fresh = before
    ? newRefusals(
        (await checkPictures(before, pictureReader(id))).refused,
        refused
      )
    : refused
  if (fresh.length) throw new StoreError(refusalError(fresh))
  return warnings
}

/**
 * Refuses a put that would make the page as it is now break the picture
 * rules: only refusals about the files being put count.
 */
async function guardPut(id: string, bodies: { name: string; body: Buffer }[]) {
  const stored = await readStored(id).catch(() => null)
  if (!stored) return
  const pending = new Map(bodies.map(({ name, body }) => [name, body]))
  const { refused } = await checkPictures(
    stored.page,
    pictureReader(id, pending)
  )
  const mine = refused.filter((r) =>
    r.pictures.some((src) => {
      const at = pictureAt(id, src)
      return at !== null && at.page === id && pending.has(at.file)
    })
  )
  if (mine.length) throw new StoreError(refusalError(mine))
}

/** The picture rules a stored page breaks, as problems to read. */
async function pictureProblems(id: string, page: Tree): Promise<string[]> {
  // Reading stays cheap: no pictures are decoded.
  const { refused, warnings } = await checkPictures(page, pictureReader(id), {
    twins: false,
  })
  return [
    ...refused.map(
      (r) => `${r.message} The next write is refused until this is fixed.`
    ),
    ...warnings,
  ]
}
