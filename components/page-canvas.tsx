"use client"

import * as React from "react"

import {
  place,
  type CanvasPage,
  type Placed,
  type PlacedEdge,
  type Target,
} from "../lib/page-place"
import { cn } from "../lib/utils"
import { PageBlock, type Block, type Resolvers } from "./page-blocks"

/**
 * A page drawn as a canvas (Page format v1, SPEC.md "Canvas"): every block a
 * card on a dot grid, edges as lines between them, pan and zoom. The same
 * blocks are a list on a phone, and each opens as a reading page. The app
 * owns the corners, the addresses and what a page card says.
 */

export type { CanvasPage }

/** What the app knows about another page that an edge leads to. */
export type PageInfo = { title: string } | null

export type CanvasLinks = Resolvers & {
  /** The address of a block's reading page. */
  readHref: (block: string) => string
  /** The address of an edge's target off this page. */
  targetHref: (target: Target) => string
  /** The title of another page, or null when there is none. */
  pageInfo?: (page: string) => PageInfo
  /** Follows a link inside the app; the default loads the address. */
  navigate?: (href: string) => void
}

const COL_GAP = 128
const ROW_GAP = 48
const STUB_W = 240
const PAD = 72
/**
 * Whether an element between `from` and `card` can still scroll by this
 * wheel delta: then the browser scrolls it.
 */
function scrollsWithin(from: Element, card: Element, dx: number, dy: number) {
  for (
    let el: Element | null = from;
    el && el !== card.parentElement;
    el = el.parentElement
  ) {
    const st = getComputedStyle(el)
    if (
      dy !== 0 &&
      /auto|scroll/.test(st.overflowY) &&
      el.scrollHeight > el.clientHeight
    ) {
      const top = el.scrollTop
      if (
        (dy < 0 && top > 0) ||
        (dy > 0 && top + el.clientHeight < el.scrollHeight - 1)
      )
        return true
    }
    if (
      dx !== 0 &&
      /auto|scroll/.test(st.overflowX) &&
      el.scrollWidth > el.clientWidth
    ) {
      const left = el.scrollLeft
      if (
        (dx < 0 && left > 0) ||
        (dx > 0 && left + el.clientWidth < el.scrollWidth - 1)
      )
        return true
    }
  }
  return false
}

/** The smallest zoom at which body text still reads. */
const LEGIBLE = 0.75
/** Where the first view puts the top of the page, under the top corners. */
const TOP = 64
const MIN_ZOOM = 0.1
const MAX_ZOOM = 2

type Box = { x: number; y: number; w: number; h: number }
type Stub = { key: string; target: Target; title: string; href: string }
type View = { x: number; y: number; k: number }

/** The canvas, or the list on a phone, with a switch the app puts in a corner. */
export function PageCanvas({
  page,
  links,
  mode,
  open = "entry",
  storageKey,
  className,
}: {
  page: CanvasPage
  links: CanvasLinks
  /** "canvas" or "list"; undefined follows the screen: a list below 640px. */
  mode?: "canvas" | "list"
  /**
   * The first view on a wide screen: "entry" opens on the page's entry block
   * at a size that reads, "fit" shows the whole page (a map of pages).
   */
  open?: "entry" | "fit"
  /** Where the view is kept, so back returns to the same place. */
  storageKey?: string
  className?: string
}) {
  const placed = React.useMemo(() => place(page), [page])
  const stubs = React.useMemo(
    () => stubsOf(placed.edges, links),
    [placed, links]
  )
  const canvas = (
    <Canvas
      sortable={page.layout === "table"}
      blocks={placed.blocks}
      edges={placed.edges}
      entry={placed.entry}
      open={open}
      stubs={stubs}
      links={links}
      storageKey={storageKey}
    />
  )
  const list = (
    <BlockList
      sortable={page.layout === "table"}
      blocks={placed.blocks}
      entry={placed.entry}
      edges={placed.edges}
      stubs={stubs}
      links={links}
    />
  )
  return (
    <div data-slot="page-canvas" className={cn("contents", className)}>
      {mode === "canvas" ? (
        canvas
      ) : mode === "list" ? (
        list
      ) : (
        <>
          <div className="max-sm:hidden">{canvas}</div>
          <div className="sm:hidden">{list}</div>
        </>
      )}
    </div>
  )
}

