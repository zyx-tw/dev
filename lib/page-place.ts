/**
 * Where a page's blocks go on the canvas, and where its edges lead. The page
 * format's SPEC.md (registry/zyx/page),
 * "Canvas", is the contract. No DOM and no dependencies: renderers, the
 * dev.zyx.tw write check and the tests share it. Heights are the renderer's,
 * since only it can measure a block.
 */

/** A block of a page tree; its fields are in the page schema. */
export type Block = { type: string; [field: string]: unknown }

/** What placing needs from a page tree. */
export type CanvasPage = {
  blocks: Block[]
  layout?: string
  edges?: unknown
  entry?: unknown
}

export const BLOCK_ID = /^[a-z0-9-]{1,64}$/

/** Fixed canvas widths of the blocks that have no width of their own, in px. */
const WIDTHS: Record<string, number> = {
  video: 640,
  diagram: 640,
  frame: 800,
}

/**
 * The other blocks are as wide as their content, between these bounds, in px.
 * A text block stops at a readable measure; a table grows with its columns.
 */
const BOUNDS: Record<string, [number, number]> = {
  text: [320, 720],
  table: [320, 1600],
  stats: [320, 720],
}
const OTHER: [number, number] = [240, 560]

/** A card's padding left and right, and the gap between 2 pictures, in px. */
const CARD_PAD = 40
const PICTURE_GAP = 16
/** The widest an `images` block grows: 2 pictures of 632 px side by side. */
export const IMAGES_MAX = 1320

/**
 * How wide a picture shows at most, in CSS px: half its pixels, so it stays
 * sharp on a 2x screen. A picture under 780 px (an old 1x capture) may show
 * up to its own size, but never wider than 390.
 */
export function pictureMax(width: number): number {
  return Math.max(Math.round(width / 2), Math.min(width, 390))
}

/**
 * An `images` block's width on the canvas: as wide as its pictures show
 * sharp, 2 to a row, up to IMAGES_MAX. A picture of unknown size takes the
 * most.
 */
export function imagesWidth(block: Block): number {
  const items = Array.isArray(block.items)
    ? block.items.filter((i) => i && typeof i === "object").slice(0, 4)
    : []
  const cols = items.length > 1 ? 2 : 1
  const cell = (IMAGES_MAX - CARD_PAD - (cols - 1) * PICTURE_GAP) / cols
  const widest = Math.max(
    0,
    ...items.map((item: Record<string, unknown>) =>
      typeof item.width === "number" && item.width > 0
        ? Math.min(cell, pictureMax(item.width))
        : cell
    )
  )
  const w = Math.ceil(cols * widest + (cols - 1) * PICTURE_GAP + CARD_PAD)
  return Math.max(320, Math.min(IMAGES_MAX, w))
}

export type Target =
  /** A block on this page. */
  | { kind: "block"; id: string }
  /** Another page, or a block on it. */
  | { kind: "page"; page: string; block?: string }
  /** Any other path on dev.zyx.tw, such as an old file. */
  | { kind: "path"; path: string }

export type Placed = {
  id: string
  /** Its place in the list, from 0: the order on a phone and in reading. */
  index: number
  col: number
  /** Its width on the canvas, in px: written, or fixed by its type. Without one it fits its content. */
  w?: number
  /** The narrowest and widest a block that fits its content may be, in px. */
  min: number
  max: number
  /** Its height on the canvas: a frame's (500 unless it says), a diagram's when it says. */
  h?: number
  title: string
  block: Block
}

export type PlacedEdge = {
  from: string
  to: Target
  /** The edge's `to` as written: the key for the page card it ends at. */
  raw: string
  label?: string
  dashed?: boolean
}

export type Placement = {
  blocks: Placed[]
  edges: PlacedEdge[]
  /** The block the first view opens on: the page's entry, else the first block. */
  entry?: string
  /** What the writer should fix. The page still draws. */
  problems: string[]
}

/** A block's id: its own, or `b<n>` with n its place from 1. */
export function blockId(block: Block, index: number): string {
  return typeof block.id === "string" && BLOCK_ID.test(block.id)
    ? block.id
    : `b${index + 1}`
}

/** What a block is called in a list, on the canvas and on its reading page. */
export function blockTitle(block: Block): string {
  if (typeof block.title === "string" && block.title.trim()) return block.title
  if (block.type === "option" && typeof block.name === "string")
    return block.name
  if (block.type === "button" && typeof block.label === "string")
    return block.label
  if (block.type === "link" && typeof block.url === "string")
    return block.url.replace(/^https:\/\//, "")
  if (block.type === "text" && typeof block.md === "string") {
    // Only a heading that opens the text names it.
    const heading = /^#{1,6}\s+(.+)$/.exec(
      block.md.trimStart().split("\n")[0] ?? ""
    )
    if (heading?.[1]) return heading[1].trim()
  }
  return ""
}

