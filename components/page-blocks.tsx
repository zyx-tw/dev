"use client"

import * as React from "react"
import {
  Check,
  ChartColumn,
  Clock,
  Cloud,
  CloudRain,
  File,
  Key,
  Link as LinkIcon,
  Package,
  ShoppingCart,
  Sun,
  TriangleAlert,
  Wind,
  X,
  type LucideIcon,
} from "lucide-react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"

import { pictureMax } from "../lib/page-place"
import { cn } from "../lib/utils"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Progress } from "./ui/progress"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table"

/**
 * Draws a page tree (Page format v1, registry/zyx/page/SPEC.md): the blocks of
 * a page or a chat reply, laid out for the page's layout. The page's title and
 * frame are the app's; `canvas` and `blank` pages are the app's too.
 */

export type Block = { type: string; [field: string]: unknown }

export type PageLayout = "article" | "compare" | "table" | "deck"

/**
 * Turns a picture's `src` into a URL, or null to draw its alt text instead.
 * The default takes only https://dev.zyx.tw/ URLs, the rule for chat replies.
 */
export type ResolvePicture = (src: string) => string | null

export const devPictures: ResolvePicture = (src) =>
  src.startsWith("https://dev.zyx.tw/") ? src : null

/**
 * Turns a video's `src` into a URL, or null to draw its alt text instead.
 * The default takes only https://dev.zyx.tw/ URLs, the rule for chat replies.
 */
export type ResolveVideo = (src: string) => string | null

export const devVideos: ResolveVideo = (src) =>
  src.startsWith("https://dev.zyx.tw/") ? src : null

/**
 * Where a `frame` points and how it runs. `sandbox` null runs the page with
 * its own origin rules; a string is the iframe's sandbox. Null draws the
 * link card. The default embeds https pages only, sandboxed.
 */
export type ResolveFrame = (
  src: string
) => { url: string; sandbox: string | null } | null

/** Where a `button` goes: an https URL, or a path the app allows. */
export type ResolveHref = (href: string) => string | null

export const httpsFrames: ResolveFrame = (src) =>
  src.startsWith("https://")
    ? {
        url: src,
        sandbox: "allow-scripts allow-same-origin allow-popups allow-forms",
      }
    : null

export const httpsHrefs: ResolveHref = (href) =>
  href.startsWith("https://") ? href : null

/** How the app resolves a page's addresses. Every field has a safe default. */
export type Resolvers = {
  resolve?: ResolvePicture
  resolveVideo?: ResolveVideo
  resolveFrame?: ResolveFrame
  resolveHref?: ResolveHref
}

const ICONS: Record<string, LucideIcon> = {
  sun: Sun,
  cloud: Cloud,
  rain: CloudRain,
  wind: Wind,
  check: Check,
  cross: X,
  alert: TriangleAlert,
  clock: Clock,
  key: Key,
  link: LinkIcon,
  file: File,
  cart: ShoppingCart,
  package: Package,
  chart: ChartColumn,
}

const LEVEL: Record<string, string> = {
  low: "bg-data-low",
  mid: "bg-data-mid",
  high: "bg-data-high",
}

// The same hues on a progress bar's fill, written out so Tailwind finds them.
const LEVEL_BAR: Record<string, string> = {
  low: "[&::-moz-progress-bar]:bg-data-low [&::-webkit-progress-value]:bg-data-low",
  mid: "[&::-moz-progress-bar]:bg-data-mid [&::-webkit-progress-value]:bg-data-mid",
  high: "[&::-moz-progress-bar]:bg-data-high [&::-webkit-progress-value]:bg-data-high",
}

