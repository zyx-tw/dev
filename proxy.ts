import { existsSync } from "node:fs"
import { join } from "node:path"

import { NextResponse, type NextRequest } from "next/server"

import { pageExists } from "@/lib/pages"

/**
 * dev.zyx.tw keeps every address it ever served. This app answers for its
 * home, its pages and its own build files; every other path goes to the old
 * site at LEGACY_ORIGIN, unchanged.
 */
const LEGACY_ORIGIN = process.env.LEGACY_ORIGIN

const STATIC = join(/* turbopackIgnore: true */ process.cwd(), ".next")

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  if (pathname === "/" || pathname === "/healthz") return NextResponse.next()

  // This build's own files. The old site is a Next app too, so the prefix alone
  // does not say whose a file is.
  if (pathname.startsWith("/_next/")) {
    const ours =
      pathname.startsWith("/_next/static/") &&
      !pathname.includes("..") &&
      existsSync(join(STATIC, decodeURIComponent(pathname.slice(6))))
    return ours ? NextResponse.next() : legacy(request)
  }

  const [first, ...rest] = pathname.slice(1).split("/")
  const format = /^([a-z0-9-]+)\.(json|md)$/.exec(first)
  if (format && rest.length === 0 && pageExists(format[1])) {
    const url = request.nextUrl.clone()
    url.pathname = `/${format[1]}/page.${format[2]}`
    return NextResponse.rewrite(url)
  }
  if (rest.length <= 1 && pageExists(first)) return NextResponse.next()

  return legacy(request)

  function legacy(req: NextRequest) {
    if (!LEGACY_ORIGIN) return new NextResponse("Not found", { status: 404 })
    return NextResponse.rewrite(new URL(pathname + search, LEGACY_ORIGIN), {
      request: { headers: req.headers },
    })
  }
}
