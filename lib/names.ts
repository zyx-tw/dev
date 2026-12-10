/**
 * A page id: its path on dev.zyx.tw, at most 64 characters. `mcp` and
 * `healthz` are the site's own routes, so no page can take them.
 */
export const ID = /^(?!(?:mcp|healthz)$)[a-z0-9-]{1,64}$/

/**
 * A file stored with a page, at most 64 characters before the extension.
 * `page.json` is the address of the page's tree, so no file can take it.
 */
export const FILE =
  /^(?!page\.json$)[a-z0-9-]{1,64}\.(html|png|jpg|jpeg|webp|gif|svg|json|mp4|webm|glb)$/

const PICTURE = /^[a-z0-9-]+\.(png|jpg|jpeg|webp|gif|svg)$/

/** A picture on a page: a file stored with it, or a dev.zyx.tw URL. */
export function pagePictures(id: string) {
  return (src: string) =>
    src.startsWith("https://dev.zyx.tw/")
      ? src
      : PICTURE.test(src)
        ? `/${id}/${src}`
        : null
}

const VIDEO = /^[a-z0-9-]+\.(mp4|webm)$/

/** A video on a page: a file stored with it, or a dev.zyx.tw URL. */
export function pageVideos(id: string) {
  return (src: string) =>
    src.startsWith("https://dev.zyx.tw/")
      ? src
      : VIDEO.test(src)
        ? `/${id}/${src}`
        : null
}
