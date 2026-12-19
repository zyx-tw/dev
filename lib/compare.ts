import sharp from "sharp"

import type { Block } from "@/lib/page/parse"
import { sizeOf, type Size } from "@/lib/picture-size"

/**
 * What a page with pictures must not be, checked before it is stored (SPEC,
 * "Comparison pages"). A refusal stops the write; a warning rides along with
 * the problems.
 */
export type Refusal = {
  message: string
  /** The pictures it is about, as written in the page. */
  pictures: string[]
  /** What it is about, to tell a new refusal from one the page had. */
  key: string
  /** How far over the limit, where it has one: an edit may not go further. */
  amount?: number
}

/** The bytes of a picture as the page names it, or null when not stored. */
export type ReadPicture = (src: string) => Promise<Buffer | null>

type PageLike = { layout?: string; blocks: Block[]; edges?: unknown }

/** Narrowest picture in an `images` block, in px: 2x of a 600 px cell. */
export const MIN_WIDTH = 1200
/** Narrowest phone capture: 2x of a 390 px wide phone. */
export const MIN_PHONE_WIDTH = 780
/** Most text a comparison page holds outside titles and captions. */
export const TEXT_MAX = 40
/** Most a caption holds: one line on a phone. */
export const CAPTION_MAX = 20

const RECAPTURE =
  "Capture it again at 2x density (pw shot does by default), or capture only the part being compared."

/**
 * Words about how a picture was taken: the browser, its version, the window
 * size, the capture tool. They belong in the issue, not on the page.
 */
const CAPTURE_WORDS =
  /截圖方法|截圖[:：]|瀏覽器版本|視窗寬|視窗大小|\bviewport\b|\bchromium\b|\bplaywright\b|\bheadless\b|\bpw shot\b|\b(?:ios|safari|chrome) ?\d+(?:\.\d+)+|\b\d{3,4} ?[x×] ?\d{3,4}\b|\b\d{3,4} ?(?:px ?)?寬/i

/**
 * A report (SPEC, "Writing a text-heavy page"): one document, a text block
 * with 2 or more headings, or a relation map, blocks joined by edges. Its
 * pictures may sit side by side.
 */
