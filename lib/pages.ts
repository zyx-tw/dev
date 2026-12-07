import { existsSync } from "node:fs"
import { readdir, readFile, stat } from "node:fs/promises"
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

/** Whether a page with this id exists. Cheap enough for the proxy. */
export function pageExists(id: string) {
  return (
    ID.test(id) &&
    existsSync(join(/* turbopackIgnore: true */ PAGES_DIR, id, "page.md"))
  )
}

export async function readStored(id: string): Promise<Stored | null> {
  if (!ID.test(id)) return null
  const file = join(/* turbopackIgnore: true */ PAGES_DIR, id, "page.md")
  try {
    const [source, info] = await Promise.all([
      readFile(file, "utf8"),
      stat(file),
    ])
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

/** The path of a file stored with a page, or null for a name a page cannot hold. */
export function storedFile(id: string, name: string) {
  return ID.test(id) && FILE.test(name)
    ? join(/* turbopackIgnore: true */ PAGES_DIR, id, name)
    : null
}
