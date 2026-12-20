import { target } from "@/lib/page-place"
import type { Tree } from "@/lib/page/tree"
import type { Stored } from "@/lib/pages"

/** The home map fills this many columns, newest first, row by row. */
const COLUMNS = 4

/**
 * The home map: one card per page that is not a draft, and a line for every
 * edge from one page to another. Every page keeps its place by updated time,
 * newest first, linked or not: a line never pins a page ahead of newer ones.
 */
export function pageMap(pages: Stored[]): Tree {
  const shown = pages
    .filter((p) => !p.page.draft)
    .sort((a, b) => b.updated.getTime() - a.updated.getTime())
  const ids = new Set(shown.map((p) => p.id))
  const edges: { from: string; to: string }[] = []
  const seen = new Set<string>()
  for (const { id, page } of shown)
    for (const edge of page.edges ?? []) {
      const to =
        typeof edge === "object" && edge !== null
          ? (edge as { to?: unknown }).to
          : undefined
      const t = typeof to === "string" ? target(to) : null
      if (t?.kind !== "page" || t.page === id || !ids.has(t.page)) continue
      const key = `${id}>${t.page}`
      if (seen.has(key)) continue
      seen.add(key)
      edges.push({ from: id, to: t.page })
    }
  // Cards fill the columns row by row, so the
  // phone list and every column read newest first.
  return {
    v: 1,
    layout: "article",
    title: "Dev",
    blocks: shown.map(({ id, page, updated }, i) => ({
      type: "card",
      id,
      title: page.title || id,
      subtitle: updated.toISOString().slice(0, 10),
      col: i % COLUMNS,
    })),
    edges,
  }
}
