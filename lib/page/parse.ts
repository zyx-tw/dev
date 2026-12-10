export const LAYOUTS = [
  "article",
  "compare",
  "table",
  "deck",
  "canvas",
  "blank",
] as const

export type Layout = (typeof LAYOUTS)[number]

/** A block is a JSON object with a string `type`; its other fields are in schema.json. */
export type Block = { type: string; [field: string]: unknown }

export type Reply = { v: 1; blocks: Block[] }

export type Page = {
  v: 1
  layout: Layout
  title: string
  deck?: string
  src?: string
  /** The block id the first view opens on; the first block when absent. */
  entry?: string
  blocks: Block[]
}

/** Problems in a page's front matter, for the writer. The page is still made. */
export type Parsed = { page: Page; errors: string[] }

const FRONT_MATTER_KEYS = [
  "v",
  "layout",
  "title",
  "deck",
  "src",
  "entry",
] as const

/** A page: front matter, then the body. */
export function parsePage(source: string): Parsed {
  const lines = normalize(source).split("\n")
  const errors: string[] = []
  const fields: Record<string, string> = {}
  let body = lines

  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1)
    if (end === -1) {
      errors.push("The front matter has no closing --- line.")
    } else {
      for (const [i, line] of lines.slice(1, end).entries()) {
        if (line.trim() === "") continue
        const match = /^([a-z]+):\s*(.*)$/.exec(line)
        if (!match) {
          errors.push(`Front matter line ${i + 2} is not key: value.`)
          continue
        }
        const [, key, raw] = match
        if (!(FRONT_MATTER_KEYS as readonly string[]).includes(key)) {
          errors.push(`Unknown front matter key: ${key}.`)
          continue
        }
        fields[key] = unquote(raw.trim())
      }
      body = lines.slice(end + 1)
    }
  } else {
    errors.push("The page has no front matter.")
  }

  if (fields.v !== "1") errors.push("v must be 1.")

  let layout: Layout = "article"
  if (fields.layout === undefined) {
    errors.push("layout is missing; using article.")
  } else if ((LAYOUTS as readonly string[]).includes(fields.layout)) {
    layout = fields.layout as Layout
  } else {
    errors.push(`Unknown layout: ${fields.layout}; using article.`)
  }

  if (fields.title === undefined) errors.push("title is missing.")

  const page: Page = { v: 1, layout, title: fields.title ?? "", blocks: [] }
  if (fields.deck !== undefined) page.deck = fields.deck
  if (fields.src !== undefined) page.src = fields.src
  if (fields.entry !== undefined) page.entry = fields.entry
  page.blocks = blocks(body)

  if (layout === "deck" && !page.deck) errors.push("A deck page needs deck.")
  if ((layout === "canvas" || layout === "blank") && !page.src)
    errors.push(`A ${layout} page needs src.`)

  return { page, errors }
}

/** A chat reply: a body with no front matter. */
export function parseReply(source: string): Reply {
  return { v: 1, blocks: blocks(normalize(source).split("\n")) }
}

function normalize(source: string) {
  return source.replace(/\r\n?/g, "\n")
}

function unquote(value: string) {
  return value.length >= 2 && value.startsWith('"') && value.endsWith('"')
    ? value.slice(1, -1)
    : value
}

const KILO_OPEN = /^ {0,3}```kilo[ \t]*$/
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/

/**
 * Splits a body at its kilo fences. Other fenced code is skipped whole, so a
 * kilo fence shown inside a Markdown example stays text.
 */
function blocks(lines: string[]): Block[] {
  const out: Block[] = []
  let text: string[] = []

  const flushText = () => {
    while (text.length && text[0].trim() === "") text.shift()
    while (text.length && text[text.length - 1].trim() === "") text.pop()
    if (text.length) out.push({ type: "text", md: text.join("\n") })
    text = []
  }

  let i = 0
  while (i < lines.length) {
    const line = lines[i]

    if (KILO_OPEN.test(line)) {
      const content: string[] = []
      i++
      while (i < lines.length && !closes(lines[i], "```"))
        content.push(lines[i++])
      i++ // the closing fence; past the end when unclosed
      flushText()
      out.push(block(content.join("\n")))
      continue
    }

    const fence = FENCE_OPEN.exec(line)
    if (fence) {
      text.push(line)
      i++
      while (i < lines.length && !closes(lines[i], fence[1]))
        text.push(lines[i++])
      if (i < lines.length) text.push(lines[i++])
      continue
    }

    text.push(line)
    i++
  }
  flushText()
  return out
}

/** A closing fence: the same character, at least as long, nothing after it. */
function closes(line: string, open: string) {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)
  return (
    match !== null && match[1][0] === open[0] && match[1].length >= open.length
  )
}

function block(json: string): Block {
  try {
    const value: unknown = JSON.parse(json)
    if (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      typeof (value as { type?: unknown }).type === "string"
    ) {
      return value as Block
    }
  } catch {
    // Not JSON: shown as code below.
  }
  return { type: "text", md: "```json\n" + json + "\n```" }
}