/** Reads an edge's `to`. Null when it names nothing a renderer can draw. */
export function target(to: string): Target | null {
  if (BLOCK_ID.test(to)) return { kind: "block", id: to }
  // A browser reads "\\" as "/", so "/\\host" would be "//host": another site.
  if (
    !/^\/(?![/\\])[^\s\\]*$/.test(to) ||
    /%5c/i.test(to.split(/[?#]/)[0] ?? "")
  )
    return null
  const page = /^\/([a-z0-9-]{1,64})(?:#([a-z0-9-]{1,64}))?$/.exec(to)
  if (page?.[1]) return { kind: "page", page: page[1], block: page[2] }
  return to.includes("#") ? null : { kind: "path", path: to }
}

function int(value: unknown, min: number, max: number): number | undefined {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : undefined
}

export function place(page: CanvasPage): Placement {
  const problems: string[] = []
  const seen = new Map<string, number>()

  const blocks: Placed[] = page.blocks.map((block, index) => {
    let id = blockId(block, index)
    if (block.id !== undefined && id !== block.id)
      problems.push(
        `Block ${index + 1}: id ${JSON.stringify(block.id)} is not [a-z0-9-]{1,64}; it is ${id}.`
      )
    if (seen.has(id)) {
      problems.push(
        `Block ${index + 1}: id ${id} is taken by block ${seen.get(id)! + 1}; it is b${index + 1}.`
      )
      id = `b${index + 1}`
    }
    seen.set(id, index)
    // A frame has no height of its own: 500px unless it says.
    const h =
      block.type === "frame"
        ? (int(block.h, 120, 1200) ?? 500)
        : block.type === "diagram"
          ? int(block.h, 120, 1200)
          : undefined
    const [min, max] = BOUNDS[block.type] ?? OTHER
    return {
      id,
      index,
      col: 0,
      w:
        int(block.w, 240, 1600) ??
        (block.type === "images" ? imagesWidth(block) : WIDTHS[block.type]),
      min,
      max,
      h,
      title: blockTitle(block),
      block,
    }
  })

  const byId = new Map(blocks.map((b) => [b.id, b]))
  const edges: PlacedEdge[] = []
  const raw = Array.isArray(page.edges) ? page.edges : []
  if (page.edges !== undefined && !Array.isArray(page.edges))
    problems.push("edges must be a list.")

  raw.forEach((edge: unknown, i) => {
    const at = `Edge ${i + 1}`
    if (typeof edge !== "object" || edge === null) {
      problems.push(`${at}: not an object.`)
      return
    }
    const { from, to, label, dashed } = edge as Record<string, unknown>
    if (typeof from !== "string" || !byId.has(from)) {
      problems.push(
        `${at}: from ${JSON.stringify(from)} is not a block on this page. It is not drawn.`
      )
      return
    }
    const resolved = typeof to === "string" ? target(to) : null
    if (!resolved) {
      problems.push(
        `${at}: to ${JSON.stringify(to)} is not a block id, /<page>, /<page>#<block> or a /path. It is not drawn.`
      )
      return
    }
    if (resolved.kind === "block" && !byId.has(resolved.id)) {
      problems.push(
        `${at}: to ${resolved.id} is not a block on this page; write /<page> for another page. It is not drawn.`
      )
      return
    }
    edges.push({
      from,
      to: resolved,
      raw: to as string,
      ...(typeof label === "string" && label ? { label } : {}),
      ...(dashed === true ? { dashed: true } : {}),
    })
  })

  // Columns: a written col wins. Otherwise 1 right of the furthest block
  // before it in the list with an edge to it, or 0. Only earlier blocks count,
  // so a cycle cannot push columns forever.
  const into = new Map<string, string[]>()
  for (const e of edges)
    if (e.to.kind === "block")
      into.set(e.to.id, [...(into.get(e.to.id) ?? []), e.from])

  // A compare page reads left to right: what comes before the options, one
  // column per option, then what follows them.
  let option = -1
  let floor = 0
  let widest = -1
  for (const b of blocks) {
    const written = int(b.block.col, 0, 1000)
    if (written !== undefined) {
      b.col = written
      option = -1
    } else if (page.layout === "compare" && b.block.type === "option") {
      option = option < 0 ? (widest < 0 ? 0 : widest + 1) : option + 1
      b.col = option
      floor = option + 1
    } else {
      option = -1
      const sources = (into.get(b.id) ?? [])
        .map((id) => byId.get(id)!)
        .filter((s) => s.index < b.index)
      b.col = Math.max(
        floor,
        sources.length ? Math.max(...sources.map((s) => s.col)) + 1 : 0
      )
    }
    widest = Math.max(widest, b.col)
  }

  let entry = blocks[0]?.id
  if (page.entry !== undefined) {
    if (typeof page.entry === "string" && byId.has(page.entry))
      entry = page.entry
    else
      problems.push(
        `entry ${JSON.stringify(page.entry)} is not a block id on this page; the page opens on its first block.`
      )
  }

  return { blocks, edges, ...(entry ? { entry } : {}), problems }
}
