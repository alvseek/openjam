const CACHE_UNITS = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const

type CacheUnit = keyof typeof CACHE_UNITS

function isCacheUnit(value: string): value is CacheUnit {
  return value in CACHE_UNITS
}

/** Milliseconds a prompt cache lives, from a `cache.ttl` such as `5m` or `1h`. Undefined when absent or unreadable. */
export function cacheMilliseconds(ttl: string | undefined) {
  const match = ttl?.match(/^(\d+)(ms|s|m|h|d)$/)
  if (!match) return
  const unit = match[2]
  if (!isCacheUnit(unit)) return
  return Number(match[1]) * CACHE_UNITS[unit]
}

/**
 * Elapsed time for a surface that refreshes once a minute, e.g. `1m`, `3h 12m` or `2d 4h`.
 * Undefined below a minute, where the caller supplies its own wording instead of a frozen count.
 */
export function formatAge(input: number) {
  if (input < 60_000) return
  if (input < 3_600_000) return `${Math.floor(input / 60_000)}m`
  if (input < 86_400_000) {
    const hours = Math.floor(input / 3_600_000)
    const minutes = Math.floor((input % 3_600_000) / 60_000)
    return `${hours}h ${minutes}m`
  }
  const days = Math.floor(input / 86_400_000)
  const hours = Math.floor((input % 86_400_000) / 3_600_000)
  return `${days}d ${hours}h`
}

export interface CacheAgeInput {
  readonly created: number | undefined
  readonly ttl: string | undefined
  readonly now: number
}

export interface CacheAge {
  readonly age: number
  readonly expired: boolean
}

/**
 * How long ago the last response's request was read, and whether the lifetime the model or provider declares has
 * already passed. `expired` stays false when no readable lifetime is declared.
 */
export function cacheAge(input: CacheAgeInput): CacheAge | undefined {
  if (input.created === undefined) return
  const age = Math.max(0, input.now - input.created)
  const lifetime = cacheMilliseconds(input.ttl)
  return { age, expired: lifetime !== undefined && age > lifetime }
}

export interface AgeMessageInput {
  readonly id: string
  readonly type: string
  readonly status?: string
  readonly tokens?: unknown
  readonly time?: { readonly created: number }
  readonly model?: { readonly providerID: string; readonly id: string }
}

export interface AgeAssistantMessage {
  readonly id: string
  readonly created: number | undefined
  readonly model: { readonly providerID: string; readonly id: string } | undefined
}

/**
 * The assistant message whose request fills the active context: the latest assistant step with usage after the last
 * completed compaction and before the revert boundary. Mirrors the built-in context usage pick so both surfaces
 * describe the same request.
 */
export function lastAssistantAgeMessage(
  messages: ReadonlyArray<AgeMessageInput>,
  boundary?: string,
): AgeAssistantMessage | undefined {
  const boundaryIndex = boundary ? messages.findIndex((message) => message.id === boundary) : -1
  if (boundary && boundaryIndex === -1) return undefined
  const end = boundaryIndex === -1 ? messages.length : boundaryIndex

  const compactionIndex = messages.findLastIndex(
    (message, index) => message.type === "compaction" && message.status === "completed" && index < end,
  )

  const message = messages.findLast(
    (message, index) =>
      message.type === "assistant" && message.tokens !== undefined && index > compactionIndex && index < end,
  )
  if (!message) return
  return { id: message.id, created: message.time?.created, model: message.model }
}