export function PageBlocks({
  blocks,
  layout = "article",
  resolve = devPictures,
  resolveVideo,
  resolveFrame,
  resolveHref,
  className,
}: Resolvers & {
  blocks: Block[]
  layout?: PageLayout
  className?: string
}) {
  // Consecutive options are one row of a comparison.
  const groups: (Block | Block[])[] = []
  for (const block of blocks) {
    const last = groups[groups.length - 1]
    if (block.type === "option" && Array.isArray(last)) last.push(block)
    else groups.push(block.type === "option" ? [block] : block)
  }

  return (
    <div
      data-slot="page-blocks"
      className={cn("flex flex-col gap-10", className)}
    >
      {groups.map((group, i) =>
        Array.isArray(group) ? (
          <Options key={i} options={group} resolve={resolve} />
        ) : (
          <PageBlock
            key={i}
            block={group}
            resolve={resolve}
            resolveVideo={resolveVideo}
            resolveFrame={resolveFrame}
            resolveHref={resolveHref}
            sortable={layout === "table"}
          />
        )
      )}
    </div>
  )
}

/**
 * One block, as the page, the canvas and a reading page draw it. `live`
 * false makes a frame or a diagram a still preview that takes no input
 * (the canvas); `fill` lets them fill the height their parent sets.
 */
export function PageBlock({
  block,
  resolve = devPictures,
  resolveVideo = devVideos,
  resolveFrame = httpsFrames,
  resolveHref = httpsHrefs,
  sortable = false,
  live = true,
  fill = false,
}: Resolvers & {
  block: Block
  sortable?: boolean
  live?: boolean
  fill?: boolean
}) {
  // A known type with fields it cannot draw is shown as code, like an unknown one.
  if (!drawable(block)) return <Unknown block={block} />
  switch (block.type) {
    case "text":
      return <Markdown md={str(block.md)} />
    case "images":
      return <Images items={list(block.items)} resolve={resolve} zoom={live} />
    case "video":
      return (
        <VideoBlock
          block={block}
          resolve={resolve}
          resolveVideo={resolveVideo}
          live={live}
        />
      )
    case "table":
      return <DataTable block={block} sortable={sortable} />
    case "card":
      return <Card block={block} resolve={resolve} />
    case "stats":
      return <Stats items={list(block.items)} />
    case "link":
      return <LinkPreview block={block} />
    case "sources":
      return <Sources items={list(block.items)} />
    case "option":
      return <Options options={[block]} resolve={resolve} />
    case "button":
      return (
        <ButtonBlock
          label={str(block.label)}
          href={resolveHref(str(block.href))}
        />
      )
    case "frame":
      return (
        <FrameBlock
          src={str(block.src)}
          title={opt(block.title)}
          embed={block.embed !== false}
          resolveFrame={resolveFrame}
          live={live}
          fill={fill}
        />
      )
    case "diagram":
      return (
        <DiagramBlock
          spec={block.spec}
          title={opt(block.title)}
          live={live}
          fill={fill}
        />
      )
  }
  return <Unknown block={block} />
}

const isString = (value: unknown) => typeof value === "string"
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const objects = (value: unknown) =>
  Array.isArray(value) && value.length > 0 && value.every(isObject)

/** The required fields of each known type, checked before anything is drawn. */
function drawable(block: Block): boolean {
  switch (block.type) {
    case "text":
      return isString(block.md)
    case "images":
      return (
        objects(block.items) &&
        list(block.items).every((item) => isString(item.src))
      )
    case "table":
      return (
        Array.isArray(block.columns) &&
        block.columns.length > 0 &&
        block.columns.every(isString) &&
        Array.isArray(block.rows) &&
        block.rows.every(
          (row) =>
            Array.isArray(row) &&
            row.every((cell) => isString(cell) || typeof cell === "number")
        )
      )
    case "card":
      return isString(block.title)
    case "stats":
      return (
        objects(block.items) &&
        list(block.items).every(
          (item) => isString(item.label) && isString(item.value)
        )
      )
    case "link":
      return https(block.url) !== undefined
    case "sources":
      return (
        objects(block.items) &&
        list(block.items).every((item) => isString(item.label))
      )
    case "option":
      return isString(block.name)
    case "button":
      return (
        isString(block.label) &&
        isString(block.href) &&
        /^(https:\/\/[^\s\\]+|\/(?![/\\])[^\s\\]*)$/.test(block.href as string)
      )
    case "frame":
    case "video":
      return isString(block.src)
    case "diagram":
      return isObject(block.spec)
    default:
      return false
  }
}