export function isReport(page: PageLike): boolean {
  if (Array.isArray(page.edges) && page.edges.length > 0) return true
  return page.blocks.some(
    (b) =>
      b.type === "text" &&
      typeof b.md === "string" &&
      (prose(b.md, true).match(/^\s{0,3}#{1,6}\s/gm)?.length ?? 0) >= 2
  )
}

/**
 * A page that puts pictures side by side to judge: a compare layout, or an
 * `images` block of 2 or more on a page that is not a report.
 */
export function isComparison(page: PageLike): boolean {
  return (
    page.layout === "compare" ||
    (!isReport(page) &&
      page.blocks.some((b) => b.type === "images" && itemsOf(b).length > 1))
  )
}

/**
 * How long a text reads: each CJK character is 1, each Latin word or number
 * is 1. Markdown marks and punctuation are 0.
 */
export function units(text: string): number {
  return (
    text.match(
      /[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]|[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*/g
    ) ?? []
  ).length
}

/** A phone capture: taller than wide, or 1 to 3 times a 360 to 440 px screen. */
export function isPhone({ width, height }: Size): boolean {
  if (height > width) return true
  return [1, 2, 3].some(
    (k) => width % k === 0 && width / k >= 360 && width / k <= 440
  )
}

/** A whole window: the proportion of a desktop or a phone screen. */
export function isWholeWindow({ width, height }: Size): boolean {
  const r = width / height
  return (
    (r >= 1.55 && r <= 1.8 && width >= MIN_WIDTH) || (r >= 0.44 && r <= 0.48)
  )
}

function itemsOf(block: Block): Record<string, unknown>[] {
  return Array.isArray(block.items)
    ? block.items.filter(
        (i): i is Record<string, unknown> =>
          typeof i === "object" && i !== null && typeof i.src === "string"
      )
    : []
}

/** Prose without code, and without headings unless asked: headings are titles. */
function prose(md: string, headings = false): string {
  const text = md.replace(/```[\s\S]*?```/g, "")
  return headings
    ? text
    : text
        .split("\n")
        .filter((line) => !/^\s{0,3}#{1,6}\s/.test(line))
        .join("\n")
}

/** The text a comparison page shows outside titles and captions. */
function bodyText(page: PageLike): string[] {
  const out: string[] = []
  for (const b of page.blocks) {
    if (b.type === "text" && typeof b.md === "string") out.push(prose(b.md))
    if (b.type === "option") {
      if (typeof b.summary === "string") out.push(b.summary)
      if (Array.isArray(b.points))
        out.push(...b.points.filter((p): p is string => typeof p === "string"))
    }
    if (b.type === "card" && typeof b.subtitle === "string")
      out.push(b.subtitle)
  }
  return out
}

/** Pixel differences under this, per channel, are compression noise. */
const NOISE = 32
/**
 * A mean difference per channel at or over this is a change of shade: JPEG
 * at quality 50 averages about 1.7.
 */
const SHADE = 2.5
/** The most pictures one write decodes to look for twins. */
const DECODE_MAX = 24
/** Twins are compared at most this wide, in px: enough for a changed word. */
const COMPARE_WIDTH = 1024

/**
 * Whether 2 pictures of the same size show the same thing: at most 1 pixel
 * in 10,000 (and at least 64) differs by more than compression noise, and
 * on average they differ by less than a shade.
 */
export function samePixels(a: Buffer, b: Buffer, pixels: number): boolean {
  if (a.length !== b.length) return false
  const allowed = Math.max(64, Math.floor(pixels / 10_000))
  let differ = 0
  let sum = 0
  for (let i = 0; i < a.length; i += 3) {
    const r = Math.abs(a[i] - b[i])
    const g = Math.abs(a[i + 1] - b[i + 1])
    const bl = Math.abs(a[i + 2] - b[i + 2])
    sum += r + g + bl
    if (r > NOISE || g > NOISE || bl > NOISE) {
      differ++
      if (differ > allowed) return false
    }
  }
  // A faint change everywhere (a background a shade lighter) is a difference.
  return sum / a.length < SHADE
}

async function rgb(bytes: Buffer): Promise<Buffer | null> {
  try {
    return await sharp(bytes, { limitInputPixels: 40_000_000 })
      .resize({ width: COMPARE_WIDTH, withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .removeAlpha()
      .raw()
      .toBuffer()
  } catch {
    return null
  }
}

/**
 * What stops a page from being stored, and what it should know. Pictures it
 * cannot read (not stored yet, an SVG) are left to the other checks.
 */
export async function checkPictures(
  page: PageLike,
  read: ReadPicture,
  /** Decode pictures to look for twins; read leaves it out. */
  { twins = true }: { twins?: boolean } = {}
): Promise<{ refused: Refusal[]; warnings: string[] }> {
  const refused: Refusal[] = []
  const warnings: string[] = []
  const comparison = isComparison(page)

  // Every picture of an images block, once, with its size.
  const seen = new Map<string, { size: Size; bytes: Buffer }>()
  for (const block of page.blocks.filter((b) => b.type === "images"))
    for (const item of itemsOf(block)) {
      const src = item.src as string
      if (seen.has(src)) continue
      const bytes = await read(src)
      const size = bytes ? sizeOf(bytes.subarray(0, 256 * 1024)) : null
      if (bytes && size) seen.set(src, { size, bytes })
    }

  for (const [src, { size }] of seen) {
    const phone = isPhone(size)
    const min = phone ? MIN_PHONE_WIDTH : MIN_WIDTH
    if (size.width < min)
      refused.push({
        message: `Picture ${src} is ${size.width} px wide; ${phone ? "a phone capture" : "a picture"} needs at least ${min}, or it shows blurred. ${RECAPTURE}`,
        pictures: [src],
        key: `small:${src}`,
      })
    else if (comparison && isWholeWindow(size))
      warnings.push(
        `Picture ${src} looks like a whole window (${size.width}×${size.height}). A comparison shows the part that changed, close up, not the whole page made small.`
      )
  }

  // Twins: pictures of the same size with the same pixels.
  const bySize = new Map<string, string[]>()
  for (const [src, { size }] of seen) {
    const key = `${size.width}x${size.height}`
    bySize.set(key, [...(bySize.get(key) ?? []), src])
  }
  const decoded = new Map<string, Buffer | null>()
  const pixelsOf = async (src: string) => {
    if (!decoded.has(src)) {
      if (decoded.size >= DECODE_MAX) return null
      decoded.set(src, await rgb(seen.get(src)!.bytes))
    }
    return decoded.get(src) ?? null
  }
  for (const group of twins ? bySize.values() : []) {
    if (group.length < 2) continue
    const { width, height } = seen.get(group[0])!.size
    const scale = Math.min(1, COMPARE_WIDTH / width)
    for (let i = 0; i < group.length; i++)
      for (let j = i + 1; j < group.length; j++) {
        const a = await pixelsOf(group[i])
        const b = await pixelsOf(group[j])
        const pixels = Math.round(width * scale) * Math.round(height * scale)
        if (a && b && samePixels(a, b, pixels))
          refused.push({
            message: `Pictures ${group[i]} and ${group[j]} look the same. Show only pictures that differ: drop one, or capture the part where they differ.`,
            pictures: [group[i], group[j]],
            key: `same:${group[i]}|${group[j]}`,
          })
      }
  }

  if (comparison) {
    const body = bodyText(page)
    const total = body.reduce((n, t) => n + units(t), 0)
    if (total > TEXT_MAX)
      refused.push({
        message: `A comparison page holds at most ${TEXT_MAX} words of text outside titles and captions (a CJK character or a Latin word is 1); this one has ${total}. Keep 1 sentence with the conclusion and 1 line under each picture; put the rest in the issue.`,
        pictures: [],
        key: "text",
        amount: total,
      })
    for (const block of page.blocks.filter((b) => b.type === "images"))
      for (const item of itemsOf(block)) {
        const caption = typeof item.caption === "string" ? item.caption : ""
        if (units(caption) > CAPTION_MAX)
          refused.push({
            message: `The caption of ${item.src as string} has ${units(caption)} words; a caption is 1 line, at most ${CAPTION_MAX}.`,
            pictures: [],
            key: `caption:${item.src as string}:${caption}`,
          })
      }
    const words = [
      ...body,
      ...page.blocks.flatMap((b) =>
        b.type === "images"
          ? itemsOf(b).map((i) =>
              typeof i.caption === "string" ? i.caption : ""
            )
          : []
      ),
    ]
      .map((t) => CAPTURE_WORDS.exec(t)?.[0])
      .filter(Boolean)
    if (words.length)
      warnings.push(
        `"${words[0]}": how a picture was taken (the browser, its version, the window size, the tool) does not go on the page. Put it in the issue.`
      )
  }

  return { refused, warnings }
}

/**
 * The refusals an edit adds to a page that had `before`: an old page keeps
 * what it had, and an edit may not make it worse.
 */
export function newRefusals(before: Refusal[], after: Refusal[]): Refusal[] {
  const had = new Map(before.map((r) => [r.key, r]))
  return after.filter((r) => {
    const old = had.get(r.key)
    if (!old) return true
    return r.amount !== undefined && r.amount > (old.amount ?? 0)
  })
}

/** The refusals as the error a write returns. */
export function refusalError(refused: Refusal[]): string {
  return [
    "Nothing was stored. Fix these, then write again:",
    ...refused.map((r, i) => `${i + 1}. ${r.message}`),
  ].join("\n")
}
