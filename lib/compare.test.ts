import { describe, expect, test } from "bun:test"
import sharp from "sharp"

import {
  checkPictures,
  isComparison,
  isPhone,
  newRefusals,
  units,
  type ReadPicture,
} from "@/lib/compare"

/** A flat picture with an optional dark box: a stand-in for a capture. */
async function png(
  width: number,
  height: number,
  box?: { left: number; top: number; size: number }
) {
  const base = sharp({
    create: { width, height, channels: 3, background: "#f4f4f0" },
  })
  if (!box) return base.png().toBuffer()
  const dark = await sharp({
    create: {
      width: box.size,
      height: box.size,
      channels: 3,
      background: "#202020",
    },
  })
    .png()
    .toBuffer()
  return base
    .composite([{ input: dark, left: box.left, top: box.top }])
    .png()
    .toBuffer()
}

const reader =
  (files: Record<string, Buffer>): ReadPicture =>
  async (src) =>
    files[src] ?? null

const pair = (a: string, b: string, captions = ["A", "B"]) => ({
  blocks: [
    { type: "text", md: "A keeps the band; pick A or B." },
    {
      type: "images",
      items: [
        { src: a, caption: captions[0] },
        { src: b, caption: captions[1] },
      ],
    },
  ],
})

describe("words", () => {
  test("a CJK character or a Latin word is 1", () => {
    expect(units("上緣固定 OK, 2 corners")).toBe(4 + 3)
  })
  test("a phone capture is portrait or 2 to 3 times a phone width", () => {
    expect(isPhone({ width: 1170, height: 2532 })).toBe(true)
    expect(isPhone({ width: 780, height: 240 })).toBe(true)
    expect(isPhone({ width: 1000, height: 240 })).toBe(false)
  })
  test("a comparison has 2 pictures side by side", () => {
    expect(isComparison(pair("a.png", "b.png"))).toBe(true)
    expect(isComparison({ blocks: [{ type: "text", md: "x" }] })).toBe(false)
  })
})

describe("checkPictures", () => {
  test("sharp, different pictures and a short text pass", async () => {
    const files = {
      "a.png": await png(1600, 600, { left: 10, top: 10, size: 200 }),
      "b.png": await png(1600, 600),
    }
    const { refused } = await checkPictures(
      pair("a.png", "b.png"),
      reader(files)
    )
    expect(refused).toEqual([])
  })

  test("a 1x desktop strip and a 1x phone strip are refused", async () => {
    const files = {
      "a.png": await png(1000, 120),
      "b.png": await png(390, 120),
    }
    const { refused } = await checkPictures(
      pair("a.png", "b.png"),
      reader(files)
    )
    expect(refused.map((r) => r.pictures)).toEqual([["a.png"], ["b.png"]])
    expect(refused[0].message).toContain("2x density")
  })

  test("2 pictures that look the same are refused", async () => {
    const files = {
      "a.png": await png(1600, 600, { left: 10, top: 10, size: 200 }),
      "b.png": await png(1600, 600, { left: 10, top: 10, size: 200 }),
    }
    const { refused } = await checkPictures(
      pair("a.png", "b.png"),
      reader(files)
    )
    expect(refused).toHaveLength(1)
    expect(refused[0].message).toContain("look the same")
  })

  test("the same picture compressed again is the same", async () => {
    const picture = await png(1600, 600, { left: 10, top: 10, size: 200 })
    const files = {
      "a.png": picture,
      "b.jpg": await sharp(picture).jpeg({ quality: 50 }).toBuffer(),
    }
    const { refused } = await checkPictures(
      pair("a.png", "b.jpg"),
      reader(files)
    )
    expect(refused.map((r) => r.key)).toEqual(["same:a.png|b.jpg"])
  })

  test("a background a shade lighter is not the same", async () => {
    const files = {
      "a.png": await png(1600, 600, { left: 10, top: 10, size: 200 }),
      "b.png": await sharp(
        await png(1600, 600, { left: 10, top: 10, size: 200 })
      )
        .linear(1, -4)
        .png()
        .toBuffer(),
    }
    const { refused } = await checkPictures(
      pair("a.png", "b.png"),
      reader(files)
    )
    expect(refused).toEqual([])
  })

  test("a small real difference is not the same", async () => {
    const files = {
      "a.png": await png(1600, 600, { left: 10, top: 10, size: 40 }),
      "b.png": await png(1600, 600, { left: 60, top: 10, size: 40 }),
    }
    const { refused } = await checkPictures(
      pair("a.png", "b.png"),
      reader(files)
    )
    expect(refused).toEqual([])
  })

  test("too much text and a long caption are refused, capture words warned", async () => {
    const files = {
      "a.png": await png(1600, 600, { left: 10, top: 10, size: 200 }),
      "b.png": await png(1600, 600),
    }
    const page = pair("a.png", "b.png", ["A ".repeat(40), "B"]) as ReturnType<
      typeof pair
    >
    page.blocks.push({
      type: "text",
      md: "截圖：Chromium 390 與 1440 寬。" + "說明很多的字".repeat(20),
    })
    const { refused, warnings } = await checkPictures(page, reader(files))
    const all = refused.map((r) => r.message).join("\n")
    expect(all).toContain("at most 40 words")
    expect(all).toContain("caption")
    expect(warnings.join("\n")).toContain("does not go on the page")
  })

  test("a report with headings may hold pictures side by side", async () => {
    const files = {
      "a.png": await png(1600, 600, { left: 10, top: 10, size: 200 }),
      "b.png": await png(1600, 600),
    }
    const page = pair("a.png", "b.png")
    page.blocks[0] = {
      type: "text",
      md: "## Goal\n\n" + "很多的字".repeat(30) + "\n\n## Plan\n\nmore",
    }
    expect(isComparison(page)).toBe(false)
    const { refused } = await checkPictures(page, reader(files))
    expect(refused).toEqual([])
  })

  test("a relation map may hold pictures side by side", () => {
    const page = {
      ...pair("a.png", "b.png"),
      edges: [{ from: "b1", to: "b2" }],
    }
    page.blocks[0] = { type: "text", md: "很多的字".repeat(30) }
    expect(isComparison(page)).toBe(false)
  })

  test("an edit is refused only for what it adds", () => {
    const old = [
      { message: "small", pictures: ["a.png"], key: "small:a.png" },
      { message: "text", pictures: [], key: "text", amount: 90 },
    ]
    expect(newRefusals(old, old)).toEqual([])
    expect(
      newRefusals(old, [{ ...old[1], amount: 95 }]).map((r) => r.key)
    ).toEqual(["text"])
    expect(
      newRefusals(old, [
        { message: "small", pictures: ["b.png"], key: "small:b.png" },
      ])
    ).toHaveLength(1)
  })

  test("a whole window on a comparison page is a warning", async () => {
    const files = {
      "a.png": await png(2560, 1600, { left: 10, top: 10, size: 200 }),
      "b.png": await png(2560, 1600),
    }
    const { refused, warnings } = await checkPictures(
      pair("a.png", "b.png"),
      reader(files)
    )
    expect(refused).toEqual([])
    expect(warnings).toHaveLength(2)
  })

  test("a picture not stored yet is left to the other checks", async () => {
    const { refused } = await checkPictures(pair("a.png", "b.png"), reader({}))
    expect(refused).toEqual([])
  })
})