function stubsOf(edges: PlacedEdge[], links: CanvasLinks): Stub[] {
  const out = new Map<string, Stub>()
  for (const e of edges) {
    if (e.to.kind === "block" || out.has(e.raw)) continue
    const info = e.to.kind === "page" ? links.pageInfo?.(e.to.page) : null
    out.set(e.raw, {
      key: e.raw,
      target: e.to,
      title: info?.title || (e.to.kind === "page" ? e.to.page : e.to.path),
      href: links.targetHref(e.to),
    })
  }
  return [...out.values()]
}

type Size = { w: number; h: number }

/**
 * Lays the measured blocks out: columns left to right, each top to bottom.
 * A block that an edge reaches from a column on its left starts no higher
 * than that block, so a detail sits beside its topic.
 */
function arrange(
  blocks: Placed[],
  edges: PlacedEdge[],
  stubs: Stub[],
  sizes: Map<string, Size>
): Map<string, Box> {
  const cols = new Map<number, string[]>()
  for (const b of blocks) cols.set(b.col, [...(cols.get(b.col) ?? []), b.id])
  const last = cols.size ? Math.max(...cols.keys()) : -1
  if (stubs.length)
    cols.set(
      last + 1,
      stubs.map((s) => `stub:${s.key}`)
    )
  const into = new Map<string, string[]>()
  for (const e of edges) {
    const to = e.to.kind === "block" ? e.to.id : `stub:${e.raw}`
    into.set(to, [...(into.get(to) ?? []), e.from])
  }
  const order = [...cols.keys()].sort((a, b) => a - b)
  const boxes = new Map<string, Box>()
  let x = 0
  for (const c of order) {
    const items = cols.get(c)!
    let width = 0
    let y = 0
    for (const id of items) {
      const { w, h } = sizes.get(id) ?? { w: 0, h: 0 }
      // Sources already placed are in columns to the left.
      const from = (into.get(id) ?? [])
        .map((s) => boxes.get(s)?.y)
        .filter((v): v is number => v !== undefined)
      if (from.length) y = Math.max(y, Math.min(...from))
      boxes.set(id, { x, y, w, h })
      y += h + ROW_GAP
      width = Math.max(width, w)
    }
    x += width + COL_GAP
  }
  return boxes
}

/**
 * The line from a block's right side to the target's left side. Its vertical
 * runs sit in the gaps between columns, and a run across other columns takes
 * a row where none of their cards stand, so it never runs through a card.
 * A line back to the same column or one on its left goes around the right
 * side: out through the gap right of the source's column, down the gap right
 * of the target's.
 */
function route(
  a: Box,
  b: Box,
  all: Box[]
): { d: string; label: [number, number] } {
  const y1 = a.y + Math.min(a.h / 2, 40)
  const y2 = b.y + Math.min(b.h / 2, 40)
  // Cards of one column share their left edge; the gap starts at the widest.
  const right = (c: Box) =>
    Math.max(...all.filter((o) => o.x === c.x).map((o) => o.x + o.w))
  // The free row nearest both ends among the cards between two gaps.
  const across = (from: number, to: number) => {
    const free = (y: number) =>
      all.every(
        (o) => o.x + o.w < from || o.x > to || y < o.y - 8 || y > o.y + o.h + 8
      )
    // Above every card is always free.
    let y = Math.min(...all.map((o) => o.y)) - ROW_GAP / 2
    const cost = (v: number) => Math.abs(v - y1) + Math.abs(v - y2)
    for (const o of all)
      for (const v of [y2, y1, o.y - ROW_GAP / 2, o.y + o.h + ROW_GAP / 2])
        if (free(v) && cost(v) < cost(y)) y = v
    return y
  }
  if (b.x > a.x) {
    const x1 = a.x + a.w
    const x2 = b.x
    // The gap after the source's column and the gap before the target's.
    const between = all.filter((o) => o.x > a.x && o.x < b.x)
    const next = Math.min(x2, ...between.map((o) => o.x))
    const g1 = Math.round((right(a) + next) / 2)
    if (!between.length)
      return {
        d: `M${x1} ${y1}H${g1}V${y2}H${x2 - 6}`,
        label: [g1 + 8, (y1 + y2) / 2],
      }
    const prev = Math.max(...between.map((o) => o.x + o.w))
    const g2 = Math.round((prev + x2) / 2)
    const y = across(g1, g2)
    return {
      d: `M${x1} ${y1}H${g1}V${y}H${g2}V${y2}H${x2 - 6}`,
      label: [g2 + 8, (y + y2) / 2],
    }
  }
  const xa = right(a) + 32
  if (b.x === a.x)
    return {
      d: `M${a.x + a.w} ${y1}H${xa}V${y2}H${b.x + b.w + 6}`,
      label: [xa + 8, (y1 + y2) / 2],
    }
  const xb = right(b) + 32
  const y = across(xb, xa)
  return {
    d: `M${a.x + a.w} ${y1}H${xa}V${y}H${xb}V${y2}H${b.x + b.w + 6}`,
    label: [xa + 8, (y1 + y) / 2],
  }
}

