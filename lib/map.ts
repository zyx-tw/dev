import { target } from "@/lib/page-place"
import type { Tree } from "@/lib/page/tree"
import type { Stored } from "@/lib/pages"

/** Pages with no lines to other pages fill this many columns, newest first. */
const LOOSE_COLUMNS = 4

/**
 * The home map: one card per page that is not a draft, and a line for every
 * edge from one page to another. Linked pages take columns by their lines;
 * the rest fill the columns after them, newest first.
 */
export function pageMap(pages: Stored[]): Tree {
  const shown = pages.filter((p) => !p.page.draft)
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
  const linked = new Set(edges.flatMap((e) => [e.from, e.to]))

  // Linked pages first, sources before their targets, so columns follow lines.
  const order = [
    ...shown.filter((p) => linked.has(p.id)),
    ...shown.filter((p) => !linked.has(p.id)),
  ]
  const depth = new Map<string, number>()
  for (const p of order.filter((p) => linked.has(p.id))) {
    const into = edges.filter((e) => e.to === p.id).map((e) => e.from)
    depth.set(
      p.id,
      into.length ? Math.max(...into.map((f) => depth.get(f) ?? 0)) + 1 : 0
    )
  }
  const first = linked.size ? Math.max(...depth.values()) + 1 : 0
  let loose = 0

  return {
    v: 1,
    layout: "article",
    title: "Dev",
    blocks: order.map(({ id, page, updated }) => ({
      type: "card",
      id,
      title: page.title || id,
      subtitle: updated.toISOString().slice(0, 10),
      col: linked.has(id)
        ? (depth.get(id) ?? 0)
        : first + (loose++ % LOOSE_COLUMNS),
    })),
    edges,
  }
}
