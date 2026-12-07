import type { Block, Parsed } from "@/lib/page/parse"

const TYPES = [
  "text",
  "images",
  "table",
  "card",
  "stats",
  "link",
  "sources",
  "option",
]
const PICTURE = /^[a-z0-9-]+\.(png|jpg|jpeg|webp|gif|svg)$/

/**
 * What the writer should fix in a page, beyond the front matter errors the
 * parser reports. The page is stored either way; these say how it will draw.
 */
export function problems(
  source: string,
  parsed: Parsed,
  files: string[]
): string[] {
  const { page, errors } = parsed
  const out = [...errors]
  const has = new Set(files)

  if (page.src && !has.has(page.src))
    out.push(`src ${page.src} is not stored with the page: put it.`)

  page.blocks.forEach((block, i) => {
    const at = `Block ${i + 1} (${block.type})`
    // The parser turns a kilo block it cannot read into a json code block.
    // One the writer typed as Markdown is in the source as it is.
    if (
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
    for (const src of pictures(block)) {
      if (src.startsWith("https://dev.zyx.tw/")) continue
      if (!PICTURE.test(src))
        out.push(
          `${at}: picture ${src} is neither a file stored with the page nor an https://dev.zyx.tw/ URL. It does not show.`
        )
      else if (!has.has(src))
        out.push(`${at}: picture ${src} is not stored with the page: put it.`)
    }
  })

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
  table:
    "columns must be strings, at least 1, and rows lists of strings or numbers.",
  card: "title must be a string.",
  stats: "items must be objects, each with a string label and value.",
  link: "url must be an https URL.",
  sources: "items must be objects, each with a string label.",
  option: "name must be a string.",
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
  }
  return true
}

function pictures(block: Block): string[] {
  const out: string[] = []
  if (typeof block.image === "string") out.push(block.image)
  if (Array.isArray(block.items))
    for (const item of block.items)
      if (item && typeof item === "object" && typeof item.src === "string")
        out.push(item.src)
  return out
}
