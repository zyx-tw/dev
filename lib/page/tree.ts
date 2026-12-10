import { LAYOUTS, type Block, type Layout, type Page } from "@/lib/page/parse"
import { blockId } from "@/lib/page-place"

/**
 * A page written as its tree (SPEC.md, "Source"): JSON with v, title, blocks
 * and edges. Like the Markdown converter, this never fails on a page that is
 * JSON: what it cannot read becomes a code block or a problem for the writer.
 */

export type Tree = Page & { edges?: unknown[]; draft?: boolean }

export type ParsedTree = { page: Tree; errors: string[] }

export function parseTree(source: string): ParsedTree {
  let value: unknown
  try {
    value = JSON.parse(source)
  } catch (e) {
    return {
      page: { v: 1, layout: "article", title: "", blocks: [] },
      errors: [`The page is not JSON: ${(e as Error).message}.`],
    }
  }
  return readTree(value)
}

export function readTree(value: unknown): ParsedTree {
  const errors: string[] = []
  const obj = isObject(value) ? value : {}
  if (!isObject(value)) errors.push("The page is not a JSON object.")
  if (obj.v !== 1) errors.push("v must be 1.")

  let layout: Layout = "article"
  if (obj.layout !== undefined) {
    if ((LAYOUTS as readonly unknown[]).includes(obj.layout))
      layout = obj.layout as Layout
    else errors.push(`Unknown layout: ${String(obj.layout)}; using article.`)
  }
  if (typeof obj.title !== "string") errors.push("title must be a string.")

  const page: Tree = {
    v: 1,
    layout,
    title: typeof obj.title === "string" ? obj.title : "",
    blocks: [],
  }
  if (typeof obj.deck === "string") page.deck = obj.deck
  if (typeof obj.src === "string") page.src = obj.src
  if (typeof obj.entry === "string") page.entry = obj.entry
  else if (obj.entry !== undefined)
    errors.push("entry must be a block id: the page opens on its first block.")
  if (obj.draft === true) page.draft = true
  else if (obj.draft !== undefined && obj.draft !== false)
    errors.push("draft must be true or false: the page is public as it is.")

  if (!Array.isArray(obj.blocks)) {
    if (obj.blocks !== undefined) errors.push("blocks must be a list.")
  } else {
    page.blocks = obj.blocks.map((block, i): Block => {
      if (isObject(block) && typeof block.type === "string")
        return block as Block
      errors.push(
        `Block ${i + 1} is not an object with a string type. It shows as code.`
      )
      return { type: "text", md: "```json\n" + JSON.stringify(block) + "\n```" }
    })
  }

  if (obj.edges !== undefined) {
    if (Array.isArray(obj.edges)) page.edges = obj.edges
    else errors.push("edges must be a list.")
  }

  if (layout === "deck" && !page.deck) errors.push("A deck page needs deck.")
  if ((layout === "canvas" || layout === "blank") && !page.src)
    errors.push(`A ${layout} page needs src.`)
  return { page, errors }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * The page as Markdown with kilo blocks, for readers of `/<id>.md`. Edges
 * have no Markdown form; the tree at `/<id>.json` keeps them.
 */
export function toMarkdown(page: Tree): string {
  const head = ["---", "v: 1", `layout: ${page.layout}`, `title: ${page.title}`]
  if (page.deck) head.push(`deck: ${page.deck}`)
  if (page.src) head.push(`src: ${page.src}`)
  head.push("---", "")
  const body = page.blocks.map((block) =>
    block.type === "text" && typeof block.md === "string" && !block.id
      ? block.md
      : "```kilo\n" + JSON.stringify(block) + "\n```"
  )
  return head.join("\n") + body.join("\n\n") + "\n"
}

/** A deck page is its deck as the first block, then its text. */
export function asCanvas(page: Tree): Tree {
  if (page.layout !== "deck" || !page.deck) return page
  // Name the blocks before the deck goes first, so b1 stays b1.
  const blocks = page.blocks.map((b, i) => ({ ...b, id: blockId(b, i) }))
  let id = "deck"
  for (let n = 2; blocks.some((b) => b.id === id); n++) id = `deck-${n}`
  return {
    ...page,
    blocks: [
      {
        type: "frame",
        id,
        title: page.title,
        src: `https://slide.zyx.tw/${page.deck}`,
        w: 960,
        h: 540,
      },
      ...blocks,
    ],
  }
}

/**
 * Markdown puts a section's heading in the text before its block: a text
 * block that ends in a heading gives it to the next block as its title, when
 * that block has none. A text block left empty goes.
 */
export function liftHeadings(page: Tree): Tree {
  const blocks: Tree["blocks"] = []
  let carry: string | null = null
  for (const [i, block] of page.blocks.entries()) {
    let b = block
    if (carry) b = { ...b, title: carry }
    carry = null
    if (b.type === "text" && typeof b.md === "string") {
      const lines = b.md.trimEnd().split("\n")
      const last = /^#{1,6}\s+(.+)$/.exec(lines.at(-1) ?? "")
      // The heading goes only to a next block without a title of its own;
      // the last block keeps its closing heading.
      const after = page.blocks[i + 1]
      const free =
        after !== undefined &&
        !(typeof after.title === "string" && after.title.trim())
      if (last?.[1] && free) {
        carry = last[1].trim()
        const rest = lines.slice(0, -1).join("\n").trimEnd()
        if (!rest) continue
        b = { ...b, md: rest }
      }
    }
    blocks.push(b)
  }
  return { ...page, blocks }
}
