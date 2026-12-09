import { randomUUID } from "node:crypto"
import { lstat, mkdir, readdir, rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { FILE, ID } from "@/lib/names"
import { LEGACY_IDS } from "@/lib/legacy"
import { isPlainDir, PAGES_DIR, SOURCES, type SourceName } from "@/lib/pages"

/** Writes go only through here: names checked, each file swapped in whole. */

const NAMES =
  "lowercase letters, digits and dashes, at most 64, then one of .html .png .jpg .jpeg .webp .gif .svg .json .mp4 .webm .glb; page.json is taken"

export function pageDir(id: string) {
  if (!ID.test(id))
    throw new StoreError(
      "The id is lowercase letters, digits and dashes, at most 64; mcp and healthz are taken."
    )
  return join(/* turbopackIgnore: true */ PAGES_DIR, id)
}

/** The page's directory if it is a plain one; a symlink or a file there is refused. */
async function ownDir(id: string, create: boolean) {
  const dir = pageDir(id)
  if (create && !isPlainDir(dir)) {
    await mkdir(/* turbopackIgnore: true */ PAGES_DIR, { recursive: true })
    // Two first writes to one page may race here; the loser finds it made.
    await mkdir(dir).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error
    })
  }
  try {
    if ((await lstat(dir)).isDirectory()) return dir
  } catch {
    return null
  }
  throw new StoreError(`${id} is not a page directory on the server.`)
}

/** The plain files stored with a page. */
export async function filesOf(id: string): Promise<string[]> {
  const dir = pageDir(id)
  if (!isPlainDir(dir)) return []
  const out: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true }))
    if (entry.isFile() && FILE.test(entry.name)) out.push(entry.name)
  return out
}

export async function writeFiles(
  id: string,
  files: { name: string; body: Buffer }[]
) {
  // Only new writes are refused, so an existing page can still be read and removed.
  if (LEGACY_IDS.has(id))
    throw new StoreError(
      `${id} is an address of the old site; pick another id.`
    )
  for (const { name } of files)
    if (!(SOURCES as readonly string[]).includes(name) && !FILE.test(name))
      throw new StoreError(`${name} is not a file a page can hold: ${NAMES}.`)
  const dir = await ownDir(id, true)
  if (!dir) throw new StoreError(`${id} could not be made.`)
  for (const { name, body } of files) {
    const tmp = join(/* turbopackIgnore: true */ dir, `.put-${randomUUID()}`)
    try {
      await writeFile(tmp, body, { flag: "wx" })
      await rename(tmp, join(/* turbopackIgnore: true */ dir, name))
    } finally {
      await rm(tmp, { force: true })
    }
  }
}

/** The tail of each page's queue of source writes. */
const queues = new Map<string, Promise<unknown>>()

/**
 * Runs `work` once every earlier source write of page `id` has finished, so
 * two writes never interleave (the service is one process).
 */
function queued<T>(id: string, work: () => Promise<T>): Promise<T> {
  const run = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(work)
  const tail = run.catch(() => {})
  queues.set(id, tail)
  void tail.then(() => {
    if (queues.get(id) === tail) queues.delete(id)
  })
  return run
}

/**
 * Stores a page's source as `kind` and removes the other source file, so a
 * page is never both. The old one goes after the new one is in place.
 */
export function writeSource(id: string, kind: SourceName, body: Buffer) {
  return queued(id, () => replaceSource(id, kind, body))
}

/**
 * Changes a page's source from what it is now: `change` reads the page and
 * returns the new source, inside the same turn of the queue, so no other
 * write lands between the read and the write.
 */
export function updateSource<T>(
  id: string,
  change: () => Promise<{ kind: SourceName; body: Buffer; result: T } | null>
): Promise<T | null> {
  return queued(id, async () => {
    // null: nothing to change, nothing is written.
    const next = await change()
    if (!next) return null
    await replaceSource(id, next.kind, next.body)
    return next.result
  })
}

async function replaceSource(id: string, kind: SourceName, body: Buffer) {
  await writeFiles(id, [{ name: kind, body }])
  const dir = await ownDir(id, false)
  if (!dir) return
  for (const other of SOURCES)
    if (other !== kind)
      await rm(join(/* turbopackIgnore: true */ dir, other), { force: true })
}

/** Removes one file, or the whole page when `name` is left out. */
export async function removePage(id: string, name?: string) {
  if ((SOURCES as readonly string[]).includes(name ?? ""))
    throw new StoreError("Remove the whole page by leaving file out.")
  if (name !== undefined && !FILE.test(name))
    throw new StoreError(`${name} is not a page file: ${NAMES}.`)
  // In the page's queue: a change already waiting (a frame marked after a
  // write) runs first and finds no page afterwards, so it cannot restore it.
  return queued(id, async () => {
    const dir = await ownDir(id, false)
    if (!dir) throw new StoreError(`There is no page ${id}.`)
    if (name === undefined) return rm(dir, { recursive: true, force: true })
    await rm(join(/* turbopackIgnore: true */ dir, name), { force: true })
  })
}

/** An error the caller made, shown to it as written. */
export class StoreError extends Error {}
