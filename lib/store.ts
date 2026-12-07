import { randomUUID } from "node:crypto"
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { FILE, ID } from "@/lib/names"
import { PAGES_DIR } from "@/lib/pages"

/** Writes go only through here: names checked, each file swapped in whole. */

export function pageDir(id: string) {
  if (!ID.test(id)) throw new StoreError(`The id must match ${ID.source}.`)
  return join(/* turbopackIgnore: true */ PAGES_DIR, id)
}

export async function filesOf(id: string): Promise<string[]> {
  try {
    return (await readdir(pageDir(id))).filter((name) => FILE.test(name))
  } catch {
    return []
  }
}

export async function writeFiles(
  id: string,
  files: { name: string; body: Buffer }[]
) {
  const dir = pageDir(id)
  for (const { name } of files)
    if (name !== "page.md" && !FILE.test(name))
      throw new StoreError(
        `${name} is not a file a page can hold: lowercase letters, digits and dashes, then one of .html .png .jpg .jpeg .webp .gif .svg .json .mp4 .webm .glb.`
      )
  await mkdir(dir, { recursive: true })
  for (const { name, body } of files) {
    const tmp = join(dir, `.put-${randomUUID()}`)
    try {
      await writeFile(tmp, body, { flag: "wx" })
      await rename(tmp, join(dir, name))
    } finally {
      await rm(tmp, { force: true })
    }
  }
}

/** Removes one file, or the whole page when `name` is left out. */
export async function removePage(id: string, name?: string) {
  const dir = pageDir(id)
  if (name === undefined) return rm(dir, { recursive: true, force: true })
  if (name === "page.md")
    throw new StoreError("Remove the whole page by leaving file out.")
  if (!FILE.test(name)) throw new StoreError(`${name} is not a page file.`)
  await rm(join(dir, name), { force: true })
}

/** An error the caller made, shown to it as written. */
export class StoreError extends Error {}
