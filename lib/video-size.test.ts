import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { withPictureSizes } from "./picture-size"
import { fromMoov, videoInfo } from "./video-size"

const fixtures = join(import.meta.dir, "fixtures")

test("an MP4 with moov after its media has its size and length", async () => {
  // ffmpeg writes moov at the end unless asked not to, as most cameras do.
  expect(await videoInfo(join(fixtures, "portrait.mp4"))).toEqual({
    width: 72,
    height: 128,
    duration: 1.5,
  })
})

test("a quarter turn swaps the sides", async () => {
  expect(await videoInfo(join(fixtures, "turned.mp4"))).toEqual({
    width: 128,
    height: 72,
    duration: 1.5,
  })
})

test("a file that is not an MP4 has none", async () => {
  expect(await videoInfo(join(import.meta.dir, "video-size.ts"))).toBeNull()
  expect(await videoInfo(join(fixtures, "missing.mp4"))).toBeNull()
  expect(fromMoov(Buffer.alloc(0))).toBeNull()
})

test("the tree carries a video's size and length; what the writer gave stays", async () => {
  const where = async (_id: string, name: string) =>
    name === "portrait.mp4" ? join(fixtures, name) : null
  const page: { blocks: { type: string; [field: string]: unknown }[] } = {
    blocks: [
      { type: "video", src: "portrait.mp4" },
      { type: "video", src: "https://dev.zyx.tw/other/portrait.mp4" },
      { type: "video", src: "portrait.mp4", width: 9, height: 16 },
      { type: "video", src: "clip.webm" },
    ],
  }
  const { blocks } = await withPictureSizes("page", page, where)
  expect(blocks).toEqual([
    {
      type: "video",
      src: "portrait.mp4",
      width: 72,
      height: 128,
      duration: 1.5,
    },
    {
      type: "video",
      src: "https://dev.zyx.tw/other/portrait.mp4",
      width: 72,
      height: 128,
      duration: 1.5,
    },
    { type: "video", src: "portrait.mp4", width: 9, height: 16, duration: 1.5 },
    { type: "video", src: "clip.webm" },
  ])
  expect(readFileSync(join(fixtures, "portrait.mp4")).length).toBeLessThan(
    20000
  )
})
