import { createHash, timingSafeEqual } from "node:crypto"

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"

import { makeServer } from "@/lib/mcp"

export const dynamic = "force-dynamic"

/** The MCP tools at /mcp, for whoever holds DEV_TOKEN. */
const TOKEN = process.env.DEV_TOKEN || ""
const LIMIT = 32 * 1024 * 1024

const digest = (value: string) => createHash("sha256").update(value).digest()

function allowed(request: Request) {
  const got = /^Bearer (.+)$/.exec(
    request.headers.get("authorization") ?? ""
  )?.[1]
  return Boolean(TOKEN && got && timingSafeEqual(digest(got), digest(TOKEN)))
}

async function handle(request: Request) {
  if (!TOKEN)
    return Response.json(
      { error: "MCP is off: DEV_TOKEN is not set on the server." },
      { status: 503 }
    )
  if (!allowed(request))
    return Response.json(
      { error: "Send Authorization: Bearer <token>." },
      { status: 401 }
    )
  if (request.method !== "POST")
    return Response.json({ error: "POST JSON-RPC to /mcp." }, { status: 405 })
  const body = await readLimited(request)
  if (body === null)
    return Response.json(
      {
        error:
          "A request is 32 MiB at most. Split the files over more put calls.",
      },
      { status: 413 }
    )
  let parsedBody: unknown
  try {
    parsedBody = JSON.parse(body)
  } catch {
    return Response.json(
      { error: "The body must be JSON-RPC." },
      { status: 400 }
    )
  }

  // Each request gets its own server and transport: no session lives between two calls.
  const server = makeServer()
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  await server.connect(transport)
  try {
    return await transport.handleRequest(request, { parsedBody })
  } finally {
    await transport.close()
    await server.close()
  }
}

/** The body as text, or null once it passes LIMIT, however it is sent. */
async function readLimited(request: Request) {
  if (!request.body) return ""
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > LIMIT) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString("utf8")
}

export { handle as GET, handle as POST, handle as DELETE }
