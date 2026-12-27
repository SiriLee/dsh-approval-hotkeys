/**
 * Browser half: one document-level `keydown` listener (rules in
 * `./hotkeys.ts`). It injects no service and reads no harness API, so it stays
 * mounted across hosts that add, rename, or drop client services. The listener
 * lives in one `ctx.effect` and is removed on unload / HMR.
 */
import { dispatch } from './hotkeys.ts'

/** Minimal cordis context face this plugin uses. */
interface ClientContext {
  effect(execute: () => () => void, label?: string): unknown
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
      if (dispatch(event) !== 'none') event.preventDefault()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, 'dsh-approval-hotkeys client lifecycle')
}
