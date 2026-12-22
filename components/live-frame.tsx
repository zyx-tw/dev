"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { isFramed, usePoll } from "@/components/live"
import type { Tree } from "@/lib/page/tree"

/**
 * A blank or canvas page: its HTML file in a full-window frame. It follows
 * writes while open: a new HTML file reloads the frame, a new layout, source
 * or title draws the page again.
 */
export function LiveFrame({
  id,
  page,
  sandbox,
}: {
  id: string
  page: Tree
  sandbox: string
}) {
  const router = useRouter()
  const [version, setVersion] = React.useState(0)
  const seen = React.useRef<string | null>(null)

  usePoll(`/${id}.json`, async (res) => {
    const next = (await res.json()) as Tree
    if (
      !isFramed(next.layout) ||
      next.layout !== page.layout ||
      next.src !== page.src ||
      next.title !== page.title
    )
      router.refresh()
  })
  usePoll(`/${id}/${page.src}`, (res) => {
    const etag = res.headers.get("etag")
    if (seen.current !== null && etag !== seen.current) setVersion((v) => v + 1)
    seen.current = etag
  })

  return (
    <iframe
      key={version}
      src={`/${id}/${page.src}`}
      title={page.title || id}
      sandbox={sandbox}
      allow="clipboard-write"
      className="fixed inset-0 size-full border-0"
    />
  )
}
