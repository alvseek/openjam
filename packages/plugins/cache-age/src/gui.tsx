import { createKeyed, Plugin, Slot, type Context, type MountedSession } from "@opencode/plugin/gui"
import { createMemo, createSignal, onCleanup, Show } from "solid-js"
import { cacheAge, formatAge, lastAssistantAgeMessage } from "./age.js"

function CacheAge(props: { context: Context; session: MountedSession; active: boolean; compact: boolean }) {
  const ui = props.context.ui
  const [now, setNow] = createSignal(Date.now())
  const clock = setInterval(() => setNow(Date.now()), 60_000)
  onCleanup(() => clearInterval(clock))

  createKeyed(
    () => {
      const session = props.session
      if (!props.active || !session.server.connected || !session.directory) return
      return { data: session.server.data, directory: session.directory }
    },
    (target) => {
      const ref = { directory: target.directory }
      let cancelled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const attempt = (remaining: number) => {
        void Promise.all([target.data.location.provider.sync(ref), target.data.location.model.sync(ref)]).catch(() => {
          if (cancelled || remaining <= 0) return
          timer = setTimeout(() => attempt(remaining - 1), 1000 * 2 ** (3 - remaining))
        })
      }
      attempt(3)
      onCleanup(() => {
        cancelled = true
        if (timer !== undefined) clearTimeout(timer)
      })
    },
    { equals: (a, b) => a?.data === b?.data && a?.directory === b?.directory },
  )

  const state = createMemo(() => {
    if (props.compact) return
    const session = props.session
    if (!session.id) return
    const ref = session.directory ? { directory: session.directory } : undefined
    const messages = session.server.data.session.message.list(session.id)
    const info = session.server.data.session.get(session.id)
    const message = lastAssistantAgeMessage(messages, info?.revert?.messageID)
    if (!message?.model || message.created === undefined) return
    const modelRef = message.model
    const provider = session.server.data.location.provider
      .list(ref)
      ?.findLast((item) => item.id === modelRef.providerID)
    const model = session.server.data.location.model
      .list(ref)
      ?.findLast(
        (item) => item.providerID === modelRef.providerID && item.id === modelRef.id && item.status !== "deprecated",
      )
    const ttl = model?.settings?.cache?.ttl ?? provider?.settings?.cache?.ttl
    const age = cacheAge({ created: message.created, ttl, now: now() })
    if (!age) return
    return { text: formatAge(age.age) ?? props.context.t("cacheAge.now"), expired: age.expired }
  })

  const description = (expired: boolean) =>
    expired
      ? `${props.context.t("cacheAge.label")} — ${props.context.t("cacheAge.expired")}`
      : props.context.t("cacheAge.label")

  return (
    <Show when={state()}>
      {(value) => (
        <ui.Tooltip value={description(value().expired)} placement="bottom">
          <span
            tabindex="0"
            aria-label={description(value().expired)}
            style={{
              color: value().expired ? "var(--v2-state-fg-warning)" : "var(--v2-text-text-muted)",
              "font-size": "13px",
              "font-weight": "440",
              "letter-spacing": "-0.04px",
              "line-height": "var(--line-height-compact, 16px)",
              "font-variant-numeric": "tabular-nums",
              "white-space": "nowrap",
              "flex-shrink": "0",
            }}
          >
            {value().text}
          </span>
        </ui.Tooltip>
      )}
    </Show>
  )
}

export default Plugin.define({
  i18n: {
    en: {
      "cacheAge.label": "Time since last request",
      "cacheAge.expired": "Exceeds the configured cache lifetime",
      "cacheAge.now": "now",
    },
  },
  setup(ctx) {
    ctx.add(Slot, {
      at: "session.header",
      order: 15,
      render: (input) => (
        <CacheAge context={ctx} session={input.session} active={input.active} compact={input.compact} />
      ),
    })
  },
})
