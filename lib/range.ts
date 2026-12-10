/**
 * Reads one HTTP Range header (`bytes=start-end`, `bytes=start-` or
 * `bytes=-suffix`) against a file of `size` bytes. Safari plays a video only
 * when the server answers ranges with 206, so stored mp4 files need this.
 *
 * Returns the inclusive byte span, `null` when there is no usable header (send
 * the whole file), or "unsatisfiable" for a range outside the file (send 416).
 * A list of several ranges is answered with the whole file.
 */
export function parseRange(
  header: string | null,
  size: number
): { start: number; end: number } | null | "unsatisfiable" {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (m[1] === "" && m[2] === "")) return null
  if (m[1] === "") {
    const suffix = Number(m[2])
    if (suffix === 0 || size === 0) return "unsatisfiable"
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }
  const start = Number(m[1])
  const end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1)
  if (start >= size || end < start) return "unsatisfiable"
  return { start, end }
}
