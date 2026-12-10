import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { TopCorners } from "@/components/corners"
import { LiveFrame } from "@/components/live-frame"
import { PageScreen } from "@/components/page-screen"
import { SANDBOX } from "@/lib/frame"
import type { Tree } from "@/lib/page/tree"
import { target } from "@/lib/page-place"
import { readStored, storedFile } from "@/lib/pages"
import { withPictureSizes } from "@/lib/picture-size"

export const dynamic = "force-dynamic"

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ b?: string | string[] }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const stored = await readStored((await params).id)
  return { title: stored?.page.title || stored?.id || "Not found" }
}

export default async function Page({ params, searchParams }: Props) {
  const { id } = await params
  const { b } = await searchParams
  const stored = await readStored(id)
  if (!stored) notFound()
  const { page } = stored
  const title = page.title || id
  const trail = [{ label: "Dev", href: "/" }, { label: title }]

  if (page.layout === "blank")
    return <LiveFrame id={id} page={page} sandbox={SANDBOX} />

  if (page.layout === "canvas")
    return (
      <>
        <LiveFrame id={id} page={page} sandbox={SANDBOX} />
        <TopCorners trail={trail} />
      </>
    )

  return (
    <PageScreen
      // A new page starts fresh: its own live copy and view.
      key={`${id}?${typeof b === "string" ? b : ""}`}
      id={id}
      initial={await withPictureSizes(id, page, storedFile)}
      titles={await linkedTitles(page)}
      block={typeof b === "string" ? b : undefined}
    />
  )
}

/** The titles of the pages this page's edges lead to, for their page cards. */
async function linkedTitles(page: Tree): Promise<Record<string, string>> {
  const ids = new Set<string>()
  for (const edge of page.edges ?? []) {
    const to =
      typeof edge === "object" && edge !== null
        ? (edge as { to?: unknown }).to
        : undefined
    const t = typeof to === "string" ? target(to) : null
    if (t?.kind === "page") ids.add(t.page)
  }
  const out: Record<string, string> = {}
  await Promise.all(
    [...ids].slice(0, 50).map(async (other) => {
      const stored = await readStored(other)
      // A draft is not public yet: its card shows the bare path.
      if (stored && !stored.page.draft) out[other] = stored.page.title || other
    })
  )
  return out
}
