import { lstatSync } from "node:fs"
import { lstat, readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import { FILE, ID } from "@/lib/names"
import { parsePage, type Page } from "@/lib/page/parse"

/**
 * Pages live on disk, one folder each: `<PAGES_DIR>/<id>/page.md` and the
 * files stored with it beside it. They are not in the image, so a deploy
 * keeps them (the slide.zyx.tw way).
 */
export const PAGES_DIR = process.env.PAGES_DIR || "/data/pages"

export type Stored = { id: string; source: string; page: Page; updated: Date }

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
  try {
    return isPlainDir(dir) && lstatSync(join(dir, "page.md")).isFile()
  } catch {
    return false
  }
}

export async function readStored(id: string): Promise<Stored | null> {
  if (!ID.test(id)) return null
  const dir = join(/* turbopackIgnore: true */ PAGES_DIR, id)
  const file = join(dir, "page.md")
  if (!isPlainDir(dir)) return null
  try {
    const info = await lstat(file)
    if (!info.isFile()) return null
    const source = await readFile(file, "utf8")
    return { id, source, page: parsePage(source).page, updated: info.mtime }
  } catch {
    return null
  }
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
