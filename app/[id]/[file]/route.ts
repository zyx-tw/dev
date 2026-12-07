import { readFile } from "node:fs/promises"
import { extname } from "node:path"

import { SANDBOX } from "@/lib/frame"
import { readStored, storedFile } from "@/lib/pages"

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
  _request: Request,
  { params }: { params: Promise<{ id: string; file: string }> }
) {
  const { id, file } = await params

  if (file === "page.json" || file === "page.md") {
    const stored = await readStored(id)
    if (!stored) return notFound()
    return file === "page.json"
      ? Response.json(stored.page, { headers: cors })
      : new Response(stored.source, {
          headers: { ...cors, "content-type": "text/markdown; charset=utf-8" },
        })
  }

  const path = await storedFile(id, file)
  if (!path) return notFound()
  try {
    const body = await readFile(path)
    const type = TYPES[extname(file)]
    return new Response(body, {
      headers: {
        "content-type": type,
        "x-content-type-options": "nosniff",
        // SVG and HTML can run script: both get an opaque origin.
        ...(type.startsWith("text/html") || type.startsWith("image/svg")
          ? { "content-security-policy": `sandbox ${SANDBOX}` }
          : {}),
      },
    })
  } catch {
    return notFound()
  }
}

const cors = { "access-control-allow-origin": "*" }

function notFound() {
  return new Response("Not found", { status: 404 })
}
