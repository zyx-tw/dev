import { createHash } from "node:crypto"
import { open, readFile, stat } from "node:fs/promises"
import { extname } from "node:path"

import { SANDBOX } from "@/lib/frame"
import { toMarkdown } from "@/lib/page/tree"
import { readStored, storedFile } from "@/lib/pages"
import { withPictureSizes } from "@/lib/picture-size"
import { parseRange } from "@/lib/range"

export const dynamic = "force-dynamic"

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".glb": "model/gltf-binary",
}

/**
 * `/<id>/<file>`: a file stored with a page. The proxy also sends `/<id>.json`
 * here as `page.json` (the tree) and `/<id>.md` as `page.md` (the source).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; file: string }> }
) {
  const { id, file } = await params

  if (file === "page.json" || file === "page.md") {
    const stored = await readStored(id)
    if (!stored) return notFound()
    // Open pages ask every few seconds whether the page changed; the answer
    // is a 304 until a write replaces the source.
    // The tree carries each picture's size, so replacing a picture changes it too.
    const page = await withPictureSizes(id, stored.page, storedFile)
    const hash = createHash("sha256")
      .update(stored.source)
      .update(JSON.stringify(page.blocks))
      .digest("base64url")
    const etag = `"${stored.kind}-${hash.slice(0, 22)}"`
    const headers = { ...cors, etag, "cache-control": "no-cache" }
    if (request.headers.get("if-none-match") === etag)
      return new Response(null, { status: 304, headers })
    if (file === "page.json") return Response.json(page, { headers })
    // A page written as JSON reads as Markdown with kilo blocks.
    return new Response(
      stored.kind === "page.md" ? stored.source : toMarkdown(stored.page),
      {
        headers: { ...headers, "content-type": "text/markdown; charset=utf-8" },
      }
    )
  }

  const path = await storedFile(id, file)
  if (!path) return notFound()
  try {
    // An open page asks whether its HTML changed: a 304 until a put replaces it.
    const info = await stat(path)
    const etag = `"f-${Math.round(info.mtimeMs * 1000).toString(36)}-${info.size.toString(36)}"`
    const cached = { etag, "cache-control": "no-cache" }
    const type = TYPES[extname(file)]
    if (request.headers.get("if-none-match") === etag)
      return new Response(null, {
        status: 304,
        headers: type === "application/json" ? { ...cached, ...cors } : cached,
      })
    const base = {
      ...cached,
      "content-type": type,
      "accept-ranges": "bytes",
      "x-content-type-options": "nosniff",
      // A video opens in place and saves under its own name (SPEC, Videos).
      ...(type.startsWith("video/")
        ? { "content-disposition": `inline; filename="${file}"` }
        : {}),
      // A page's own HTML runs from an opaque origin, so it reads the data
      // stored beside it only when the response allows any origin.
      ...(type === "application/json" ? cors : {}),
      // SVG and HTML can run script: both get an opaque origin.
      ...(type.startsWith("text/html") || type.startsWith("image/svg")
        ? { "content-security-policy": `sandbox ${SANDBOX}` }
        : {}),
    }
    // Safari plays a video only when ranges come back as 206.
    const range = parseRange(request.headers.get("range"), info.size)
    if (range === "unsatisfiable")
      return new Response(null, {
        status: 416,
        headers: { "content-range": `bytes */${info.size}` },
      })
    if (range) {
      const length = range.end - range.start + 1
      const chunk = Buffer.alloc(length)
      const handle = await open(path, "r")
      try {
        await handle.read(chunk, 0, length, range.start)
      } finally {
        await handle.close()
      }
      return new Response(chunk, {
        status: 206,
        headers: {
          ...base,
          "content-range": `bytes ${range.start}-${range.end}/${info.size}`,
        },
      })
    }
    const body = await readFile(path)
    return new Response(body, { headers: base })
  } catch {
    return notFound()
  }
}

const cors = { "access-control-allow-origin": "*" }

function notFound() {
  return new Response("Not found", { status: 404 })
}
