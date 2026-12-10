import type { Block } from "@/lib/page/parse"
import type { Tree } from "@/lib/page/tree"
import { place } from "@/lib/page-place"

const TYPES = [
  "text",
  "images",
  "video",
  "table",
  "card",
  "stats",
  "link",
  "sources",
  "option",
  "button",
  "frame",
  "diagram",
]
const PAGE_HTML = /^[a-z0-9-]+\.html$/
/** An https URL, or a path on this site ("/\\host" is another site). */
const SAFE_TARGET = /^(https:\/\/[^\s\\]+|\/(?![/\\])[^\s\\]*)$/
const PICTURE = /^[a-z0-9-]+\.(png|jpg|jpeg|webp|gif|svg)$/
const VIDEO = /^[a-z0-9-]+\.(mp4|webm)$/

/**
 * What the writer should fix in a page, beyond the front matter errors the
 * parser reports. The page is stored either way; these say how it will draw.
 */
export function problems(
  /** The Markdown source, when the page is written in Markdown. */
  markdown: string | null,
  parsed: { page: Tree; errors: string[] },
  files: string[]
): string[] {
  const { page, errors } = parsed
  const source = markdown ?? ""
  const out = [...errors]
  const has = new Set(files)

  if (page.src && !has.has(page.src))
    out.push(`src ${page.src} is not stored with the page: put it.`)

  page.blocks.forEach((block, i) => {
    const at = `Block ${i + 1} (${block.type})`
    // The parser turns a kilo block it cannot read into a json code block.
    // One the writer typed as Markdown is in the source as it is.
    if (
      markdown !== null &&
      block.type === "text" &&
      typeof block.md === "string" &&
      block.md.startsWith("```json\n") &&
      !source.includes(block.md)
    )
      out.push(
        `${at}: a kilo block that is not a JSON object with a string type. It shows as code.`
      )
    else if (!TYPES.includes(block.type))
      out.push(`${at}: unknown type. It shows as its JSON.`)
    else if (!complete(block))
      out.push(`${at}: ${NEEDS[block.type]} It shows as its JSON.`)
    if (block.type === "text" && typeof block.md === "string") {
      const image = markdownImage(block.md)
      if (image !== null)
        out.push(
          `${at}: the Markdown image ${image} does not load; it shows as its alt text. Put pictures in an images block.`
        )
    }
    for (const src of pictures(block)) {
      if (src.startsWith("https://dev.zyx.tw/")) continue
      if (!PICTURE.test(src))
        out.push(
          `${at}: picture ${src} is neither a file stored with the page nor an https://dev.zyx.tw/ URL. It does not show.`
        )
      else if (!has.has(src))
        out.push(`${at}: picture ${src} is not stored with the page: put it.`)
    }
    if (block.type === "video" && typeof block.src === "string") {
      const src = block.src
      if (!src.startsWith("https://dev.zyx.tw/") && !VIDEO.test(src))
        out.push(
          `${at}: video ${src} is neither an MP4 or WebM stored with the page nor an https://dev.zyx.tw/ URL. It does not play.`
        )
      else if (VIDEO.test(src) && !has.has(src))
        out.push(`${at}: video ${src} is not stored with the page: put it.`)
    }
    if (
      block.type === "frame" &&
      typeof block.src === "string" &&
      PAGE_HTML.test(block.src) &&
      !has.has(block.src)
    )
      out.push(`${at}: frame ${block.src} is not stored with the page: put it.`)
  })

  out.push(...place(page).problems)

  const options = page.blocks.filter((b) => b.type === "option").length
  if (page.layout === "compare" && (options < 2 || options > 7))
    out.push(
      `A compare page has 2 to 7 option blocks; this one has ${options}.`
    )
  const tables = page.blocks.filter((b) => b.type === "table").length
  if (page.layout === "table" && tables !== 1)
    out.push(`A table page has exactly 1 table block; this one has ${tables}.`)
  if (
    (page.layout === "canvas" || page.layout === "blank") &&
    page.blocks.length > 0
  )
    out.push(
      `A ${page.layout} page draws no body; move the text into ${page.src ?? "its HTML"}.`
    )

  return out
}

