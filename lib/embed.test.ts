import { describe, expect, test } from "bun:test"
import { askable, checkEmbed, framable, isPublic, markRefused } from "./embed"

describe("isPublic", () => {
  test("refuses private, local, tailnet and mapped addresses", () => {
    for (const a of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.1",
      "192.168.1.1",
      "100.100.1.1",
      "169.254.169.254",
      "0.0.0.0",
      "::1",
      "::",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "64:ff9b:1::1",
      "64:ff9b::7f00:1",
      "2002:7f00:1::",
      "2001::1",
      "2001:db8::1",
      "::7f00:1",
      "not an address",
    ])
      expect(isPublic(a)).toBe(false)
  })
  test("allows public ones", () => {
    for (const a of [
      "1.1.1.1",
      "140.113.1.1",
      "2606:4700::1111",
      "::ffff:1.1.1.1",
    ])
      expect(isPublic(a)).toBe(true)
  })
})

describe("askable", () => {
  test("only https on the default port, no credentials, not this site", () => {
    expect(askable("https://example.com/a?b=1")).not.toBeNull()
    for (const u of [
      "http://example.com",
      "https://example.com:8443/",
      "https://u:p@example.com/",
      "https://dev.zyx.tw/x",
      "https://dev.zyx.tw./x",
      "https://example.com/" + "a".repeat(3000),
      "file:///etc/passwd",
      "not a url",
    ])
      expect(askable(u)).toBeNull()
  })
})

describe("framable", () => {
  test("X-Frame-Options", () => {
    expect(framable({})).toBe(true)
    expect(framable({ "x-frame-options": "DENY" })).toBe(false)
    expect(framable({ "x-frame-options": "sameorigin" })).toBe(false)
  })
  test("frame-ancestors wins over X-Frame-Options", () => {
    const xfo = { "x-frame-options": "DENY" }
    expect(
      framable({ ...xfo, "content-security-policy": "frame-ancestors *" })
    ).toBe(true)
    expect(
      framable({
        "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
      })
    ).toBe(false)
    expect(
      framable({ "content-security-policy": "frame-ancestors 'self'" })
    ).toBe(false)
    expect(
      framable({
        "content-security-policy": "frame-ancestors https://*.zyx.tw",
      })
    ).toBe(true)
    expect(
      framable({ "content-security-policy": "frame-ancestors dev.zyx.tw" })
    ).toBe(true)
    expect(
      framable({
        "content-security-policy": "frame-ancestors https://evil-zyx.tw",
      })
    ).toBe(false)
    expect(
      framable({
        "content-security-policy": "frame-ancestors http://dev.zyx.tw",
      })
    ).toBe(true)
    expect(
      framable({ "content-security-policy": "frame-ancestors https:" })
    ).toBe(true)
  })
  test("every policy must allow it", () => {
    expect(
      framable({
        "content-security-policy": [
          "frame-ancestors *",
          "frame-ancestors 'none'",
        ],
      })
    ).toBe(false)
    expect(
      framable({
        "content-security-policy": "frame-ancestors *, frame-ancestors 'none'",
      })
    ).toBe(false)
  })
})

test("ports follow the scheme's default", () => {
  const csp = (v: string) =>
    framable({ "content-security-policy": `frame-ancestors ${v}` })
  expect(csp("https://dev.zyx.tw:443")).toBe(true)
  expect(csp("dev.zyx.tw:80")).toBe(false)
  expect(csp("http://dev.zyx.tw:80")).toBe(true)
  expect(csp("wss:")).toBe(false)
})

describe("checkEmbed", () => {
  test("never connects to a private address", async () => {
    expect(await checkEmbed("https://127.0.0.1/")).toBe("unknown")
    expect(await checkEmbed("https://[::1]/")).toBe("unknown")
    expect(await checkEmbed("https://localhost/")).toBe("unknown")
  })
})

describe("markRefused", () => {
  test("leaves a tree alone when no site was found refusing", () => {
    const tree = {
      v: 1,
      blocks: [{ type: "frame", src: "https://unasked.example/" }],
    }
    expect(markRefused(tree)).toEqual({ value: tree, refused: [] })
  })
})

test("markRefused keeps a frame the writer marked embed: true", () => {
  const tree = {
    v: 1,
    blocks: [{ type: "frame", src: "https://x.example/", embed: true }],
  }
  expect(markRefused(tree).refused).toEqual([])
})
