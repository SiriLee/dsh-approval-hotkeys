/**
 * Browser half: one document-level `keydown` listener (rules in
 * `./hotkeys.ts`). It injects no service; the runtime surfaces it reads for
 * target resolution (`uiSession`, `sessions`) are fetched lazily through
 * `ctx.get`, so a renamed or missing service degrades to the DOM fallback
 * instead of keeping the plugin unmounted. The listener lives in one
 * `ctx.effect` and is removed on unload / HMR.
 */
import { dispatch } from './hotkeys.ts'
import { resolveTarget, UNKNOWN_TARGET, type SessionsLike, type TargetResolution, type UiSessionLike } from './target.ts'

/** Minimal cordis context face this plugin uses. */
interface ClientContext {
  effect(execute: () => () => void, label?: string): unknown
  get(name: string): unknown
}

/** Stable plugin name. */
export const name = 'dsh-approval-hotkeys/client'

/**
 * Mount the listener.
 * @param ctx - client context whose `effect` owns the listener disposal.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (dispatch(event, targetOf(ctx)) !== 'none') event.preventDefault()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, 'dsh-approval-hotkeys client lifecycle')
}

/** What the runtime says about the conversation on screen, or `'unknown'` when unreadable. */
function targetOf(ctx: ClientContext): TargetResolution {
  try {
    const uiSession = ctx.get('uiSession') as UiSessionLike | undefined
    const sessions = ctx.get('sessions') as SessionsLike | undefined
    return resolveTarget(uiSession, sessions)
  } catch {
    return UNKNOWN_TARGET
  }
}
