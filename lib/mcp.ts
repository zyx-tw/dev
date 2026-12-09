import { readFile, stat } from "node:fs/promises"
import { join } from "node:path"

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"

import { problems } from "@/lib/check"
import { parsePage } from "@/lib/page/parse"
import { listStored, readStored } from "@/lib/pages"
import {
  filesOf,
  pageDir,
  removePage,
  StoreError,
  writeFiles,
} from "@/lib/store"

// Linear on purpose: a nested repeat overflows the stack on a few MB.
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/

const SITE = process.env.PUBLIC_URL || "https://dev.zyx.tw"
const TEXT = /\.(html|svg|json)$/

const INSTRUCTIONS = `dev.zyx.tw shows pages that you write in Markdown. A page is public at ${SITE}/<id> as soon as write stores it.

A page is a Markdown file: front matter, then a body.
- Front matter: flat key: value lines. v: 1, layout, title, and deck or src where the layout needs one.
- Layouts: article (blocks top to bottom), compare (2 to 7 option blocks side by side), table (text, then exactly 1 table block), deck (deck: a slide.zyx.tw deck name), canvas (src: an HTML file, drawn full-bleed under the title), blank (src: an HTML file that is the whole page).
- Blocks: a fence opened by \`\`\`kilo holds one JSON object with a string type: text {md}, images {items: [{src, alt?, caption?}]}, table {columns, rows, caption?}, card {title, subtitle?, value?, image?, icon?, href?}, stats {items: [{label, value, icon?, level?, progress?}]}, link {url, title?, site?}, sources {items: [{label, url?}]}, option {name, image?, summary?, points?, pick?}.
- A network map or an architecture diagram is a canvas page that holds a Diagram v1 spec (JSON: nodes, buses, edges, groups) and loads https://ui.zyx.tw/canvas/v1.js. Never hand-write the SVG. Read the rules first: https://github.com/zyx-tw/ui/blob/main/registry/zyx/canvas/SPEC.md
- Everything between kilo fences is Markdown. A Markdown image does not load: put pictures in an images block.
- Pictures are files stored with the page (put them) or https://dev.zyx.tw/ URLs.
- The full format: https://github.com/zyx-tw/ui/blob/main/registry/zyx/page/SPEC.md

Work loop: put the files a page uses, write the page, read the problems write returns, fix them, write again. Pick an id that says what the page is, with the date: router-compare-1207.`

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
        source: stored.source,
        files,
        problems: problems(stored.source, parsePage(stored.source), files),
      })
    })
  )

  server.registerTool(
    "write",
    {
      description:
        "Create or replace a page from its Markdown source. It is public at once. The result lists what to fix; the page is stored either way.",
      inputSchema: {
        id,
        source: z
          .string()
          .max(1_000_000)
          .describe("The page: front matter, then the body."),
      },
    },
    guard(async ({ id, source }: { id: string; source: string }) => {
      await writeFiles(id, [{ name: "page.md", body: Buffer.from(source) }])
      const files = await filesOf(id)
      const found = problems(source, parsePage(source), files)
      return text({
        id,
        url: `${SITE}/${id}`,
        problems: found,
        next: found.length ? "Fix the problems, then write again." : "Done.",
      })
    })
  )

  server.registerTool(
    "put",
    {
      description:
        "Store files with a page, as they are: pictures, HTML for canvas and blank pages, data. A binary file is base64 with base64 true. Then write the page that uses them.",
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
        if (files.some(({ name }) => name === "page.md"))
          throw new StoreError("Write the page itself with write.")
        // Every file is decoded before any is written, so bad base64 writes nothing.
        const bodies = files.map(({ name, content, base64 }) => {
          if (!base64) return { name, body: Buffer.from(content, "utf8") }
          const clean = content.replace(/\s+/g, "")
          if (clean.length % 4 !== 0 || !BASE64.test(clean))
            throw new StoreError(`${name}: content is not valid base64.`)
          return { name, body: Buffer.from(clean, "base64") }
        })
        await writeFiles(id, bodies)
        return text({
          id,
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
