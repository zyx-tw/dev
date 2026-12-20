"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import {
  cornerLink,
  TopCorners,
  useColumnUnderCorners,
  type Crumb,
} from "@/components/corners"
import { isFramed, usePoll } from "@/components/live"
import {
  BlockReader,
  PageCanvas,
  type CanvasLinks,
} from "@/components/page-canvas"
import { SANDBOX } from "@/lib/frame"
import { column, enterRow, page as pageSpace } from "@/lib/layout"
import { pagePictures, pageVideos } from "@/lib/names"
import { asCanvas, type Tree } from "@/lib/page/tree"
import { place } from "@/lib/page-place"
import { cn } from "@/lib/utils"

/** A file stored with a page that a frame may show. */
const PAGE_HTML = /^[a-z0-9-]+\.html$/

/**
 * A page on dev.zyx.tw: its canvas, its list (a phone's first view) and the
 * reading page of one block (`?b=`). It follows writes while it is open, so
 * a page Kilo changes over MCP updates in front of the reader.
 */
export function PageScreen({
  id,
  initial,
  titles,
  block,
}: {
  id: string
  initial: Tree
  /** Titles of the other pages its edges lead to. */
  titles: Record<string, string>
  /** The block whose reading page this is. */
  block?: string
}) {
  const router = useRouter()
  const live = useLivePage(id, initial)
  const page = React.useMemo(() => asCanvas(live), [live])
  const links = React.useMemo<CanvasLinks>(
    () => ({
      resolve: pagePictures(id),
      resolveVideo: pageVideos(id),
      resolveFrame: (src) => {
        if (PAGE_HTML.test(src))
          return { url: `/${id}/${src}`, sandbox: SANDBOX }
        const path = sitePath(src)
        // The site's own pages and old files run as they do on their own.
        if (path) return { url: path, sandbox: null }
        if (src.startsWith("https://"))
          return {
            url: src,
            sandbox: "allow-scripts allow-same-origin allow-popups allow-forms",
          }
        return null
      },
      resolveHref: (href) =>
        sitePath(href) ?? (href.startsWith("https://") ? href : null),
      readHref: (b) => `/${id}?b=${b}`,
      targetHref: (t) =>
        t.kind === "block"
          ? `/${id}?b=${t.id}`
          : t.kind === "page"
            ? `/${t.page}${t.block ? `?b=${t.block}` : ""}`
            : t.path,
      pageInfo: (p) => (titles[p] ? { title: titles[p] } : null),
      navigate: (href) => router.push(href),
    }),
    [id, titles, router]
  )

  const title = page.title || id
  const trail: Crumb[] = [{ label: "Dev", href: "/" }]
  // A block's reading page scrolls: a band under the corners only where its
  // column runs under them; on a wide screen it scrolls under clear corners.
  const under = useColumnUnderCorners(Boolean(block), block)

  // A block that is not on the page (removed, or a mistyped link) shows the
  // page itself.
  // Ids as the canvas gives them, so a repeated id reads the same block.
  const found = block
    ? place(page).blocks.find((b) => b.id === block)
    : undefined
  if (block && found) {
    const name = found.title || block
    const wide = ["frame", "diagram", "table", "images"].includes(
      found.block.type
    )
    return (
      <>
        <TopCorners
          scrolls={under}
          trail={[...trail, { label: title, href: `/${id}` }, { label: name }]}
        />
        <main
          id="task"
          className={cn(
            column,
            pageSpace,
            wide && "max-w-none lg:max-w-6xl 2xl:max-w-6xl"
          )}
        >
          <h1
            className={cn(
              "text-headline font-medium tracking-tight",
              enterRow(1)
            )}
          >
            {name}
          </h1>
          <div className={cn("mt-20", enterRow(2))}>
            <BlockReader page={page} block={block} links={links} />
          </div>
        </main>
      </>
    )
  }

  return (
    <CanvasScreen
      title={title}
      trail={[...trail, { label: title }]}
      page={page}
      links={links}
      storageKey={`page-canvas:${id}`}
    />
  )
}

/**
 * A canvas that fills the screen, or its list: the list on a phone until the
 * reader picks, with the switch in the top right corner.
 */
export function CanvasScreen({
  title,
  trail,
  page,
  links,
  storageKey,
  open,
}: {
  title: string
  trail: Crumb[]
  page: Tree
  links: CanvasLinks
  storageKey: string
  /** The first view: the entry block, or the whole map. */
  open?: "entry" | "fit"
}) {
  const [chosen, setMode] = React.useState<"canvas" | "list" | undefined>()
  const wide = useWide()
  // Until the screen is known (the server's HTML), CSS picks; after that only
  // the shown one is mounted, so a hidden canvas loads no frames.
  const mode = chosen ?? (wide === null ? undefined : wide ? "canvas" : "list")

  // With no choice made, a phone shows the list and a wider screen the canvas.
  const toggle = (
    <>
      <button
        type="button"
        onClick={() => setMode("list")}
        className={cn(
          cornerLink,
          "cursor-pointer",
          mode === "list" ? "hidden" : mode === "canvas" ? "" : "max-sm:hidden"
        )}
      >
        List
      </button>
      <button
        type="button"
        onClick={() => setMode("canvas")}
        className={cn(
          cornerLink,
          "cursor-pointer",
          mode === "canvas" ? "hidden" : mode === "list" ? "" : "sm:hidden"
        )}
      >
        Canvas
      </button>
    </>
  )

  return (
    <>
      {mode !== "list" && (
        <div className={cn(mode === undefined && "max-sm:hidden")}>
          <PageCanvas
            page={page}
            links={links}
            mode="canvas"
            open={open}
            storageKey={storageKey}
          />
        </div>
      )}
      {mode !== "canvas" && (
        <main
          id="task"
          className={cn(column, pageSpace, mode === undefined && "sm:hidden")}
        >
          <h1
            className={cn(
              "text-headline font-medium tracking-tight",
              enterRow(1)
            )}
          >
            {title}
          </h1>
          <div className={cn("mt-20", enterRow(2))}>
            <PageCanvas page={page} links={links} mode="list" />
          </div>
        </main>
      )}
      {/* The list scrolls under the corners, so they get a solid band. The
          canvas does not scroll the page and keeps its top edge clear. */}
      <TopCorners trail={trail} nav={toggle} scrolls={mode === "list"} />
    </>
  )
}

/** A path on dev.zyx.tw from `/x` or `https://dev.zyx.tw/x`; null for anything else. */
function sitePath(target: string): string | null {
  const path = target.startsWith("https://dev.zyx.tw/")
    ? target.slice("https://dev.zyx.tw".length)
    : target
  // A browser reads "\\" as "/", so "/\\host" would be "//host": another site.
  return /^\/(?![/\\])[^\s\\]*$/.test(path) &&
    !/%5c/i.test(path.split(/[?#]/)[0] ?? "")
    ? path
    : null
}

/** Whether the screen is 640px or wider; null until the client knows. */
function useWide(): boolean | null {
  const [wide, setWide] = React.useState<boolean | null>(null)
  React.useEffect(() => {
    const query = matchMedia("(min-width: 640px)")
    const update = () => setWide(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])
  return wide
}

/** The page, kept up to date while it is open and visible. */
function useLivePage(id: string, initial: Tree): Tree {
  const [page, setPage] = React.useState(initial)
  const router = useRouter()
  usePoll(`/${id}.json`, async (res) => {
    const tree = (await res.json()) as Tree
    // A page rewritten as one HTML file is drawn by the server again.
    if (isFramed(tree.layout)) router.refresh()
    else setPage(tree)
  })
  return page
}