// The same required fields components/page-blocks.tsx checks before drawing.
const NEEDS: Record<string, string> = {
  text: "md must be a string.",
  images: "items must be objects, each with a string src.",
  video: "src must be a string.",
  table:
    "columns must be strings, at least 1, and rows lists of strings or numbers.",
  card: "title must be a string.",
  stats: "items must be objects, each with a string label and value.",
  link: "url must be an https URL.",
  sources: "items must be objects, each with a string label.",
  option: "name must be a string.",
  button: "label must be a string and href an https URL or a /path.",
  frame:
    "src must be a file stored with the page (name.html), a /path or an https URL.",
  diagram: "spec must be a Diagram v1 spec object.",
}

const isString = (value: unknown) => typeof value === "string"
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const objects = (
  value: unknown,
  each: (item: Record<string, unknown>) => boolean
) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((item) => isObject(item) && each(item))

function complete(block: Block): boolean {
  switch (block.type) {
    case "text":
      return isString(block.md)
    case "images":
      return objects(block.items, (item) => isString(item.src))
    case "video":
      return isString(block.src)
    case "table":
      return (
        Array.isArray(block.columns) &&
        block.columns.length > 0 &&
        block.columns.every(isString) &&
        Array.isArray(block.rows) &&
        block.rows.every(
          (row) =>
            Array.isArray(row) &&
            row.every((cell) => isString(cell) || typeof cell === "number")
        )
      )
    case "card":
      return isString(block.title)
    case "stats":
      return objects(
        block.items,
        (item) => isString(item.label) && isString(item.value)
      )
    case "link":
      return isString(block.url) && /^https:\/\//.test(block.url as string)
    case "sources":
      return objects(block.items, (item) => isString(item.label))
    case "option":
      return isString(block.name)
    case "button":
      return (
        isString(block.label) &&
        isString(block.href) &&
        SAFE_TARGET.test(block.href as string)
      )
    case "frame":
      return (
        isString(block.src) &&
        (PAGE_HTML.test(block.src as string) ||
          SAFE_TARGET.test(block.src as string))
      )
    case "diagram":
      return (
        isObject(block.spec) &&
        block.spec.v === 1 &&
        Array.isArray(block.spec.nodes)
      )
  }
  return true
}

function pictures(block: Block): string[] {
  const out: string[] = []
  if (typeof block.image === "string") out.push(block.image)
  if (block.type === "video" && typeof block.poster === "string")
    out.push(block.poster)
  if (Array.isArray(block.items))
    for (const item of block.items)
      if (item && typeof item === "object" && typeof item.src === "string")
        out.push(item.src)
  return out
}

/** The kit every HTML page loads (ui.zyx.tw, registry/zyx/kit). */
export const KIT = "https://ui.zyx.tw/kit/"
/** A diagram page loads the Diagram runtime, which draws in the theme. */
const DIAGRAM = "https://ui.zyx.tw/canvas/v1.js"

/**
 * What an HTML file stored with a page should fix: it loads the kit rather
 * than a theme of its own, and writes no colors or font sizes of its own.
 * A warning, not a refusal: a 3D scene or an old export may need its own.
 */
export function htmlProblems(name: string, html: string): string[] {
  const out: string[] = []
  const usesKit = html.includes(`${KIT}v1.css`) && html.includes(`${KIT}v1.js`)
  if (!usesKit && !html.includes(DIAGRAM))
    out.push(
      `${name} does not load the ui.zyx.tw kit: link ${KIT}v1.css, load ${KIT}v1.js and write controls with Zyx.ui (starter: https://github.com/zyx-tw/ui/blob/main/registry/zyx/kit/README.md).`
    )
  const styles = [
    ...[...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]),
    ...[...html.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)].map((m) => m[1]),
  ].join("\n")
  const literals = [
    ...(styles.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/gi) ?? []),
    ...(styles.match(/font(?:-size)?\s*:[^;"]*\d+(?:px|pt)/gi) ?? []),
  ]
  if (literals.length)
    out.push(
      `${name} sets its own colors or sizes (${[...new Set(literals)].slice(0, 3).join(", ")}): use the kit's utilities (bg-muted, text-caption) instead.`
    )
  return out
}

/**
 * The first Markdown image in a text block outside code, or null. Text blocks
 * never load pictures: an image there draws as its alt text or a link.
 */
export function markdownImage(md: string): string | null {
  const prose = md.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "")
  const match = /!\[[^\]]*\]\(\s*<?([^)\s>]+)/.exec(prose)
  return match ? match[1] : null
}