// Field readers, used after drawable() has checked the block.
function str(value: unknown): string {
  if (typeof value !== "string") throw new Error("not a string")
  return value
}
function opt(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}
function list(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error("not a list")
  return value
}
/** An https URL a browser can open; anything else is no link. */
function https(value: unknown) {
  const url = opt(value)
  return url?.startsWith("https://") && URL.canParse(url) ? url : undefined
}

/** react-markdown's props without its syntax node, which is no DOM attribute. */
function bare<P extends { node?: unknown }>(props: P): Omit<P, "node"> {
  const rest = { ...props }
  delete rest.node
  return rest
}

function Markdown({ md }: { md: string }) {
  return (
    <div
      data-slot="page-text"
      // Prose stops at a readable measure; a table or code may go wider.
      className="flex flex-col gap-4 text-body [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6 [&>:is(p,ul,ol,h2,h3,blockquote)]:max-w-measure"
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: (props) => <h2 className="mt-6 font-medium" {...bare(props)} />,
          h2: (props) => <h2 className="mt-6 font-medium" {...bare(props)} />,
          h3: (props) => <h3 className="mt-4 font-medium" {...bare(props)} />,
          strong: (props) => <strong className="font-bold" {...bare(props)} />,
          em: (props) => <em className="italic" {...bare(props)} />,
          a: (props) => (
            <a
              className="terminal-link underline"
              target="_blank"
              rel="noreferrer"
              {...bare(props)}
            />
          ),
          code: ({ className, ...props }) => (
            <code
              className={cn(
                "rounded-inner bg-muted px-1 text-caption",
                className && "bg-transparent px-0"
              )}
              {...bare(props)}
            />
          ),
          pre: (props) => (
            <pre
              className="overflow-x-auto rounded-control bg-muted p-4 text-caption"
              {...bare(props)}
            />
          ),
          blockquote: (props) => (
            <blockquote
              className="border-l border-border pl-4 text-muted-foreground"
              {...bare(props)}
            />
          ),
          // Pictures go in an `images` block, where the page allows their
          // source. A Markdown image never loads: it is a link to open.
          img: ({ src, alt }) =>
            typeof src === "string" && src.startsWith("https://") ? (
              <a
                className="terminal-link underline"
                href={src}
                target="_blank"
                rel="noreferrer"
              >
                {alt || src}
              </a>
            ) : (
              <span>{alt}</span>
            ),
          table: (props) => <Table {...bare(props)} />,
          thead: (props) => <TableHeader {...bare(props)} />,
          tbody: (props) => <TableBody {...bare(props)} />,
          tr: (props) => <TableRow {...bare(props)} />,
          th: (props) => <TableHead {...bare(props)} />,
          td: (props) => <TableCell {...bare(props)} />,
        }}
      >
        {md}
      </ReactMarkdown>
    </div>
  )
}

function Picture({
  src,
  alt,
  resolve,
  className,
}: {
  src: unknown
  alt?: string
  resolve: ResolvePicture
  className?: string
}) {
  const url = typeof src === "string" ? resolve(src) : null
  if (!url) return <PictureAlt alt={alt} className={className} />
  // A page's own files and dev.zyx.tw are not known to an image optimizer.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt ?? ""}
      loading="lazy"
      className={cn("bg-muted object-cover", className)}
    />
  )
}

function PictureAlt({ alt, className }: { alt?: string; className?: string }) {
  return alt ? (
    <span
      className={cn(
        "grid place-items-center bg-muted p-2 text-caption text-muted-foreground",
        className
      )}
    >
      {alt}
    </span>
  ) : null
}

/** A picture taller than this many times its width is scaled down to it. */
const TALLEST = 3

type Size = { width: number; height: number }

function sizeOf(item: Record<string, unknown>): Size | undefined {
  const { width, height } = item
  return typeof width === "number" &&
    typeof height === "number" &&
    width > 0 &&
    height > 0
    ? { width, height }
    : undefined
}

