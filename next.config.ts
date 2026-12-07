import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: { root: import.meta.dirname },
  experimental: {
    // The proxy buffers a request body and cuts it at this size without an
    // error. Keep it above the 32 MiB /mcp limit, so /mcp sees an oversized
    // body and answers 413 instead of reading a cut one.
    proxyClientMaxBodySize: "33mb",
  },
}

export default nextConfig
