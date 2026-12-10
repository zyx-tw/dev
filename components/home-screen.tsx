"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import type { CanvasLinks } from "@/components/page-canvas"
import { CanvasScreen } from "@/components/page-screen"
import type { Tree } from "@/lib/page/tree"

/**
 * The home page: every page as one card, the edges between pages as lines.
 * A card opens its page.
 */
export function HomeScreen({ map }: { map: Tree }) {
  const router = useRouter()
  const links = React.useMemo<CanvasLinks>(
    () => ({
      resolveFrame: () => null,
      resolveHref: (href) => (href.startsWith("/") ? href : null),
      readHref: (id) => `/${id}`,
      targetHref: (t) =>
        t.kind === "page"
          ? `/${t.page}`
          : t.kind === "path"
            ? t.path
            : `/${t.id}`,
      navigate: (href) => router.push(href),
    }),
    [router]
  )
  return (
    <CanvasScreen
      title="Dev"
      trail={[{ label: "Dev" }]}
      page={map}
      links={links}
      storageKey="page-canvas:/"
      open="fit"
    />
  )
}
