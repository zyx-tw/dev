/**
 * What a page's own HTML may do: run scripts, open links and submit forms,
 * from an opaque origin, so it never reaches dev.zyx.tw's cookies or storage.
 * The iframe and the file's response both say it.
 */
export const SANDBOX =
  "allow-scripts allow-popups allow-forms allow-pointer-lock"
