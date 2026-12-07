"use client"

import { PageBlocks, type Block, type PageLayout } from "./page-blocks"

import { pagePictures } from "../lib/names"

/** A page's blocks, with pictures from the files stored with it. */
export function PageView({
  id,
  blocks,
  layout,
}: {
  id: string
  blocks: Block[]
  layout: PageLayout
}) {
  return (
    <PageBlocks blocks={blocks} layout={layout} resolve={pagePictures(id)} />
  )
}
