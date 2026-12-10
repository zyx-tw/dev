import { open, stat } from "node:fs/promises"

import { videoInfo } from "@/lib/video-size"

export type Size = { width: number; height: number }

/**
 * The size of a picture in pixels, upright: a JPEG's EXIF orientation 5 to 8
 * swaps its sides. PNG, GIF, WebP and JPEG only; an SVG or a file it cannot
 * read has none. It reads the head of the file, never decodes it.
 */
export function sizeOf(head: Buffer): Size | null {
  const b = head
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47)
    return ok(b.readUInt32BE(16), b.readUInt32BE(20))
  if (b.length >= 10 && b.toString("latin1", 0, 4) === "GIF8")
    return ok(b.readUInt16LE(6), b.readUInt16LE(8))
  if (
    b.length >= 30 &&
    b.toString("latin1", 0, 4) === "RIFF" &&
    b.toString("latin1", 8, 12) === "WEBP"
  )
    return webp(b)
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) return jpeg(b)
  return null
}

function ok(width: number, height: number): Size | null {
  return width > 0 && height > 0 ? { width, height } : null
}

function webp(b: Buffer): Size | null {
  const kind = b.toString("latin1", 12, 16)
  if (kind === "VP8X")
    return ok(1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3))
  if (kind === "VP8L" && b[20] === 0x2f) {
    const bits = b.readUInt32LE(21)
    return ok(1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff))
  }
  if (kind === "VP8 " && b.length >= 30)
    return ok(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff)
  return null
}

function jpeg(b: Buffer): Size | null {
  let orientation = 1
  let at = 2
  while (at + 4 <= b.length) {
    if (b[at] !== 0xff) return null
    const marker = b[at + 1]
    if (marker === 0xff) {
      at += 1
      continue
    }
    const length = b.readUInt16BE(at + 2)
    if (marker === 0xe1) orientation = exifOrientation(b, at + 4, length - 2)
    // SOF0 to SOF15, except DHT (c4), JPG (c8) and DAC (cc).
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      if (at + 9 > b.length) return null
      const height = b.readUInt16BE(at + 5)
      const width = b.readUInt16BE(at + 7)
      return orientation >= 5 && orientation <= 8
        ? ok(height, width)
        : ok(width, height)
    }
    at += 2 + length
  }
  return null
}

function exifOrientation(b: Buffer, start: number, length: number): number {
  const end = Math.min(start + length, b.length)
  if (end - start < 14 || b.toString("latin1", start, start + 4) !== "Exif")
    return 1
  const tiff = start + 6
  const little = b.toString("latin1", tiff, tiff + 2) === "II"
  const u16 = (i: number) => (little ? b.readUInt16LE(i) : b.readUInt16BE(i))
  const u32 = (i: number) => (little ? b.readUInt32LE(i) : b.readUInt32BE(i))
  const ifd = tiff + u32(tiff + 4)
  if (ifd + 2 > end) return 1
  const count = u16(ifd)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > end) return 1
    if (u16(entry) === 0x0112) return u16(entry + 8)
  }
  return 1
}

/** The head read from a file: a JPEG's EXIF block can hold a big thumbnail. */
const HEAD = 256 * 1024

const cache = new Map<string, { key: string; size: Size | null }>()

/** The size of a picture file, cached until the file changes. */
export async function fileSize(path: string): Promise<Size | null> {
  try {
    const info = await stat(path)
    const key = `${info.mtimeMs}:${info.size}`
    const hit = cache.get(path)
    if (hit?.key === key) return hit.size
    const file = await open(path, "r")
    try {
      const head = Buffer.alloc(Math.min(HEAD, info.size))
      await file.read(head, 0, head.length, 0)
      const size = sizeOf(head)
      if (cache.size > 4096) cache.clear()
      cache.set(path, { key, size })
      return size
    } finally {
      await file.close()
    }
  } catch {
    return null
  }
}

const OWN = /^[a-z0-9-]+\.(png|jpg|jpeg|webp|gif)$/
const SITE =
  /^https:\/\/dev\.zyx\.tw\/([a-z0-9-]{1,64})\/([a-z0-9-]+\.(?:png|jpg|jpeg|webp|gif))$/

type Where = (id: string, name: string) => Promise<string | null>

const OWN_VIDEO = /^[a-z0-9-]+\.mp4$/
const SITE_VIDEO =
  /^https:\/\/dev\.zyx\.tw\/([a-z0-9-]{1,64})\/([a-z0-9-]+\.mp4)$/

/** A `video` block with `width`, `height` and `duration` read from its MP4; what the writer gave stays. */
async function withVideoSize<T extends { [field: string]: unknown }>(
  id: string,
  block: T,
  where: Where
): Promise<T> {
  const { src, width, height, duration } = block
  if (
    typeof width === "number" &&
    typeof height === "number" &&
    typeof duration === "number"
  )
    return block
  if (typeof src !== "string") return block
  const site = SITE_VIDEO.exec(src)
  const path = OWN_VIDEO.test(src)
    ? await where(id, src)
    : site
      ? await where(site[1], site[2])
      : null
  const info = path ? await videoInfo(path) : null
  if (!info) return block
  const size =
    typeof width === "number" && typeof height === "number"
      ? {}
      : { width: info.width, height: info.height }
  const length =
    typeof duration === "number" || info.duration === undefined
      ? {}
      : { duration: info.duration }
  return { ...block, ...size, ...length }
}

/**
 * The tree with each `images` item's `width` and `height` (SPEC.md,
 * Pictures) and each `video`'s size and length (Videos), read from the
 * files stored with the page, so both renderers
 * reserve a picture's space before it loads. A size the writer gave stays.
 * The stored page is not changed.
 */
export async function withPictureSizes<
  T extends { blocks: { type: string; [field: string]: unknown }[] },
>(id: string, page: T, where: Where): Promise<T> {
  const blocks = await Promise.all(
    page.blocks.map(async (block) => {
      if (block.type === "video") return withVideoSize(id, block, where)
      if (block.type !== "images" || !Array.isArray(block.items)) return block
      const items = await Promise.all(
        block.items.map(async (item: unknown) => {
          if (typeof item !== "object" || item === null) return item
          const { src, width, height } = item as Record<string, unknown>
          if (typeof width === "number" && typeof height === "number")
            return item
          if (typeof src !== "string") return item
          const site = SITE.exec(src)
          const path = OWN.test(src)
            ? await where(id, src)
            : site
              ? await where(site[1], site[2])
              : null
          const size = path ? await fileSize(path) : null
          return size ? { ...item, ...size } : item
        })
      )
      return { ...block, items }
    })
  )
  return { ...page, blocks }
}