/**
 * A picture whole, as wide as its place, as tall as its own proportion (SPEC,
 * Pictures). A known size reserves its space before it loads; an unknown one
 * holds 4:3 until it loads, then settles once.
 */
function WholePicture({
  src,
  alt,
  size,
  resolve,
  zoom = false,
  capped = false,
}: {
  src: unknown
  alt?: string
  size?: Size
  resolve: ResolvePicture
  /** A click opens the picture alone, at its own pixels (SPEC, Pictures 7). */
  zoom?: boolean
  /** No wider than half its pixels (SPEC, Pictures 3): an `images` block's. */
  capped?: boolean
}) {
  const [loaded, setLoaded] = React.useState<Size | undefined>()
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLImageElement>(null)
  const url = typeof src === "string" ? resolve(src) : null
  const settle = React.useCallback(() => {
    const img = ref.current
    if (img && img.naturalWidth > 0)
      setLoaded({ width: img.naturalWidth, height: img.naturalHeight })
  }, [])
  // A picture that loaded before hydration fired its load event unheard.
  React.useEffect(() => {
    if (ref.current?.complete) settle()
  }, [settle, url])
  if (!url)
    return (
      <PictureAlt alt={alt} className="aspect-4/3 w-full rounded-control" />
    )
  // What loaded is the truth; the tree's size only reserves the space first.
  const known = loaded ?? size
  const tall = known && known.height > TALLEST * known.width
  // Never wider than half its pixels, so it stays sharp (SPEC, Pictures 3).
  const widest =
    capped && known ? `min(100%, ${pictureMax(known.width)}px)` : undefined
  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={url}
      alt={alt ?? ""}
      loading="lazy"
      width={known?.width}
      height={known?.height}
      onLoad={settle}
      style={{
        ...(tall
          ? { width: `${((TALLEST * known.width) / known.height) * 100}%` }
          : {}),
        maxWidth: widest,
      }}
      className={cn(
        "h-auto max-w-full rounded-control",
        !tall && "w-full",
        !known && "aspect-4/3",
        !loaded && "bg-muted"
      )}
    />
  )
  if (!zoom || !loaded) return img
  return (
    <>
      <button
        type="button"
        aria-label={alt ? `Open ${alt}` : "Open the picture"}
        onClick={() => setOpen(true)}
        className="block w-full cursor-zoom-in text-left"
      >
        {img}
      </button>
      {open && (
        <ZoomedPicture
          url={url}
          alt={alt}
          size={loaded}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

/**
 * One picture alone over the page: whole at first (FIT), or at its own pixels
 * (1:1), one image pixel to one screen pixel, scrolled. A click on the
 * picture switches; Escape, CLOSE or a click beside it closes.
 */
function ZoomedPicture({
  url,
  alt,
  size,
  onClose,
}: {
  url: string
  alt?: string
  size: Size
  onClose: () => void
}) {
  const [actual, setActual] = React.useState(false)
  // It opens on a click, so it never renders on the server.
  const [ratio] = React.useState(() => window.devicePixelRatio || 1)
  React.useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", key)
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      window.removeEventListener("keydown", key)
      document.body.style.overflow = overflow
    }
  }, [onClose])
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt || "Picture"}
      data-slot="page-picture-zoom"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className={cn(
        "fixed inset-0 z-50 overflow-auto bg-background",
        !actual && "grid place-items-center p-(--gutter)"
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={alt ?? ""}
        onClick={() => setActual((a) => !a)}
        style={
          actual
            ? { width: size.width / ratio, maxWidth: "none" }
            : { maxHeight: "calc(100svh - 2 * var(--gutter))" }
        }
        className={cn(
          "h-auto",
          actual ? "cursor-zoom-out" : "max-w-full cursor-zoom-in"
        )}
      />
      <div className="fixed right-(--gutter) bottom-(--gutter) flex gap-4 bg-background/85 text-caption uppercase">
        <button type="button" onClick={() => setActual((a) => !a)}>
          {actual ? "FIT" : "1:1"}
        </button>
        <button type="button" onClick={onClose}>
          CLOSE
        </button>
      </div>
    </div>
  )
}

