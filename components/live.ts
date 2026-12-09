"use client"

import * as React from "react"

/** How often an open page asks whether it changed, in ms. */
export const POLL = 2500

/**
 * Asks `url` every POLL ms while the tab is visible, with the last ETag, and
 * calls `changed` with each 200 response (the first one included). A 304
 * costs nothing; an error waits for the next tick.
 */
export function usePoll(
  url: string,
  changed: (res: Response) => void | Promise<void>
) {
  const latest = React.useRef(changed)
  React.useEffect(() => {
    latest.current = changed
  })
  React.useEffect(() => {
    let etag: string | null = null
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch(url, {
            headers: etag ? { "if-none-match": etag } : {},
            cache: "no-store",
          })
          const next = res.headers.get("etag")
          if (res.status === 200 && !stopped) await latest.current(res)
          if (next) etag = next
        } catch {
          // Offline for a moment: ask again on the next tick.
        }
      }
      if (!stopped) timer = setTimeout(tick, POLL)
    }
    tick()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [url])
}

/** True for the layouts drawn as one full-window HTML file. */
export function isFramed(layout: unknown) {
  return layout === "blank" || layout === "canvas"
}
