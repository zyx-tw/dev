import { expect, test } from "bun:test"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { sizeOf, withPictureSizes } from "./picture-size"

const png = (w: number, h: number) => {
  const b = Buffer.alloc(33)
  b.writeUInt32BE(0x89504e47, 0)
  b.writeUInt32BE(0x0d0a1a0a, 4)
  b.writeUInt32BE(13, 8)
  b.write("IHDR", 12, "latin1")
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}

/** A JPEG with an EXIF orientation (big-endian TIFF) and a SOF0 of w x h. */
const jpeg = (w: number, h: number, orientation?: number) => {
  const parts = [Buffer.from([0xff, 0xd8])]
  if (orientation) {
    const tiff = Buffer.alloc(8 + 2 + 12 + 4)
    tiff.write("MM", 0, "latin1")
    tiff.writeUInt16BE(42, 2)
    tiff.writeUInt32BE(8, 4)
    tiff.writeUInt16BE(1, 8)
    tiff.writeUInt16BE(0x0112, 10)
    tiff.writeUInt16BE(3, 12)
    tiff.writeUInt32BE(1, 14)
    tiff.writeUInt16BE(orientation, 18)
    const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff])
    const head = Buffer.from([0xff, 0xe1, 0, 0])
    head.writeUInt16BE(body.length + 2, 2)
    parts.push(head, body)
  }
  const sof = Buffer.from([0xff, 0xc0, 0, 17, 8, 0, 0, 0, 0, 3])
  sof.writeUInt16BE(h, 5)
  sof.writeUInt16BE(w, 7)
  parts.push(sof, Buffer.alloc(16))
  return Buffer.concat(parts)
}

test("reads PNG, GIF, WebP and JPEG sizes", () => {
  expect(sizeOf(png(922, 2000))).toEqual({ width: 922, height: 2000 })
  const gif = Buffer.from("GIF89a\x40\x01\xf0\x00", "latin1")
  expect(sizeOf(gif)).toEqual({ width: 320, height: 240 })
  const webp = Buffer.alloc(30)
  webp.write("RIFF", 0, "latin1")
  webp.write("WEBPVP8X", 8, "latin1")
  webp.writeUIntLE(1999, 24, 3)
  webp.writeUIntLE(1299, 27, 3)
  expect(sizeOf(webp)).toEqual({ width: 2000, height: 1300 })
  expect(sizeOf(jpeg(2000, 1300))).toEqual({ width: 2000, height: 1300 })
  expect(sizeOf(Buffer.from("<svg/>"))).toBeNull()
})

test("a JPEG turned by EXIF reports its upright size", () => {
  expect(sizeOf(jpeg(1600, 1200, 6))).toEqual({ width: 1200, height: 1600 })
  expect(sizeOf(jpeg(1600, 1200, 3))).toEqual({ width: 1600, height: 1200 })
})

test("fills images items from stored files and keeps the writer's size", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sizes-"))
  writeFileSync(join(dir, "tall.png"), png(922, 2000))
  const where = async (_id: string, name: string) =>
    name === "tall.png" ? join(dir, name) : null
  const page = {
    blocks: [
      { type: "text", md: "x" },
      {
        type: "images",
        items: [
          { src: "tall.png" },
          { src: "https://dev.zyx.tw/other/tall.png" },
          { src: "tall.png", width: 3, height: 2 },
          { src: "missing.png" },
          { src: "https://example.com/tall.png" },
        ],
      },
    ],
  }
  const out = await withPictureSizes("p", page, where)
  expect(out.blocks[1].items).toEqual([
    { src: "tall.png", width: 922, height: 2000 },
    { src: "https://dev.zyx.tw/other/tall.png", width: 922, height: 2000 },
    { src: "tall.png", width: 3, height: 2 },
    { src: "missing.png" },
    { src: "https://example.com/tall.png" },
  ])
  expect(page.blocks[1].items?.[0]).toEqual({ src: "tall.png" })
})