function Images({
  items,
  resolve,
  zoom,
}: {
  items: Record<string, unknown>[]
  resolve: ResolvePicture
  zoom: boolean
}) {
  return (
    <div
      data-slot="page-images"
      className={cn(
        "grid items-start gap-4",
        items.length > 1 && "sm:grid-cols-2"
      )}
    >
      {items.slice(0, 4).map((item, i) => (
        <figure key={i} className="flex min-w-0 flex-col gap-2">
          <WholePicture
            src={item.src}
            alt={opt(item.alt)}
            size={sizeOf(item)}
            resolve={resolve}
            zoom={zoom}
            capped
          />
          {opt(item.caption) && (
            <figcaption className="truncate text-caption text-muted-foreground">
              {opt(item.caption)}
            </figcaption>
          )}
        </figure>
      ))}
    </div>
  )
}

/**
 * One video, whole, in its own proportion under the pictures' height cap
 * (SPEC, Videos), played in place with the browser's controls. A still
 * preview (`live` false) draws its first frame or poster and takes no input.
 */
function VideoBlock({
  block,
  resolve,
  resolveVideo,
  live,
}: {
  block: Block
  resolve: ResolvePicture
  resolveVideo: ResolveVideo
  live: boolean
}) {
  const [loaded, setLoaded] = React.useState<Size | undefined>()
  const url = resolveVideo(str(block.src))
  const alt = opt(block.alt)
  const caption = opt(block.caption)
  const poster = opt(block.poster) ? resolve(str(block.poster)) : null
  if (!url)
    return (
      <PictureAlt alt={alt} className="aspect-video w-full rounded-control" />
    )
  const known = loaded ?? sizeOf(block)
  const tall = known && known.height > TALLEST * known.width
  // Its controls stay on screen: no taller than 70% of the window, and
  // narrower instead of cut (SPEC, Videos). The caption follows its width.
  const width = `min(${tall ? `${((TALLEST * known.width) / known.height) * 100}%` : "100%"}, ${
    known ? `calc(70svh * ${known.width / known.height})` : "100%"
  })`
  return (
    <figure data-slot="page-video" className="flex min-w-0 flex-col gap-2">
      <video
        // Without a poster, a time past 0 makes iOS Safari draw the first frame.
        src={poster ? url : `${url}#t=0.001`}
        poster={poster ?? undefined}
        controls={live}
        playsInline
        preload="metadata"
        aria-label={alt}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget
          if (video.videoWidth > 0)
            setLoaded({ width: video.videoWidth, height: video.videoHeight })
        }}
        style={{
          aspectRatio: known ? `${known.width} / ${known.height}` : "16 / 9",
          width,
        }}
        className={cn(
          "h-auto max-w-full rounded-control bg-muted",
          !live && "pointer-events-none"
        )}
      />
      {(caption || live) && (
        <figcaption
          style={{ width }}
          className="flex max-w-full items-start gap-2 text-caption text-muted-foreground"
        >
          <span className="min-w-0 flex-1">{caption}</span>
          {live && <SaveVideo url={url} />}
        </figcaption>
      )}
    </figure>
  )
}

const noSubscribe = () => () => {}

/**
 * Saves a video: the share sheet with the file where the browser can (an
 * iPhone offers Save Video there), else a link to the file itself. The
 * first tap fetches the file; a browser that wants a fresh tap to share
 * gets one, on the same button. Nothing opens after an await: a popup
 * blocker stops a window that a finished fetch opens, so the fallback is a
 * link the next tap follows.
 */
