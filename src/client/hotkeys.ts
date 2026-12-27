/**
 * Keydown dispatch for the interaction panels.
 *
 *   Enter -> click the panel's confirm button (last / primary action).
 *   Esc   -> click the panel's cancel button.
 *
 * Panels are located by the harness's stable data-attribute anchors, and their
 * buttons by position: the harness Button has no stable semantic attribute, so
 * the single coupling point is the panel markup (selectors + button order).
 *
 * `target` is the runtime verdict for the conversation on screen:
 *   'pending' — answer exactly that request, located by its key;
 *   'idle'    — the runtime is readable and awaits nothing here; stay out;
 *   'unknown' — no runtime authority; use the first visible panel in DOM order.
 *
 * Guards: no chords/repeats, no IME composition, no editable seats, no Enter on
 * a focused button, and no already-claimed event. A panel inside an `inert` or
 * `hidden` subtree or hidden via `visibility: hidden` is not answerable.
 * Buttons marked `data-hotkey="none"` are skipped so other plugins can inject
 * non-action controls without shifting the positional locators.
 */

import { UNKNOWN_TARGET, type TargetResolution } from './target.ts'

/** Opt-out marker for buttons that are not confirm/cancel actions. */
const HOTKEY_IGNORE = '[data-hotkey="none"]'

/** How to locate a panel's confirm / cancel button. */
type ButtonLocator = 'first' | 'last' | 'second-last' | 'header-last' | 'footer-last'

/** One panel kind: DOM anchor + button locators. */
interface PanelKind {
  /** Root selector of the panel. */
  readonly selector: string
  /** Pending-interaction kind rendered by this panel. */
  readonly pendingKind: 'approval' | 'question' | 'plan-review'
  /** Enter target. */
  readonly confirm: ButtonLocator
  /** Esc target. */
  readonly cancel: ButtonLocator
}

const PANEL_KINDS: readonly PanelKind[] = [
  { selector: '[data-approval-key]', pendingKind: 'approval', confirm: 'last', cancel: 'first' },
  { selector: '[data-question-key]', pendingKind: 'question', confirm: 'footer-last', cancel: 'header-last' },
  { selector: '[data-plan-review-key]', pendingKind: 'plan-review', confirm: 'last', cancel: 'second-last' },
]

/** The outcome of one keydown dispatch. */
export type HotkeyAction = 'confirm' | 'cancel' | 'none'

/** One resolved panel: its root element and the kind that matched it. */
interface PanelHit {
  readonly element: HTMLElement
  readonly kind: PanelKind
}

interface VisibilityProbe {
  checkVisibility?(options?: { checkVisibilityCSS?: boolean }): boolean
}

/** Editable seats where Enter/Esc belong to the composer / inputs, not to us. */
function isEditable(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return true
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLSelectElement) return true
  if (target instanceof HTMLElement) {
    if (target.isContentEditable) return true
    if (target.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]') !== null) {
      return true
    }
  }
  return false
}

/** Synthetic repeats and any modifier chord are never ours. */
function isChord(event: KeyboardEvent): boolean {
  return event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey
}

/** IME composition owns Enter (`isComposing`, or the legacy keyCode 229). */
function isComposing(event: KeyboardEvent): boolean {
  return event.isComposing === true || (event as KeyboardEvent & { keyCode?: number }).keyCode === 229
}

/** Whether the event target sits on/inside a button (native activation owns Enter there). */
function isButtonTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('button') !== null
}

/** Whether a panel is actually answerable (visible and not inert). */
function isAnswerable(element: HTMLElement): boolean {
  if (element.closest('[inert]') !== null) return false
  if (element.closest('[hidden]') !== null) return false
  const probe = element as HTMLElement & VisibilityProbe
  if (typeof probe.checkVisibility === 'function') {
    return probe.checkVisibility({ checkVisibilityCSS: true })
  }
  return true
}

/** The panel carrying `key`, or null when it is absent or not answerable. */
function panelByKey(kind: PanelKind, key: string): HTMLElement | null {
  for (const element of document.querySelectorAll<HTMLElement>(kind.selector)) {
    if (element.getAttribute(`data-${kind.pendingKind}-key`) === key && isAnswerable(element)) return element
  }
  return null
}

/** The first answerable panel in kind order, then DOM order. */
function firstAnswerablePanel(): PanelHit | null {
  for (const kind of PANEL_KINDS) {
    for (const element of document.querySelectorAll<HTMLElement>(kind.selector)) {
      if (isAnswerable(element)) return { element, kind }
    }
  }
  return null
}

/** The panel to act on, per the runtime verdict. */
function findPanel(target: TargetResolution): PanelHit | null {
  if (target.state === 'pending') {
    const kind = PANEL_KINDS.find((candidate) => candidate.pendingKind === target.item.kind)
    if (kind === undefined) return null
    const element = panelByKey(kind, target.item.key)
    return element === null ? null : { element, kind }
  }
  if (target.state === 'idle') return null
  return firstAnswerablePanel()
}

/** The panel's buttons, excluding opt-out utility controls. */
function buttonsOf(scope: ParentNode): NodeListOf<HTMLButtonElement> {
  return scope.querySelectorAll<HTMLButtonElement>(`button:not(${HOTKEY_IGNORE})`)
}

/** Resolve one enabled button inside the panel by locator. */
function locateButton(panel: HTMLElement, locator: ButtonLocator): HTMLButtonElement | null {
  let list: NodeListOf<HTMLButtonElement>
  let index: number
  if (locator === 'header-last' || locator === 'footer-last') {
    const scope = panel.querySelector(locator === 'header-last' ? 'header' : 'footer')
    if (scope === null) return null
    list = buttonsOf(scope)
    index = list.length - 1
  } else {
    list = buttonsOf(panel)
    index = locator === 'first' ? 0 : locator === 'second-last' ? list.length - 2 : list.length - 1
  }
  const button = list[index]
  if (button === undefined) return null
  return button instanceof HTMLButtonElement && !button.disabled ? button : null
}

/**
 * Decide one keydown event and perform its click.
 * @param event - the document-level keydown.
 * @param target - the runtime's verdict for the conversation on screen.
 * @returns the action taken, so the caller can `preventDefault()`.
 */
export function dispatch(event: KeyboardEvent, target: TargetResolution = UNKNOWN_TARGET): HotkeyAction {
  if (event.defaultPrevented) return 'none'
  if (isChord(event) || isComposing(event) || isEditable(event.target)) return 'none'
  if (event.key !== 'Enter' && event.key !== 'Escape') return 'none'
  const panel = findPanel(target)
  if (event.key === 'Enter') {
    if (isButtonTarget(event.target)) return 'none'
    const confirm = panel === null ? null : locateButton(panel.element, panel.kind.confirm)
    if (confirm === null) return 'none'
    confirm.click()
    return 'confirm'
  }
  if (event.key === 'Escape') {
    if (panel === null) return 'none'
    const cancel = locateButton(panel.element, panel.kind.cancel)
    if (cancel === null) return 'none'
    cancel.click()
    return 'cancel'
  }
  return 'none'
}
