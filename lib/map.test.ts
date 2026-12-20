import { describe, expect, test } from "bun:test"
import { pageMap } from "./map"
import type { Stored } from "./pages"

function stored(
  id: string,
  day: number,
  extra: Partial<Stored["page"]> = {}
): Stored {
  return {
    id,
    kind: "page.json",
    source: "",
    page: { v: 1, layout: "article", title: id, blocks: [], ...extra },
    errors: [],
    updated: new Date(Date.UTC(2026, 11, day)),
  } as Stored
}

describe("pageMap", () => {
  const pages = [
    stored("old-source", 9, { edges: [{ from: "b1", to: "/old-target" }] }),
    stored("old-target", 9),
    stored("today-a", 20),
    stored("today-b", 20),
    stored("yesterday", 19),
    stored("draft", 21, { draft: true }),
  ]

  test("orders every page newest first, linked or not", () => {
    const map = pageMap(pages)
    const ids = map.blocks.map((b) => (b as unknown as { id: string }).id)
    expect(ids.slice(0, 3)).toEqual(["today-a", "today-b", "yesterday"])
    expect(ids.slice(3).sort()).toEqual(["old-source", "old-target"])
    expect(ids).not.toContain("draft")
  })

  test("fills the columns row by row", () => {
    const cols = pageMap(pages).blocks.map(
      (b) => (b as unknown as { col: number }).col
    )
    expect(cols).toEqual([0, 1, 2, 3, 0])
  })

  test("still draws the line between linked pages", () => {
    expect(pageMap(pages).edges).toEqual([
      { from: "old-source", to: "old-target" },
    ])
  })
})
