import { describe, expect, test } from "bun:test"
import { parseRange } from "./range"

describe("parseRange", () => {
  test("no header or a malformed one sends the whole file", () => {
    for (const h of [
      null,
      "",
      "bytes=-",
      "items=0-1",
      "bytes=0-1,4-5",
      "bytes=a-b",
    ])
      expect(parseRange(h, 100)).toBeNull()
  })
  test("reads start-end, start- and -suffix", () => {
    expect(parseRange("bytes=0-1", 100)).toEqual({ start: 0, end: 1 })
    expect(parseRange("bytes=10-", 100)).toEqual({ start: 10, end: 99 })
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 })
    expect(parseRange("bytes=-500", 100)).toEqual({ start: 0, end: 99 })
    expect(parseRange("bytes=50-500", 100)).toEqual({ start: 50, end: 99 })
  })
  test("a range outside the file is unsatisfiable", () => {
    expect(parseRange("bytes=100-", 100)).toBe("unsatisfiable")
    expect(parseRange("bytes=5-2", 100)).toBe("unsatisfiable")
    expect(parseRange("bytes=-0", 100)).toBe("unsatisfiable")
    expect(parseRange("bytes=0-", 0)).toBe("unsatisfiable")
  })
})