function Canvas({
  sortable,
  blocks,
  edges,
  entry,
  open,
  stubs,
  links,
  storageKey,
}: {
  /** Table columns sort on a click (the table layout). */
  sortable: boolean
  blocks: Placed[]
  edges: PlacedEdge[]
  entry?: string
  open: "entry" | "fit"
  stubs: Stub[]
  links: CanvasLinks
  storageKey?: string
}) {
  const stage = React.useRef<HTMLDivElement>(null)
  const world = React.useRef<HTMLDivElement>(null)
  const nodes = React.useRef(new Map<string, HTMLElement>())
  const [boxes, setBoxes] = React.useState<Map<string, Box> | null>(null)
  const view = React.useRef<View>({ x: 0, y: 0, k: 1 })
  const placedOnce = React.useRef(false)

  const grid = React.useRef<HTMLDivElement>(null)
  const frame = React.useRef(0)
  const settle = React.useRef<ReturnType<typeof setTimeout>>(undefined)

  // One write per frame, to two layers only: the world (a transform) and the
  // dot grid beside it. Nothing is set on an element that holds the blocks,
  // so a move restyles 2 elements, not every one in every block. While the
  // view moves the world stays one layer the compositor moves and scales;
  // once it rests it draws again sharp at the new zoom.
  const draw = React.useCallback(() => {
    frame.current = 0
    const w = world.current
    if (!w) return
    const { x, y, k } = view.current
    w.style.transform = `translate(${x}px, ${y}px) scale(${k})`
    const g = grid.current
    if (g) {
      const cell = 24 * k
      g.style.backgroundSize = `${cell}px ${cell}px`
      // The layer starts 48px out (-inset-12): shift it so a dot lands on
      // the world's origin, by up to one cell (24px at 1:1, 48px at 2x).
      const off = (v: number) => ((((v + 48) % cell) + cell) % cell) - cell
      g.style.transform = `translate(${off(x)}px, ${off(y)}px)`
    }
  }, [])

  const apply = React.useCallback(
    (moving = true) => {
      if (!frame.current) frame.current = requestAnimationFrame(draw)
      const w = world.current
      if (moving && w && w.style.willChange !== "transform")
        w.style.willChange = "transform"
      clearTimeout(settle.current)
      settle.current = setTimeout(
        () => {
          if (world.current) world.current.style.willChange = ""
          if (storageKey)
            try {
              sessionStorage.setItem(storageKey, JSON.stringify(view.current))
            } catch {}
        },
        moving ? 150 : 0
      )
    },
    [draw, storageKey]
  )

  React.useEffect(
    () => () => {
      cancelAnimationFrame(frame.current)
      clearTimeout(settle.current)
    },
    []
  )

  const bounds = React.useCallback(() => {
    if (!boxes || boxes.size === 0) return { x: 0, y: 0, w: 1, h: 1 }
    const all = [...boxes.values()]
    const x0 = Math.min(...all.map((b) => b.x))
    const y0 = Math.min(...all.map((b) => b.y))
    const x1 = Math.max(...all.map((b) => b.x + b.w))
    const y1 = Math.max(...all.map((b) => b.y + b.h))
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
  }, [boxes])

  const fit = React.useCallback(() => {
    const s = stage.current
    if (!s) return
    const b = bounds()
    const W = s.clientWidth
    const H = s.clientHeight
    const k = Math.min(1, (W - 2 * PAD) / b.w, (H - 2 * PAD) / b.h)
    view.current = {
      k: Math.max(MIN_ZOOM, k),
      x: (W - b.w * k) / 2 - b.x * k,
      y: (H - b.h * k) / 2 - b.y * k,
    }
    apply(false)
  }, [apply, bounds])

  // On the entry block: its column centered across (so a wide block under
  // it, such as a row of pictures, stays on screen), at 1:1 unless the column
  // is wider than the screen (then as wide as the screen, down to what still
  // reads); centered down when the column from it down fits, else its top
  // under the top corners.
  const actual = React.useCallback(
    (focus?: string) => {
      const s = stage.current
      if (!s) return
      const box = boxes?.get(focus ?? entry ?? blocks[0]?.id ?? "")
      if (box) {
        const W = s.clientWidth
        const H = s.clientHeight
        // The entry block and what follows it in its column.
        let w = box.w
        let h = box.h
        for (const other of boxes!.values())
          if (other.x === box.x) {
            w = Math.max(w, other.w)
            if (other.y >= box.y) h = Math.max(h, other.y + other.h - box.y)
          }
        const k = Math.min(1, Math.max(LEGIBLE, (W - 2 * PAD) / w))
        const x =
          w * k <= W - 2 * PAD ? W / 2 - (box.x + w / 2) * k : PAD - box.x * k
        const y =
          h * k <= H - TOP - PAD
            ? Math.max(TOP, (H - h * k) / 2) - box.y * k
            : TOP - box.y * k
        view.current = { k, x, y }
      } else {
        const { x, y, k } = view.current
        const cx = s.clientWidth / 2
        const cy = s.clientHeight / 2
        view.current = { k: 1, x: cx - (cx - x) / k, y: cy - (cy - y) / k }
      }
      apply(false)
    },
    [apply, blocks, boxes, entry]
  )

  const zoomAt = React.useCallback(
    (factor: number, cx: number, cy: number) => {
      const { x, y, k } = view.current
      const nk = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k * factor))
      view.current = {
        k: nk,
        x: cx - ((cx - x) * nk) / k,
        y: cy - ((cy - y) * nk) / k,
      }
      apply()
    },
    [apply]
  )

  // Measure every block, then lay out; again whenever one changes size.
  React.useLayoutEffect(() => {
    const measure = () => {
      const sizes = new Map<string, Size>()
      for (const [id, node] of nodes.current)
        sizes.set(id, { w: node.offsetWidth, h: node.offsetHeight })
      setBoxes((old) => {
        const next = arrange(blocks, edges, stubs, sizes)
        if (old && same(old, next)) return old
        return next
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    for (const node of nodes.current.values()) observer.observe(node)
    return () => observer.disconnect()
  }, [blocks, edges, stubs])

  // Sizes change while the web font loads: the first view waits for it.
  const [fonts, setFonts] = React.useState(false)
  React.useEffect(() => {
    let live = true
    document.fonts.ready.then(() => live && setFonts(true))
    return () => {
      live = false
    }
  }, [])

  // The first view: where back left it, else the entry block (or the whole
  // page when it is a map). Not while hidden: nothing is measured then.
  React.useEffect(() => {
    const s = stage.current
    if (!boxes || !fonts || placedOnce.current || !s || s.clientWidth === 0)
      return
    placedOnce.current = true
    let saved: View | null = null
    if (storageKey)
      try {
        saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null")
      } catch {}
    if (saved && Number.isFinite(saved.k)) {
      view.current = saved
      apply(false)
    } else if (open === "fit" && s.clientWidth >= 640) fit()
    else actual()
  }, [boxes, fonts, storageKey, apply, fit, actual, open])

  // Wheel: two fingers pan, pinch (ctrlKey) or Cmd with the wheel zooms.
  React.useEffect(() => {
    const s = stage.current
    if (!s) return
    const onWheel = (e: WheelEvent) => {
      const zoom = e.ctrlKey || e.metaKey
      // Inside a block the wheel scrolls the block, never the canvas: an
      // inner scroller takes it, and at its end the wheel stops there.
      if (!zoom && e.target instanceof Element) {
        const card = e.target.closest("[data-block]")
        if (card) {
          // Shift turns a vertical wheel sideways.
          const [dx, dy] =
            e.shiftKey && e.deltaX === 0 ? [e.deltaY, 0] : [e.deltaX, e.deltaY]
          if (!scrollsWithin(e.target, card, dx, dy)) e.preventDefault()
          return
        }
      }
      e.preventDefault()
      const r = s.getBoundingClientRect()
      if (zoom)
        zoomAt(
          Math.exp(-e.deltaY * 0.01),
          e.clientX - r.left,
          e.clientY - r.top
        )
      else {
        view.current = {
          ...view.current,
          x: view.current.x - e.deltaX,
          y: view.current.y - e.deltaY,
        }
        apply()
      }
    }
    s.addEventListener("wheel", onWheel, { passive: false })
    return () => s.removeEventListener("wheel", onWheel)
  }, [apply, zoomAt])

  // Touch: the stage leaves touch-action alone, so a finger on a block
  // scrolls what is under it (a table, a frame's page). Everywhere else,
  // and with two fingers, the browser's own pan and zoom are held off and
  // the pointer handlers below move the canvas.
  React.useEffect(() => {
    const s = stage.current
    if (!s) return
    let own = false
    const onStart = (e: TouchEvent) => {
      own =
        e.touches.length === 1 &&
        e.target instanceof Element &&
        e.target.closest("[data-block]") !== null
    }
    const onMove = (e: TouchEvent) => {
      if (e.touches.length > 1 || !own) e.preventDefault()
    }
    s.addEventListener("touchstart", onStart, { passive: true })
    s.addEventListener("touchmove", onMove, { passive: false })
    return () => {
      s.removeEventListener("touchstart", onStart)
      s.removeEventListener("touchmove", onMove)
    }
  }, [])

  // Keys: 0 fits, + and - zoom about the middle.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("input,textarea,[contenteditable]")
      )
        return
      const s = stage.current
      if (!s || s.offsetParent === null) return
      const cx = s.clientWidth / 2
      const cy = s.clientHeight / 2
      if (e.key === "0") fit()
      else if (e.key === "+" || e.key === "=") zoomAt(1.25, cx, cy)
      else if (e.key === "-") zoomAt(0.8, cx, cy)
    }
    addEventListener("keydown", onKey)
    return () => removeEventListener("keydown", onKey)
  }, [fit, zoomAt])

  // Drag to pan, two pointers to pinch, a tap opens a block, a double tap fits.
  const pointers = React.useRef(new Map<number, { x: number; y: number }>())
  const gesture = React.useRef<{
    start: View
    from: { x: number; y: number }
    dist: number
    moved: boolean
    /** One finger on a block: it scrolls the block, not the canvas. */
    held?: boolean
  } | null>(null)
  const lastTap = React.useRef(0)
  // The card under the first finger: once the stage captures the pointer,
  // the release no longer lands on the card.
  const tapCard = React.useRef<string | null>(null)

  const midpoint = () => {
    const p = [...pointers.current.values()]
    const r = stage.current!.getBoundingClientRect()
    const x = p.reduce((s, q) => s + q.x, 0) / p.length - r.left
    const y = p.reduce((s, q) => s + q.y, 0) / p.length - r.top
    const [a, b] = p
    const dist = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
    return { x, y, dist }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("a,button,[data-canvas-keep]")) return
    // Only the main button pans and taps; a right click keeps its menu.
    if (e.button !== 0) return
    if (pointers.current.size === 0)
      tapCard.current =
        (e.target as HTMLElement).closest<HTMLElement>("[data-block]")?.dataset
          .block ?? null
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    // A finger on a block is not captured: the block scrolls under it.
    if (
      e.pointerType === "mouse" ||
      pointers.current.size > 1 ||
      !tapCard.current
    )
      stage.current?.setPointerCapture(e.pointerId)
    const m = midpoint()
    gesture.current = {
      start: { ...view.current },
      from: { x: m.x, y: m.y },
      dist: m.dist,
      moved: gesture.current?.moved ?? false,
    }
    if (pointers.current.size === 1) {
      gesture.current.moved = false
      gesture.current.held =
        e.pointerType !== "mouse" && tapCard.current !== null
    }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    const m = midpoint()
    if (
      Math.hypot(m.x - g.from.x, m.y - g.from.y) > 4 ||
      pointers.current.size > 1
    )
      g.moved = true
    if (!g.moved) return
    // A finger on a block moves the block's own content; a second finger
    // still pinches the canvas.
    if (g.held && pointers.current.size === 1) return
    if (!stage.current?.hasAttribute("data-dragging"))
      stage.current?.setAttribute("data-dragging", "")
    const k =
      pointers.current.size > 1 && g.dist > 0
        ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (g.start.k * m.dist) / g.dist))
        : g.start.k
    // Keep the point under the fingers where it was.
    const wx = (g.from.x - g.start.x) / g.start.k
    const wy = (g.from.y - g.start.y) / g.start.k
    view.current = { k, x: m.x - wx * k, y: m.y - wy * k }
    apply()
  }
  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.delete(e.pointerId)
    stage.current?.removeAttribute("data-dragging")
    const g = gesture.current
    if (pointers.current.size > 0) {
      // One finger left after a pinch: keep panning from here.
      const m = midpoint()
      gesture.current = {
        start: { ...view.current },
        from: { x: m.x, y: m.y },
        dist: 0,
        moved: true,
      }
      return
    }
    gesture.current = null
    if (!g || g.moved) return
    const card = tapCard.current
    tapCard.current = null
    if (card) {
      const href = links.readHref(card)
      if (links.navigate) links.navigate(href)
      else location.assign(href)
      return
    }
    const now = Date.now()
    if (now - lastTap.current < 300) fit()
    lastTap.current = now
  }

  const box = (id: string) => boxes?.get(id)
  const all = React.useMemo(() => [...(boxes?.values() ?? [])], [boxes])
  const ready = boxes !== null

  return (
    <div
      ref={stage}
      data-slot="page-canvas-stage"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => {
        // A cancelled gesture is no tap.
        tapCard.current = null
        if (gesture.current) gesture.current.moved = true
        onPointerUp(e)
      }}
      className="fixed inset-0 cursor-grab overflow-hidden overscroll-none select-none data-dragging:cursor-grabbing"
    >
      <div
        ref={grid}
        aria-hidden
        data-slot="page-canvas-grid"
        // One cell larger than the stage on every side, moved by less than a
        // cell: panning moves this layer and never paints the dots again.
        className="pointer-events-none absolute -inset-12 will-change-transform"
        style={{
          backgroundImage:
            "radial-gradient(var(--border) 1.2px, transparent 1.2px)",
          backgroundSize: "24px 24px",
        }}
      />
      <div
        ref={world}
        className={cn(
          "absolute top-0 left-0 origin-top-left transition-opacity duration-overlay",
          ready ? "opacity-100" : "opacity-0"
        )}
      >
        <svg
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 overflow-visible"
          width={1}
          height={1}
        >
          <defs>
            <marker
              id="page-canvas-arrow"
              viewBox="0 0 8 8"
              refX="2"
              refY="4"
              markerWidth="8"
              markerHeight="8"
              orient="auto"
            >
              <path d="M0 0L8 4L0 8z" className="fill-foreground/40" />
            </marker>
          </defs>
          {ready &&
            edges.map((e, i) => {
              const a = box(e.from)
              const b = box(e.to.kind === "block" ? e.to.id : `stub:${e.raw}`)
              if (!a || !b) return null
              const r = route(a, b, all)
              return (
                <g key={i}>
                  <path
                    d={r.d}
                    fill="none"
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                    markerEnd="url(#page-canvas-arrow)"
                    strokeDasharray={
                      e.dashed || e.to.kind !== "block" ? "4 4" : undefined
                    }
                    className="stroke-foreground/40"
                  />
                  {e.label && (
                    <text
                      x={r.label[0]}
                      y={r.label[1] - 6}
                      className="fill-muted-foreground stroke-background text-caption"
                      strokeWidth={6}
                      paintOrder="stroke"
                    >
                      {e.label}
                    </text>
                  )}
                </g>
              )
            })}
        </svg>
        {blocks.map((b) => {
          const at = box(b.id)
          return (
            <section
              key={b.id}
              ref={(node) => {
                if (node) nodes.current.set(b.id, node)
                else nodes.current.delete(b.id)
              }}
              data-block={b.id}
              aria-label={b.title || b.block.type}
              className="absolute flex cursor-pointer flex-col rounded-control border border-foreground/40 bg-background px-5 pt-6 pb-5 transition-colors duration-state hover:border-foreground"
              style={{
                // A block without a width is as wide as its content, within bounds.
                width: b.w ?? "max-content",
                ...(b.w ? {} : { minWidth: b.min, maxWidth: b.max }),
                left: at?.x ?? 0,
                top: at?.y ?? 0,
                ...(b.h ? { height: b.h } : {}),
              }}
            >
              {labelOf(b) && (
                <h3 className="absolute -top-2.5 right-3.5 left-3.5 w-fit max-w-fit truncate bg-background px-1.5 text-caption font-medium text-muted-foreground uppercase">
                  {labelOf(b)}
                </h3>
              )}
              <div className={cn(b.h && "min-h-0 flex-1")}>
                <PageBlock
                  block={b.block as Block}
                  resolve={links.resolve}
                  resolveVideo={links.resolveVideo}
                  resolveFrame={links.resolveFrame}
                  resolveHref={links.resolveHref}
                  sortable={sortable}
                  // A frame takes input in place, so it scrolls under the
                  // pointer; its label and border still open the block.
                  live={b.block.type === "frame"}
                  fill={Boolean(b.h) || b.block.type === "frame"}
                />
              </div>
            </section>
          )
        })}
        {stubs.map((s) => {
          const id = `stub:${s.key}`
          const at = box(id)
          return (
            <a
              key={id}
              ref={(node) => {
                if (node) nodes.current.set(id, node)
                else nodes.current.delete(id)
              }}
              href={s.href}
              className="absolute flex flex-col gap-1 rounded-control border border-dashed border-foreground/40 bg-background px-4 py-3 transition-colors duration-state hover:border-foreground"
              style={{ width: STUB_W, left: at?.x ?? 0, top: at?.y ?? 0 }}
            >
              <span className="truncate font-medium">{s.title}</span>
              <span className="truncate text-caption text-muted-foreground">
                {s.key}
              </span>
            </a>
          )
        })}
      </div>
      <div
        data-canvas-keep
        className="fixed right-(--gutter) bottom-(--gutter) z-10 flex gap-4 bg-background/85 uppercase"
      >
        <button
          type="button"
          className="cursor-pointer hover:underline"
          onClick={fit}
        >
          Fit
        </button>
        <button
          type="button"
          className="cursor-pointer hover:underline"
          onClick={() => actual()}
        >
          1:1
        </button>
      </div>
    </div>
  )
}

