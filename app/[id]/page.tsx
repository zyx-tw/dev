import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { TopCorners } from "@/components/corners"
import { PageView } from "@/components/page-view"
import { TaskShell } from "@/components/task-shell"
import { SANDBOX } from "@/lib/frame"
import { readStored } from "@/lib/pages"

export const dynamic = "force-dynamic"

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const stored = await readStored((await params).id)
  return { title: stored?.page.title || stored?.id || "Not found" }
}

export default async function Page({ params }: Props) {
  const { id } = await params
  const stored = await readStored(id)
  if (!stored) notFound()
  const { page } = stored
  const title = page.title || id
  const trail = [{ label: "Dev", href: "/" }, { label: title }]
  const source = (
    <a href={`/${id}.md`} className="uppercase">
      Source
    </a>
  )

  if (page.layout === "blank")
    return (
      <iframe
        src={`/${id}/${page.src}`}
        title={title}
        sandbox={SANDBOX}
        className="fixed inset-0 size-full border-0"
      />
    )

  if (page.layout === "canvas")
    return (
      <>
        <TopCorners trail={trail} nav={source} />
        <iframe
          src={`/${id}/${page.src}`}
          title={title}
          sandbox={SANDBOX}
          className="fixed inset-x-0 top-16 h-[calc(100dvh-4rem)] w-full border-0"
        />
      </>
    )

  return (
    <TaskShell
      title={title}
      trail={trail}
      actions={source}
      wide={page.layout !== "article"}
    >
      {page.layout === "deck" && (
        <iframe
          src={`https://slide.zyx.tw/${page.deck}`}
          title={title}
          allow="fullscreen"
          className="mb-10 aspect-video w-full rounded-control border-0 bg-muted"
        />
      )}
      <PageView id={id} blocks={page.blocks} layout={page.layout} />
    </TaskShell>
  )
}
