/** A page id: its path on dev.zyx.tw. */
export const ID = /^[a-z0-9-]+$/

/** A file stored with a page. */
export const FILE =
  /^[a-z0-9-]+\.(html|png|jpg|jpeg|webp|gif|svg|json|mp4|webm|glb)$/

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
