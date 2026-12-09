import { lookup } from "node:dns/promises"
import { request } from "node:https"
import { BlockList, isIP } from "node:net"
import type { Tree } from "@/lib/page/tree"
import { place } from "@/lib/page-place"

/**
 * Whether another site lets dev.zyx.tw show it in a frame. The server asks the
 * site once (headers only) and remembers the answer; a page draws a site that
 * refuses as a link card instead of a broken frame.
 *
 * The server fetches an address a page names, so the ask is fenced: https on
 * port 443 only, every address the name resolves to must be public, the
 * connection goes to the address that was checked (no second lookup), at
 * most 3 redirects, each checked the same way, and 3 s in all. Nothing of the
 * answer but the verdict leaves this file.
 */

/** The origin that embeds the frames: the same public URL the MCP tools use. */
const EMBEDDER = new URL(process.env.PUBLIC_URL || "https://dev.zyx.tw")
const TIMEOUT = 3000
const HOPS = 3
/** How long an answer holds: a site's own answer for hours, no answer for minutes. */
const TTL = {
  allowed: 6 * 3600_000,
  refused: 6 * 3600_000,
  unknown: 5 * 60_000,
}
const CACHE_MAX = 500
/** A longer URL is never asked: it bounds what the cache holds. */
const URL_MAX = 2048
/** At most this many sites are asked per write. */
export const FRAMES_MAX = 20

export type Embed = "allowed" | "refused" | "unknown"

const cache = new Map<string, { verdict: Embed; at: number }>()

/** Addresses the server must never connect to. */
const PRIVATE = new BlockList()
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  PRIVATE.addSubnet(net, bits, "ipv4")
/** IPv6: only global unicast (2000::/3), less its special ranges. */
const GLOBAL6 = new BlockList()
GLOBAL6.addSubnet("2000::", 3, "ipv6")
for (const [net, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const)
  PRIVATE.addSubnet(net, bits, "ipv6")

export function isPublic(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !PRIVATE.check(address, "ipv4")
  if (family !== 6) return false
  const lower = address.toLowerCase()
  // An IPv4 address written as IPv6 is judged as IPv4.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower)
  if (mapped) return isPublic(mapped[1])
  if (lower.startsWith("::ffff:")) return false
  return GLOBAL6.check(address, "ipv6") && !PRIVATE.check(address, "ipv6")
}

/** The URL when the server may ask it at all, else null. */
export function askable(src: string): URL | null {
  if (src.length > URL_MAX || !URL.canParse(src)) return null
  const url = new URL(src)
  if (url.protocol !== "https:" || url.port !== "") return null
  if (url.username || url.password) return null
  if (url.hostname.replace(/\.$/, "") === EMBEDDER.hostname) return null
  // A bare address skips DNS but is held to the same rule below.
  return url
}

/** What the site said last, without asking. */
export function knownEmbed(src: string): Embed | undefined {
  const hit = cache.get(src)
  return hit && Date.now() - hit.at < TTL[hit.verdict] ? hit.verdict : undefined
}

/** Whether the site at `src` lets dev.zyx.tw frame it. Never throws. */
export async function checkEmbed(src: string): Promise<Embed> {
  const known = knownEmbed(src)
  if (known) return known
  const url = askable(src)
  if (!url) return "unknown"
  // One wall-clock limit over every lookup, handshake and header of every
  // hop: on expiry the request is aborted and the answer is unknown.
  const signal = AbortSignal.timeout(TIMEOUT)
  let verdict: Embed = "unknown"
  try {
    verdict = await Promise.race([
      ask(url, signal, HOPS),
      new Promise<Embed>((resolve) =>
        signal.addEventListener("abort", () => resolve("unknown"), {
          once: true,
        })
      ),
    ])
  } catch {
    verdict = "unknown"
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!)
  cache.set(src, { verdict, at: Date.now() })
  return verdict
}

async function ask(
  url: URL,
  signal: AbortSignal,
  hops: number
): Promise<Embed> {
  const host = url.hostname.replace(/^\[|\]$/g, "")
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await lookup(host, { all: true, verbatim: true })
  if (!addresses.length || !addresses.every((a) => isPublic(a.address)))
    return "unknown"
  const pinned = addresses[0]
  if (signal.aborted) return "unknown"

  const res = await new Promise<{
    status: number
    headers: Record<string, string | string[] | undefined>
  }>((resolve, reject) => {
    const req = request(
      {
        host: pinned.address,
        family: pinned.family,
        port: 443,
        servername: isIP(host) ? undefined : host,
        path: url.pathname + url.search,
        method: "GET",
        headers: {
          host: url.host,
          "user-agent": "dev.zyx.tw frame check",
          accept: "text/html",
        },
        signal,
      },
      (r) => {
        resolve({ status: r.statusCode ?? 0, headers: r.headers })
        // Only the headers matter: drop the body unread.
        r.destroy()
      }
    )
    req.on("error", reject)
    req.end()
  })

  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.location
    if (hops <= 0 || typeof location !== "string") return "unknown"
    if (!URL.canParse(location, url)) return "unknown"
    const next = askable(new URL(location, url).href)
    return next ? ask(next, signal, hops - 1) : "unknown"
  }
  // Only a real page speaks for the site: an error page may refuse for itself.
  if (res.status < 200 || res.status >= 300) return "unknown"
  return framable(res.headers) ? "allowed" : "refused"
}

