import { lstatSync } from "node:fs"
import { lstat, readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import { FILE, ID } from "@/lib/names"
import { parsePage } from "@/lib/page/parse"
import { liftHeadings, parseTree, type Tree } from "@/lib/page/tree"

/**
 * Pages live on disk, one folder each: the source, `<PAGES_DIR>/<id>/page.json`
 * (the tree, as written) or `page.md` (Markdown with kilo blocks), and the
 * files stored with it beside it. They are not in the image, so a deploy
 * keeps them (the slide.zyx.tw way).
 */

/** The two names a page's source may have; page.json wins when both exist. */
export const SOURCES = ["page.json", "page.md"] as const
export type SourceName = (typeof SOURCES)[number]
export const PAGES_DIR = process.env.PAGES_DIR || "/data/pages"

export type Stored = {
  id: string
  /** Which file the source is. */
  kind: SourceName
  source: string
  page: Tree
  /** What the writer should fix in the source (the page still draws). */
  errors: string[]
  updated: Date
}

/**
 * Only plain directories and plain files count. A symlink in the page
 * directory is never followed, so nothing outside PAGES_DIR is read or written.
 */
export function isPlainDir(path: string) {
  try {
    return lstatSync(path).isDirectory()
  } catch {
    return false
  }
}

export async function plainFile(path: string) {
  try {
    return (await lstat(path)).isFile()
  } catch {
    return false
  }
}

/** Whether a page with this id exists. Cheap enough for the proxy. */
export function pageExists(id: string) {
  if (!ID.test(id)) return false
  const dir = join(/* turbopackIgnore: true */ PAGES_DIR, id)
  if (!isPlainDir(dir)) return false
  return SOURCES.some((name) => {
    try {
      return lstatSync(join(dir, name)).isFile()
    } catch {
      return false
    }
  })
}

export async function readStored(id: string): Promise<Stored | null> {
  if (!ID.test(id)) return null
  const dir = join(/* turbopackIgnore: true */ PAGES_DIR, id)
  if (!isPlainDir(dir)) return null
  for (const kind of SOURCES) {
    const file = join(/* turbopackIgnore: true */ dir, kind)
    try {
      const info = await lstat(file)
      if (!info.isFile()) continue
      const source = await readFile(file, "utf8")
      const { page, errors } =
        kind === "page.json" ? parseTree(source) : parsePage(source)
      const tree = kind === "page.md" ? liftHeadings(page) : page
      return { id, kind, source, page: tree, errors, updated: info.mtime }
    } catch {
      continue
    }
  }
  return null
}

/** Every page, the newest first. */
export async function listStored(): Promise<Stored[]> {
  let ids: string[]
  try {
    ids = await readdir(/* turbopackIgnore: true */ PAGES_DIR)
  } catch {
    return []
  }
  const pages = await Promise.all(
    ids.filter((id) => ID.test(id)).map(readStored)
  )
  return pages
    .filter((page): page is Stored => page !== null)
    .sort((a, b) => b.updated.getTime() - a.updated.getTime())
}

/** The path of a file stored with a page, or null when there is no such plain file. */
export async function storedFile(id: string, name: string) {
  if (!ID.test(id) || !FILE.test(name)) return null
  const dir = join(/* turbopackIgnore: true */ PAGES_DIR, id)
  const path = join(dir, name)
  return isPlainDir(dir) && (await plainFile(path)) ? path : null
}