/** Whether a block wears its title as a label: a card carries its own. */
function labelOf(b: Placed): string {
  return b.block.type === "card" ? "" : b.title
}

/**
 * The link to a block's reading page in the list. A video in the list is a
 * still preview, so one without a title still needs a way in: its caption,
 * its alt text, or "Video".
 */
function listLabel(b: Placed): string {
  const label = labelOf(b)
  if (label || b.block.type !== "video") return label
  const text = (value: unknown) =>
    typeof value === "string" ? value.trim() : ""
  return text(b.block.caption) || text(b.block.alt) || "Video"
}

function same(a: Map<string, Box>, b: Map<string, Box>) {
  if (a.size !== b.size) return false
  for (const [id, box] of a) {
    const o = b.get(id)
    if (!o || o.x !== box.x || o.y !== box.y || o.w !== box.w || o.h !== box.h)
      return false
  }
  return true
}

/** The lines that leave and reach a block, as links: the list form of the canvas. */
function useLines(
  edges: PlacedEdge[],
  blocks: Placed[],
  stubs: Stub[],
  links: CanvasLinks
) {
  return React.useCallback(
    (id: string) => {
      const name = (to: Target, raw: string) =>
        to.kind === "block"
          ? {
              title: blocks.find((b) => b.id === to.id)?.title || to.id,
              href: links.readHref(to.id),
            }
          : {
              title: stubs.find((s) => s.key === raw)?.title ?? raw,
              href: links.targetHref(to),
            }
      const out = edges
        .filter((e) => e.from === id)
        .map((e) => ({
          ...name(e.to, e.raw),
          label: e.label,
          dir: "out" as const,
        }))
      const into = edges
        .filter((e) => e.to.kind === "block" && e.to.id === id)
        .map((e) => ({
          title: blocks.find((b) => b.id === e.from)?.title || e.from,
          href: links.readHref(e.from),
          label: e.label,
          dir: "in" as const,
        }))
      return { out, into }
    },
    [edges, blocks, stubs, links]
  )
}

