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
export function problems(parsed: Parsed, files: string[]): string[] {
  const { page, errors } = parsed
  const out = [...errors]
  const has = new Set(files)

  if (page.src && !has.has(page.src))
    out.push(`src ${page.src} is not stored with the page: put it.`)

  page.blocks.forEach((block, i) => {
    const at = `Block ${i + 1} (${block.type})`
    if (
      block.type === "text" &&
      typeof block.md === "string" &&
      block.md.startsWith("```json\n")
    )
      out.push(
        `${at}: a kilo block that is not a JSON object with a string type. It shows as code.`
      )
    else if (!TYPES.includes(block.type))
      out.push(`${at}: unknown type. It shows as its JSON.`)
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

function pictures(block: Block): string[] {
  const out: string[] = []
  if (typeof block.image === "string") out.push(block.image)
  if (Array.isArray(block.items))
    for (const item of block.items)
      if (item && typeof item === "object" && typeof item.src === "string")
        out.push(item.src)
  return out
}
