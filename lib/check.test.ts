import { describe, expect, it } from "bun:test"
import { markdownImage } from "@/lib/check"

describe("markdownImage", () => {
  it("finds a Markdown image with a stored file name", () => {
    expect(markdownImage("![a shot](snap.jpg)")).toBe("snap.jpg")
  })
  it("finds one with a URL inside a paragraph", () => {
    expect(markdownImage("See ![x](https://dev.zyx.tw/a/b.png) here")).toBe(
      "https://dev.zyx.tw/a/b.png"
    )
  })
  it("ignores links and images inside code", () => {
    expect(markdownImage("[a link](b.html)")).toBeNull()
    expect(markdownImage("`![x](y.png)`")).toBeNull()
    expect(markdownImage("```md\n![x](y.png)\n```")).toBeNull()
  })
})
