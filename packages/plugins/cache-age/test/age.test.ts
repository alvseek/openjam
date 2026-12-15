import { describe, expect, test } from "bun:test"
import { cacheAge, cacheMilliseconds, formatAge, lastAssistantAgeMessage, type AgeMessageInput } from "../src/age.js"

describe("cacheMilliseconds", () => {
  test("reads the durations a cache.ttl carries", () => {
    expect(cacheMilliseconds("5m")).toBe(300_000)
    expect(cacheMilliseconds("1h")).toBe(3_600_000)
    expect(cacheMilliseconds("90s")).toBe(90_000)
    expect(cacheMilliseconds("500ms")).toBe(500)
    expect(cacheMilliseconds("2d")).toBe(172_800_000)
  })

  test("has no value when it cannot be read, so nothing assumes a lifetime", () => {
    expect(cacheMilliseconds(undefined)).toBeUndefined()
    expect(cacheMilliseconds("")).toBeUndefined()
    expect(cacheMilliseconds("5 minutes")).toBeUndefined()
    expect(cacheMilliseconds("m")).toBeUndefined()
    expect(cacheMilliseconds("5w")).toBeUndefined()
    expect(cacheMilliseconds("-5m")).toBeUndefined()
  })
})

describe("formatAge", () => {
  test("has no value below a minute, so the caller can word it", () => {
    expect(formatAge(0)).toBeUndefined()
    expect(formatAge(59_999)).toBeUndefined()
  })

  test("drops the units a minute tick never shows moving", () => {
    expect(formatAge(60_000)).toBe("1m")
    expect(formatAge(185_000)).toBe("3m")
    expect(formatAge(7_800_000)).toBe("2h 10m")
    expect(formatAge(100_800_000)).toBe("1d 4h")
  })
})

const now = 1_000_000_000

describe("cacheAge", () => {
  test("counts from the request that wrote the cache", () => {
    expect(cacheAge({ created: now - 185_000, ttl: undefined, now })).toEqual({ age: 185_000, expired: false })
  })

  test("has no state for a session with no response yet", () => {
    expect(cacheAge({ created: undefined, ttl: "5m", now })).toBeUndefined()
  })

  test("never claims a lifetime the model does not declare", () => {
    expect(cacheAge({ created: now - 3_600_000, ttl: undefined, now })).toEqual({ age: 3_600_000, expired: false })
  })

  test("expires only after the declared lifetime, not at it", () => {
    expect(cacheAge({ created: now - 300_000, ttl: "5m", now })?.expired).toBe(false)
    expect(cacheAge({ created: now - 300_001, ttl: "5m", now })?.expired).toBe(true)
  })

  test("clamps a clock that moved backwards instead of showing a negative age", () => {
    expect(cacheAge({ created: now + 5_000, ttl: "5m", now })).toEqual({ age: 0, expired: false })
  })
})

describe("lastAssistantAgeMessage", () => {
  const message = (
    id: string,
    type: string,
    extra: Partial<AgeMessageInput> = {},
  ): AgeMessageInput & { time: { created: number } } => ({
    id,
    type,
    time: { created: 1 },
    ...extra,
  })

  test("picks the latest assistant step with usage and returns its request facts", () => {
    const messages = [
      message("u1", "user"),
      message("a1", "assistant", { tokens: {}, model: { providerID: "p", id: "one" } }),
      message("a2", "assistant", { tokens: {}, time: { created: 42 }, model: { providerID: "p", id: "two" } }),
      message("a3", "assistant"),
    ]
    expect(lastAssistantAgeMessage(messages)).toEqual({
      id: "a2",
      created: 42,
      model: { providerID: "p", id: "two" },
    })
  })

  test("ignores steps at or before a completed compaction", () => {
    const messages = [
      message("a1", "assistant", { tokens: {} }),
      message("c1", "compaction", { status: "completed" }),
      message("a2", "assistant", { tokens: {} }),
      message("c2", "compaction", { status: "running" }),
      message("a3", "assistant", { tokens: {} }),
    ]
    expect(lastAssistantAgeMessage(messages)?.id).toBe("a3")
    expect(
      lastAssistantAgeMessage([
        message("a1", "assistant", { tokens: {} }),
        message("c1", "compaction", { status: "completed" }),
      ]),
    ).toBeUndefined()
  })

  test("stops at the revert boundary and rejects an unknown boundary", () => {
    const messages = [message("a1", "assistant", { tokens: {} }), message("a2", "assistant", { tokens: {} })]
    expect(lastAssistantAgeMessage(messages, "a2")?.id).toBe("a1")
    expect(lastAssistantAgeMessage(messages, "missing")).toBeUndefined()
  })
})