function SaveVideo({ url }: { url: string }) {
  const [file, setFile] = React.useState<globalThis.File | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [link, setLink] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  // A browser that cannot share files gets the link. The server and the first
  // render assume it can, so both draw the same button.
  const canShare = React.useSyncExternalStore(
    noSubscribe,
    () => typeof navigator.canShare === "function",
    () => true
  )
  const name = new URL(url, "https://dev.zyx.tw").pathname.split("/").pop()
  const share = async (ready: globalThis.File) => {
    try {
      await navigator.share({ files: [ready] })
      setFile(null)
    } catch (error) {
      // A browser that took too long to say yes wants the tap again.
      if ((error as Error).name === "NotAllowedError") setFile(ready)
    }
  }
  const save = async () => {
    if (file) return share(file)
    setBusy(true)
    setFailed(false)
    let response: Response
    try {
      response = await fetch(url)
    } catch {
      // The browser could not fetch it (offline, or another origin): it may still open it.
      setLink(true)
      setBusy(false)
      return
    }
    try {
      const type = response.headers.get("content-type") ?? ""
      // An error page is not a video: never hand it on as one.
      if (!response.ok || !type.startsWith("video/")) {
        setFailed(true)
        return
      }
      const blob = await response.blob()
      const ready = new globalThis.File([blob], name || "video.mp4", {
        type: blob.type || type,
      })
      if (!navigator.canShare({ files: [ready] })) setLink(true)
      else await share(ready)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  if (link || !canShare)
    return (
      <Button
        variant="ghost"
        nativeButton={false}
        render={
          <a
            href={url}
            download={name || true}
            target="_blank"
            rel="noreferrer"
          />
        }
      >
        Open video
      </Button>
    )
  return (
    <Button variant="ghost" disabled={busy} onClick={save}>
      {busy
        ? "Preparing…"
        : failed
          ? "Couldn't load, try again"
          : file
            ? "Save video"
            : "Save"}
    </Button>
  )
}

type Cell = string | number

function DataTable({ block, sortable }: { block: Block; sortable: boolean }) {
  const columns = list(block.columns).map((column) => str(column))
  const rows = list(block.rows).map((row) => {
    if (!Array.isArray(row)) throw new Error("not a row")
    return row as Cell[]
  })
  const [sort, setSort] = React.useState<{
    column: number
    down: boolean
  } | null>(null)

  const shown = React.useMemo(() => {
    if (!sort) return rows
    return [...rows].sort((a, b) => {
      const x = a[sort.column]
      const y = b[sort.column]
      const order =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x ?? "").localeCompare(String(y ?? ""), "zh-Hant")
      return sort.down ? -order : order
    })
  }, [rows, sort])

  const numeric = columns.map(
    (_, c) => rows.length > 0 && rows.every((row) => typeof row[c] === "number")
  )

  return (
    <Table data-slot="page-table">
      {opt(block.caption) && <TableCaption>{opt(block.caption)}</TableCaption>}
      <TableHeader>
        <TableRow>
          {columns.map((column, c) => (
            <TableHead key={c} className={cn(numeric[c] && "text-right")}>
              {sortable ? (
                <button
                  type="button"
                  className="font-medium"
                  onClick={() =>
                    setSort((now) =>
                      now?.column === c
                        ? { column: c, down: !now.down }
                        : { column: c, down: false }
                    )
                  }
                >
                  {column}
                  {sort?.column === c ? (sort.down ? " ↓" : " ↑") : ""}
                </button>
              ) : (
                column
              )}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {shown.map((row, r) => (
          <TableRow key={r}>
            {columns.map((_, c) => (
              <TableCell
                key={c}
                className={cn(
                  typeof row[c] === "number" && "text-right tabular-nums"
                )}
              >
                {typeof row[c] === "number" ? (
                  row[c].toLocaleString("en-US")
                ) : String(row[c] ?? "").length > PROSE ? (
                  // Prose wraps within a readable column; a short value stays on one line.
                  <span className="block max-w-96 min-w-48 whitespace-normal">
                    {row[c]}
                  </span>
                ) : (
                  (row[c] ?? "")
                )}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

/** A cell longer than this, in characters, is prose and wraps. */
const PROSE = 16

function Icon({ name, className }: { name: unknown; className?: string }) {
  const Glyph = typeof name === "string" ? ICONS[name] : undefined
  return Glyph ? (
    <Glyph aria-hidden className={cn("size-5 shrink-0", className)} />
  ) : null
}

function Card({ block, resolve }: { block: Block; resolve: ResolvePicture }) {
  const href = https(block.href)
  const body = (
    <>
      {block.image !== undefined ? (
        <Picture
          src={block.image}
          resolve={resolve}
          className="size-14 shrink-0 rounded-control"
        />
      ) : (
        <Icon name={block.icon} />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("font-medium", href && "terminal-link underline")}>
          {str(block.title)}
        </span>
        {opt(block.subtitle) && (
          <span className="text-muted-foreground">{opt(block.subtitle)}</span>
        )}
      </span>
      {opt(block.value) && (
        <span className="tabular-nums">{opt(block.value)}</span>
      )}
    </>
  )
  const className = "flex items-center gap-4"
  return href ? (
    <a
      data-slot="page-card"
      href={href}
      target="_blank"
      rel="noreferrer"
      className={className}
    >
      {body}
    </a>
  ) : (
    <div data-slot="page-card" className={className}>
      {body}
    </div>
  )
}

function Stats({ items }: { items: Record<string, unknown>[] }) {
  return (
    <dl data-slot="page-stats" className="flex flex-col">
      {items.slice(0, 8).map((item, i) => {
        const level = opt(item.level)
        const progress =
          typeof item.progress === "number"
            ? Math.min(Math.max(item.progress, 0), 1)
            : undefined
        return (
          // Label and value share a line when they fit; else the value
          // moves under the label. Neither is squeezed to a sliver.
          <div
            key={i}
            className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-border py-3 last:border-b-0"
          >
            <dt className="flex flex-auto items-center gap-3">
              <Icon name={item.icon} className="text-muted-foreground" />
              {str(item.label)}
            </dt>
            <dd className="ml-auto flex items-center gap-3 tabular-nums">
              {progress !== undefined && (
                <Progress
                  value={progress * 100}
                  aria-label={str(item.label)}
                  className={cn("w-20", level && LEVEL_BAR[level])}
                />
              )}
              {level && progress === undefined && (
                <span
                  className={cn("size-2 rounded-full", LEVEL[level])}
                  aria-hidden
                />
              )}
              {str(item.value)}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

function LinkPreview({ block }: { block: Block }) {
  const url = https(block.url)
  if (!url) throw new Error("not an https link")
  const site = opt(block.site) ?? hostOf(url)
  return (
    <a
      data-slot="page-link"
      href={url}
      target="_blank"
      rel="noreferrer"
      className="flex flex-col"
    >
      <span className="terminal-link underline">{opt(block.title) ?? url}</span>
      <span className="text-caption text-muted-foreground">{site}</span>
    </a>
  )
}

function Sources({ items }: { items: Record<string, unknown>[] }) {
  return (
    <div data-slot="page-sources" className="flex flex-wrap gap-2">
      {items.map((item, i) => {
        const url = https(item.url)
        return url ? (
          <Badge
            key={i}
            variant="outline"
            render={<a href={url} target="_blank" rel="noreferrer" />}
          >
            {str(item.label)}
          </Badge>
        ) : (
          <Badge key={i} variant="outline">
            {str(item.label)}
          </Badge>
        )
      })}
    </div>
  )
}

function Options({
  options,
  resolve,
}: {
  options: Block[]
  resolve: ResolvePicture
}) {
  return (
    <div
      data-slot="page-options"
      className="-mx-(--gutter) flex snap-x snap-mandatory scroll-px-(--gutter) gap-6 overflow-x-auto px-(--gutter) sm:mx-0 sm:grid sm:auto-cols-fr sm:grid-flow-col sm:overflow-visible sm:px-0"
    >
      {options.map((option, i) => {
        let name: string
        try {
          name = str(option.name)
        } catch {
          return (
            <div key={i} className="w-4/5 shrink-0 snap-start sm:w-auto">
              <Unknown block={option} />
            </div>
          )
        }
        const points = Array.isArray(option.points)
          ? option.points.filter((p) => typeof p === "string")
          : []
        return (
          <section
            key={i}
            className="flex w-4/5 shrink-0 snap-start flex-col gap-3 sm:w-auto"
          >
            {option.image !== undefined && (
              <WholePicture src={option.image} alt={name} resolve={resolve} />
            )}
            <h3 className="flex items-center gap-2 font-medium">
              {name}
              {option.pick === true && <Badge>Pick</Badge>}
            </h3>
            {opt(option.summary) && (
              <p className="text-muted-foreground">{opt(option.summary)}</p>
            )}
            {points.length > 0 && (
              <ul className="flex list-disc flex-col gap-1 pl-6">
                {points.map((point, p) => (
                  <li key={p}>{point}</li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

function Unknown({ block }: { block: unknown }) {
  return (
    <pre
      data-slot="page-unknown"
      className="overflow-x-auto rounded-control bg-muted p-4 text-caption"
    >
      {JSON.stringify(block, null, 2)}
    </pre>
  )
}

function ButtonBlock({ label, href }: { label: string; href: string | null }) {
  if (!href) return <span className="text-muted-foreground">{label}</span>
  const external = href.startsWith("https://")
  // Outlined: a page may hold several, and none is its one main action.
  return (
    <Button
      data-slot="page-button"
      variant="outline"
      nativeButton={false}
      className="w-fit"
      render={
        <a
          href={href}
          {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
        />
      }
    >
      {label}
    </Button>
  )
}

/**
 * A web page inside the page. A page that cannot be embedded, or one the app
 * does not resolve, is a link card instead.
 */
function FrameBlock({
  src,
  title,
  embed,
  resolveFrame,
  live,
  fill,
}: {
  src: string
  title?: string
  embed: boolean
  resolveFrame: ResolveFrame
  live: boolean
  fill: boolean
}) {
  const target = resolveFrame(src)
  if (!target) return <span className="text-muted-foreground">{src}</span>
  if (!embed)
    return (
      <a
        data-slot="page-frame-link"
        href={target.url}
        target="_blank"
        rel="noreferrer"
        className="flex flex-col gap-1 rounded-control bg-muted p-4 transition-colors duration-state hover:bg-muted/70"
      >
        <span className="font-medium">{title || hostOf(target.url)}</span>
        <span className="truncate text-caption text-muted-foreground">
          {target.url}
        </span>
      </a>
    )
  return (
    <iframe
      data-slot="page-frame"
      src={target.url}
      title={title || src}
      loading="lazy"
      {...(target.sandbox === null ? {} : { sandbox: target.sandbox })}
      allow="fullscreen"
      tabIndex={live ? undefined : -1}
      className={cn(
        "block w-full rounded-inner border-0 bg-muted",
        fill ? "h-full" : "aspect-video",
        !live && "pointer-events-none select-none"
      )}
    />
  )
}

function hostOf(url: string) {
  try {
    return new URL(url, "https://dev.zyx.tw").host
  } catch {
    return url
  }
}

/**
 * A Diagram v1 picture, drawn by the published runtime in a sandboxed frame,
 * so a block and a diagram page look the same. Still (`live` false) it shows
 * the whole picture; live it pans and zooms.
 */
function DiagramBlock({
  spec,
  title,
  live,
  fill,
}: {
  spec: unknown
  title?: string
  live: boolean
  fill: boolean
}) {
  // `<\/` keeps a string in the spec from closing the script tag.
  const json = JSON.stringify(spec).replace(/<\//g, "<\\/")
  const doc = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="application/json" id="diagram"${live ? "" : ' data-view="preview"'}>${json}</script><script src="${DIAGRAM_RUNTIME}"></script>`
  return (
    <iframe
      data-slot="page-diagram"
      srcDoc={doc}
      title={title || "Diagram"}
      sandbox="allow-scripts"
      loading="lazy"
      tabIndex={live ? undefined : -1}
      className={cn(
        "block w-full rounded-inner border-0",
        fill ? "h-full" : "aspect-video",
        !live && "pointer-events-none select-none"
      )}
    />
  )
}

const DIAGRAM_RUNTIME = "https://ui.zyx.tw/canvas/v1.js"
