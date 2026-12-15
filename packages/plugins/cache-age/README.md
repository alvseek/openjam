# Cache Age Plugin

Shows how long ago the last response's request was read — the prompt cache's age — in the TUI prompt footer and the desktop session header. Once the cache lifetime declared by the model or its provider has passed, the age turns amber.

## Install

Install the plugin from this repository:

```bash
opencode plugin add 'github:alvseek/openjam#dev::path:packages/plugins/cache-age'
```

Or add the local directory to `opencode.json`:

```jsonc
{
  "plugins": ["./packages/plugins/cache-age"]
}
```

The desktop app reads plugins from the server it runs, so the same entry covers the session header and the TUI prompt footer.

## Behavior

- The age counts from the last assistant message's `time.created` and refreshes once a minute: `now` under a minute, then `3m`, `2h 10m`, `1d 4h`.
- `settings.cache.ttl` comes from the message's model, then its provider. Without a readable lifetime the age stays muted.
- After the lifetime has passed (`age > ttl`) the age uses the warning color.
- The TUI contribution hides in shell mode and when the footer hides its details; the desktop contribution hides when the header is compact.
- No assistant message in the active context means nothing is shown.

## Development

```bash
bun test
bun typecheck
bun typecheck:tsc
bun run build:gui
```

`bun run build:gui` writes `dist/gui-experimental.cjs`, the prebuilt desktop bundle that this package commits for git installs.
