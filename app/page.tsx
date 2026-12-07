import Link from "next/link"

import { TaskShell } from "@/components/task-shell"
import { listStored } from "@/lib/pages"

export const dynamic = "force-dynamic"

export default async function Home() {
  const pages = await listStored()
  return (
    <TaskShell title="Dev" trail={[{ label: "Dev" }]}>
      {pages.length === 0 ? (
        <p className="text-muted-foreground">Nothing here</p>
      ) : (
        <ul className="border-t border-border">
          {pages.map(({ id, page, updated }) => (
            <li key={id} className="border-b border-border">
              <Link href={`/${id}`} className="flex gap-4 py-3">
                <span className="min-w-0 flex-1 truncate">
                  {page.title || id}
                </span>
                <span className="text-muted-foreground max-sm:sr-only">
                  {page.layout}
                </span>
                <time
                  dateTime={updated.toISOString()}
                  className="text-muted-foreground tabular-nums"
                >
                  {updated.toISOString().slice(0, 10)}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </TaskShell>
  )
}
