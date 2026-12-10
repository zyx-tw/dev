import { open, stat } from "node:fs/promises"

export type VideoInfo = { width: number; height: number; duration?: number }

/** The most of `moov` read into memory: an index this big is a broken file. */
const MOOV = 32 * 1024 * 1024

type Box = { type: string; start: number; end: number }

/** The boxes in `b` from `start` to `end`, each with where its content starts. */
function boxes(b: Buffer, start: number, end: number): Box[] {
  const out: Box[] = []
  let at = start
  while (at + 8 <= end) {
    let size = b.readUInt32BE(at)
    const type = b.toString("latin1", at + 4, at + 8)
    let header = 8
    if (size === 1) {
      if (at + 16 > end) break
      size = Number(b.readBigUInt64BE(at + 8))
      header = 16
    } else if (size === 0) size = end - at
    if (size < header || at + size > end) break
    out.push({ type, start: at + header, end: at + size })
    at += size
  }
  return out
}

const fixed = (b: Buffer, at: number) => b.readInt32BE(at) / 65536

/**
 * The size and length of an MP4 from its `moov` box: the first track with a
 * picture (`tkhd` width and height), upright after its rotation matrix, and
 * the movie's duration in seconds (`mvhd`). Null when `moov` has no picture.
 */
export function fromMoov(moov: Buffer): VideoInfo | null {
  let duration: number | undefined
  let size: { width: number; height: number } | undefined
  for (const box of boxes(moov, 0, moov.length)) {
    if (box.type === "mvhd") {
      const v1 = moov[box.start] === 1
      const at = box.start + 4 + (v1 ? 16 : 8)
      if (at + (v1 ? 12 : 8) > box.end) continue
      const scale = moov.readUInt32BE(at)
      const length = v1
        ? Number(moov.readBigUInt64BE(at + 4))
        : moov.readUInt32BE(at + 4)
      if (scale > 0 && length > 0)
        duration = Math.round((length / scale) * 1000) / 1000
    }
    if (box.type === "trak" && !size) {
      const tkhd = boxes(moov, box.start, box.end).find(
        (b) => b.type === "tkhd"
      )
      if (!tkhd) continue
      const v1 = moov[tkhd.start] === 1
      // version and flags, times, track id, reserved, duration, reserved,
      // layer, group, volume, reserved: then the matrix, width and height.
      const matrix = tkhd.start + 4 + (v1 ? 32 : 20) + 16
      if (matrix + 44 > tkhd.end) continue
      const width = Math.round(fixed(moov, matrix + 36))
      const height = Math.round(fixed(moov, matrix + 40))
      if (width <= 0 || height <= 0) continue
      const a = fixed(moov, matrix)
      const b = fixed(moov, matrix + 4)
      // A quarter turn (a 0, b 1 or -1) stands the picture on its side.
      const turned = Math.abs(a) < 0.5 && Math.abs(b) > 0.5
      size = turned ? { width: height, height: width } : { width, height }
    }
  }
  return size ? { ...size, ...(duration ? { duration } : {}) } : null
}

const cache = new Map<string, { key: string; info: VideoInfo | null }>()

/**
 * The size and length of an MP4 file, read from its `moov` box wherever it
 * sits (a camera writes it after the media), with positioned reads only.
 * Cached until the file changes. A WebM or a file it cannot read has none.
 */
export async function videoInfo(path: string): Promise<VideoInfo | null> {
  try {
    const { mtimeMs, size } = await stat(path)
    const key = `${mtimeMs}:${size}`
    const hit = cache.get(path)
    if (hit?.key === key) return hit.info
    const file = await open(path, "r")
    let info: VideoInfo | null = null
    try {
      const head = Buffer.alloc(16)
      let at = 0
      while (at + 8 <= size) {
        const { bytesRead } = await file.read(head, 0, 16, at)
        if (bytesRead < 8) break
        let length = head.readUInt32BE(0)
        const type = head.toString("latin1", 4, 8)
        let header = 8
        if (length === 1 && bytesRead >= 16) {
          length = Number(head.readBigUInt64BE(8))
          header = 16
        } else if (length === 0) length = size - at
        if (length < header) break
        if (type === "moov") {
          const body = Math.min(length - header, MOOV, size - at - header)
          const moov = Buffer.alloc(body)
          await file.read(moov, 0, body, at + header)
          info = fromMoov(moov)
          break
        }
        at += length
      }
    } finally {
      await file.close()
    }
    if (cache.size > 1024) cache.clear()
    cache.set(path, { key, info })
    return info
  } catch {
    return null
  }
}