/** Whether these response headers let EMBEDDER frame the page. */
export function framable(
  headers: Record<string, string | string[] | undefined>
): boolean {
  const all = (name: string) => {
    const v = headers[name]
    return v === undefined ? [] : Array.isArray(v) ? v : [v]
  }
  // Every policy is enforced; one header may carry several, comma-separated.
  const ancestors = all("content-security-policy")
    .flatMap((h) => h.split(","))
    .map((policy) =>
      policy
        .split(";")
        .map((d) => d.trim().split(/\s+/))
        .find((d) => d[0]?.toLowerCase() === "frame-ancestors")
    )
    .filter((d): d is string[] => d !== undefined)
  // frame-ancestors wins over X-Frame-Options when it is there.
  if (ancestors.length) return ancestors.every((d) => allows(d.slice(1)))
  const xfo = all("x-frame-options").join(",").toLowerCase()
  return !/\b(deny|sameorigin)\b/.test(xfo)
}

function allows(sources: string[]): boolean {
  const own = EMBEDDER.hostname
  const scheme = EMBEDDER.protocol.slice(0, -1)
  const port = EMBEDDER.port || (scheme === "https" ? "443" : "80")
  return sources.some((raw) => {
    const s = raw.toLowerCase().replace(/\/$/, "")
    if (s === "*") return true
    // A scheme source: the same scheme, or http: also allowing https (CSP3).
    if (/^[a-z][a-z0-9+.-]*:$/.test(s))
      return s === `${scheme}:` || (s === "http:" && scheme === "https")
    if (s.startsWith("'")) return false
    const m =
      /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*\.)?([^/:]+)(?::(\d+|\*))?$/.exec(s)
    if (!m) return false
    const [, srcScheme, wild, host, srcPort] = m
    // An http source also matches https, never the other way (CSP3).
    const upgraded = srcScheme === "http" && scheme === "https"
    if (srcScheme && srcScheme !== scheme && !upgraded) return false
    if (srcPort !== "*") {
      // An omitted port is the default port of the source's scheme; an http
      // source upgraded to https also matches 443 for its 80.
      const base = srcScheme ?? scheme
      const want = srcPort ?? (base === "https" ? "443" : "80")
      const ok = want === port || (upgraded && want === "80" && port === "443")
      if (!ok) return false
    }
    return wild ? own.endsWith(`.${host}`) : own === host
  })
}

type Raw = Record<string, unknown>

const isObj = (v: unknown): v is Raw =>
  typeof v === "object" && v !== null && !Array.isArray(v)

/** The https frames of a tree's blocks that may still be embedded. */
function frames(blocks: unknown): string[] {
  if (!Array.isArray(blocks)) return []
  const out = new Set<string>()
  for (const b of blocks)
    if (
      isObj(b) &&
      b.type === "frame" &&
      typeof b.src === "string" &&
      b.embed === undefined &&
      askable(b.src) !== null
    )
      out.add(b.src)
  return [...out]
}

/** Ask every site a page frames (at most 20, in parallel); the answers are kept. */
export async function askFrames(blocks: unknown): Promise<number> {
  const unasked = frames(blocks).filter((src) => knownEmbed(src) === undefined)
  await Promise.all(unasked.slice(0, FRAMES_MAX).map((src) => checkEmbed(src)))
  return Math.max(0, unasked.length - FRAMES_MAX)
}

/**
 * The tree with `embed: false` on each frame whose site refused, from the
 * answers askFrames kept, and those sites. Synchronous: it runs inside the
 * page's write queue, which never waits on the network.
 */
export function markRefused(value: unknown): {
  value: unknown
  refused: string[]
} {
  if (!isObj(value) || !Array.isArray(value.blocks))
    return { value, refused: [] }
  const refused: string[] = []
  const blocks = value.blocks.map((b) => {
    if (
      isObj(b) &&
      b.type === "frame" &&
      typeof b.src === "string" &&
      b.embed === undefined &&
      knownEmbed(b.src) === "refused"
    ) {
      refused.push(b.src)
      return { ...b, embed: false }
    }
    return b
  })
  return { value: { ...value, blocks }, refused: [...new Set(refused)] }
}

/** The frames of a Markdown page whose site refuses, for the writer to mark. */
export async function refusedIn(
  page: Tree
): Promise<{ refused: string[]; skipped: number }> {
  const blocks = place(page).blocks.map((b) => b.block as unknown)
  const skipped = await askFrames(blocks)
  return {
    refused: frames(blocks).filter((src) => knownEmbed(src) === "refused"),
    skipped,
  }
}
