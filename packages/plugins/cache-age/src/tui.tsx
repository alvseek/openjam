/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui"
import type { Context } from "@opencode/plugin/tui/context"
import { createMemo, createSignal, onCleanup, Show } from "solid-js"
import { cacheAge, formatAge, lastAssistantAgeMessage } from "./age.js"

function CacheAge(props: { context: Context; sessionID?: string; mode: "normal" | "shell"; showDetails: boolean }) {
  const [now, setNow] = createSignal(Date.now())
  const clock = setInterval(() => setNow(Date.now()), 60_000)
  onCleanup(() => clearInterval(clock))

  const state = createMemo(() => {
    if (!props.sessionID || props.mode === "shell" || !props.showDetails) return
    const session = props.context.data.session.get(props.sessionID)
    if (!session) return
    const message = lastAssistantAgeMessage(
      props.context.data.session.message.list(props.sessionID),
      session.revert?.messageID,
    )
    if (!message?.model || message.created === undefined) return
    const modelRef = message.model
    const created = message.created
    const model = props.context.data.location.model
      .list(session.location)
      ?.find((item) => item.providerID === modelRef.providerID && item.id === modelRef.id)
    const provider = props.context.data.location.provider
      .list(session.location)
      ?.find((item) => item.id === modelRef.providerID)
    const ttl = model?.settings?.cache?.ttl ?? provider?.settings?.cache?.ttl
    const age = cacheAge({ created, ttl, now: now() })
    if (!age) return
    return { text: formatAge(age.age) ?? "now", expired: age.expired }
  })

  return (
    <Show when={state()}>
      {(value) => (
        <text
          fg={value().expired ? props.context.theme.text.feedback.warning.base : props.context.theme.text.muted}
          wrapMode="none"
          flexShrink={0}
        >
          {value().text}
        </text>
      )}
    </Show>
  )
}

export default Plugin.define({
  id: "opencode.cache-age",
  setup(context) {
    context.ui.slot({
      append: "prompt.footer",
      render: (props) => (
        <CacheAge context={context} sessionID={props.sessionID} mode={props.mode} showDetails={props.showDetails} />
      ),
    })
  },
})
