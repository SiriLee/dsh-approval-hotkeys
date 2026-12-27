# dsh-approval-hotkeys

[![npm version](https://img.shields.io/npm/v/dsh-approval-hotkeys.svg)](https://www.npmjs.com/package/dsh-approval-hotkeys)
[![npm license](https://img.shields.io/npm/l/dsh-approval-hotkeys.svg)](https://github.com/SiriLee/dsh-approval-hotkeys/blob/main/LICENSE)

Approval-panel hotkeys for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness),
for **every** approval source — not just edits.

> English | [中文](README.zh.md)

One generic rule: **Enter presses the confirm button (primary, right-most); Esc presses the cancel button** — on every button-bearing interaction panel.

| Panel | Enter → confirm | Esc → cancel |
| --- | --- | --- |
| Approval (`[data-approval-key]`) | Allow once | Reject |
| Question / choice (`[data-question-key]`) | Submit / Next | Discard the group |
| Plan review (`[data-plan-review-key]`) | Approve | Decline (or discuss) |

<p align="center">
  <img src="assets/screenshots/approval-panel.png" width="680" alt="Approval panel — Enter: Allow once, Esc: Reject"/>
</p>

## Install

```sh
dsh plugin --profile web add dsh-approval-hotkeys
```

Restart `dsh web` (or just refresh the page; this plugin is pure browser-side). No configuration.

For contributors: install from a local checkout or a pinned commit — `dsh plugin --profile web add /path/to/dsh-approval-hotkeys` or `dsh plugin --profile web add github:SiriLee/dsh-approval-hotkeys#<sha>`. A git install may need an `allowBuilds` entry in the profile's `pnpm-workspace.yaml` so the plugin's `prepare` build can run.

## Compatibility

This plugin declares **no DSH version range** — no `engines.dsh`, no `@deepseek-ai/dsh-*` peer dependency. DSH therefore admits it on any host version by default. Only `0.4.0-rc.1` has been tested; older and newer hosts are unsupported in practice.

The plugin imports no harness code or TypeScript type and declares no required service. It lazily reads the optional `uiSession` / `sessions` client services through `ctx.get` only to pin the request awaiting an answer; if either is absent or renamed it falls back to the panel DOM anchors (`data-approval-key`, `data-question-key`, `data-plan-review-key`) and the button order inside each panel. A harness layout change can still break or misdirect it silently.

Why it still exists: the harness ships approval hotkeys of its own, but they fire only when focus is already inside the panel (`currentTarget.contains(document.activeElement)`). This plugin covers the missing case (panel on screen, focus elsewhere). The two cannot double-fire: the harness handler calls `preventDefault()` + `stopPropagation()` inside the React root, while this listener sits on `document` and ignores an already-prevented key.

## How it works

- Pure browser plugin: the host half is a no-op stub. All behavior is one `document` `keydown` listener owned by `ctx.effect` and removed on unload/HMR. No service injection.
- **Enter → confirm** clicks the panel's last/primary button ("Allow once", "Submit/Next", "Approve"). **Esc → cancel** clicks Reject (first), Discard (header last), or Decline (panel second-last, falling back to Discuss when there is no decline action).
- When the runtime reports a pending interaction for the main-view session (`uiSession.pendingInteractions` + `sessions.list` → `retainedBy.mainView`), only that request's panel is answered; a readable runtime reporting nothing awaiting an answer makes the hotkeys stay out. When the runtime surface is unreadable, the plugin picks the first visible panel in kind order (approval, question, plan review). Panels inside an `inert` or `hidden` subtree, or hidden via `visibility: hidden`, are skipped.
- Guards: no `Ctrl/Meta/Alt/Shift` chords or repeats, no IME composition (`isComposing` or legacy `keyCode` 229), no keystrokes in input/textarea/select/contentEditable, no Enter with focus on a button, and no already-claimed event. Escape with no panel is left alone.
- Buttons marked `data-hotkey="none"` are skipped when resolving confirm/cancel, so another plugin can inject non-action controls without shifting the positional locators. This is a cooperative opt-out contract; reordering the real actions or changing the harness layout remains a breaking change.

## Development

```sh
npm install
npm run typecheck   # tsc --noEmit
npm test            # vitest (DOM dispatch tests)
npm run build       # esbuild: lib/index.js + lib/client.js
node scripts/verify-host.mjs   # exercises the built artifacts in jsdom
npm run check       # all of the above + npm pack --dry-run
```

## Release

The first publish is manual (`npm publish --access public`), then GitHub Actions **Trusted Publishing** takes over: push a `v<semver>` tag and CI publishes with provenance. See [docs/release.md](docs/release.md).

## Security

Pure browser-side plugin: the host half is an empty stub, and all behavior is a document-level keydown listener that clicks existing panel buttons. No network requests, no file access, no credentials.

## License

[MIT](LICENSE)