function Line({
  line,
}: {
  line: { title: string; href: string; label?: string; dir: "in" | "out" }
}) {
  return (
    <a
      href={line.href}
      className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-muted px-2.5 text-caption transition-colors duration-state hover:bg-muted/60"
    >
      <span aria-hidden className="text-muted-foreground">
        {line.dir === "out" ? "→" : "←"}
      </span>
      {line.label && (
        <span className="text-muted-foreground">{line.label}</span>
      )}
      <span className="truncate">{line.title}</span>
    </a>
  )
}

/** Every block in list order, its title above it and its lines under it. */
function BlockList({
  sortable,
  blocks,
  entry,
  edges,
  stubs,
  links,
}: {
  sortable: boolean
  blocks: Placed[]
  entry?: string
  edges: PlacedEdge[]
  stubs: Stub[]
  links: CanvasLinks
}) {
  const lines = useLines(edges, blocks, stubs, links)
  // The list opens on the entry block when the page names a later one.
  React.useEffect(() => {
    if (!entry || entry === blocks[0]?.id || location.hash) return
    const node = document.getElementById(entry)
    if (node && node.offsetParent !== null) node.scrollIntoView()
  }, [entry, blocks])
  return (
    <div data-slot="page-list" className="flex flex-col gap-14">
      {blocks.map((b) => {
        const { out } = lines(b.id)
        return (
          <section key={b.id} id={b.id} className="flex flex-col gap-3">
            {listLabel(b) && (
              <h2 className="font-medium">
                <a href={links.readHref(b.id)} className="hover:underline">
                  {listLabel(b)}
                </a>
              </h2>
            )}
            {b.block.type === "card" && !b.block.href ? (
              // A card names itself, so the card is the way to its page.
              <a href={links.readHref(b.id)} className="block">
                <PageBlock
                  block={b.block as Block}
                  resolve={links.resolve}
                  live={false}
                />
              </a>
            ) : (
              <PageBlock
                block={b.block as Block}
                resolve={links.resolve}
                resolveVideo={links.resolveVideo}
                resolveFrame={links.resolveFrame}
                resolveHref={links.resolveHref}
                sortable={sortable}
                live={false}
              />
            )}
            {out.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {out.map((l, i) => (
                  <Line key={i} line={l} />
                ))}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

/**
 * One block as a reading page: its title, the block live (a frame runs, a
 * diagram is drawn large), then where its lines go and where they come from.
 */
export function BlockReader({
  page,
  block,
  links,
}: {
  page: CanvasPage
  block: string
  links: CanvasLinks
}) {
  const placed = React.useMemo(() => place(page), [page])
  const stubs = React.useMemo(
    () => stubsOf(placed.edges, links),
    [placed, links]
  )
  const lines = useLines(placed.edges, placed.blocks, stubs, links)
  const b = placed.blocks.find((p) => p.id === block)
  if (!b) return null
  const { out, into } = lines(b.id)
  const index = placed.blocks.indexOf(b)
  const prev = placed.blocks[index - 1]
  const next = placed.blocks[index + 1]
  const wide = ["frame", "diagram", "table", "images"].includes(b.block.type)
  return (
    <article data-slot="page-reader" className="flex flex-col gap-10">
      <div className={cn(wide && "max-sm:-mx-(--gutter)")}>
        <div
          style={
            b.block.type === "frame" || b.block.type === "diagram"
              ? { height: "70svh" }
              : undefined
          }
        >
          <PageBlock
            block={b.block as Block}
            resolve={links.resolve}
            resolveVideo={links.resolveVideo}
            resolveFrame={links.resolveFrame}
            resolveHref={links.resolveHref}
            sortable={page.layout === "table"}
            live
            fill={b.block.type === "frame" || b.block.type === "diagram"}
          />
        </div>
      </div>
      {(out.length > 0 || into.length > 0) && (
        <div className="flex flex-col gap-2">
          {[...out, ...into].map((l, i) => (
            <div key={i}>
              <Line line={l} />
            </div>
          ))}
        </div>
      )}
      {(prev || next) && (
        <nav className="flex justify-between gap-4 border-t border-border pt-5 uppercase">
          {prev ? (
            <a
              href={links.readHref(prev.id)}
              className="truncate hover:underline"
            >
              ← {prev.title || prev.id}
            </a>
          ) : (
            <span />
          )}
          {next && (
            <a
              href={links.readHref(next.id)}
              className="truncate text-right hover:underline"
            >
              {next.title || next.id} →
            </a>
          )}
        </nav>
      )}
    </article>
  )
}
