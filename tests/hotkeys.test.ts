// @vitest-environment jsdom
/**
 * Dispatch tests against fixtures mirroring the panel DOM:
 *   ApprovalPanel    root[data-approval-key] > [Reject, Allow once]
 *   QuestionComposer root[data-question-key] > header[minimize, cancel] + footer[pager, skip, submit]
 *   PlanReviewPanel  root[data-plan-review-key] > strip[slot buttons] + div footer[discuss, approve]
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dispatch } from '../src/client/hotkeys.ts'
import type { TargetResolution } from '../src/client/target.ts'

/** A keydown whose target is pinned (jsdom cannot set it in the init dict). */
function keyEvent(key: string, target: EventTarget | null, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  Object.defineProperty(event, 'target', { value: target })
  return event
}

function button(label: string): HTMLButtonElement {
  const element = document.createElement('button')
  element.textContent = label
  return element
}

function makeApprovalPanel(host: HTMLElement = document.body, key = 'approval:1') {
  const root = document.createElement('div')
  root.setAttribute('data-approval-key', key)
  const reject = button('Reject')
  const allowOnce = button('Allow once')
  root.append(reject, allowOnce)
  host.append(root)
  return { root, reject, allowOnce }
}

function makeQuestionPanel() {
  const root = document.createElement('div')
  root.setAttribute('data-question-key', 'question:1')
  const header = document.createElement('header')
  const minimize = button('Minimize')
  const cancel = button('Cancel')
  header.append(minimize, cancel)
  const footer = document.createElement('footer')
  const pager = document.createElement('div')
  pager.append(button('Previous'), button('Next'))
  const actions = document.createElement('div')
  const skip = button('Skip')
  const submit = button('Submit')
  actions.append(skip, submit)
  footer.append(pager, actions)
  root.append(header, footer)
  document.body.append(root)
  return { root, cancel, skip, submit }
}

function makePlanPanel(slotButtons = 0) {
  const root = document.createElement('div')
  root.setAttribute('data-plan-review-key', 'plan-review:1')
  const strip = document.createElement('div')
  const slot = Array.from({ length: slotButtons }, (_, index) => button(`Preview ${String(index)}`))
  strip.append(...slot)
  const footer = document.createElement('div')
  footer.className = 'planFooter'
  const discuss = button('Discuss')
  const approve = button('Approve')
  footer.append(discuss, approve)
  root.append(strip, footer)
  document.body.append(root)
  return { root, slot, discuss, approve }
}

const press = (key: string, target: EventTarget | null = document.body, init: KeyboardEventInit = {}) =>
  dispatch(keyEvent(key, target, init))

const pressWith = (key: string, target: TargetResolution) =>
  dispatch(keyEvent(key, document.body), target)

const pending = (kind: string, key: string): TargetResolution => ({ state: 'pending', item: { kind, key } })
const IDLE: TargetResolution = { state: 'idle' }

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('panel hotkeys', () => {
  it('approval: Enter allows once, Esc rejects', () => {
    const { allowOnce, reject } = makeApprovalPanel()
    const allowSpy = vi.spyOn(allowOnce, 'click')
    const rejectSpy = vi.spyOn(reject, 'click')
    expect(press('Enter')).toBe('confirm')
    expect(allowSpy).toHaveBeenCalledOnce()
    expect(press('Escape')).toBe('cancel')
    expect(rejectSpy).toHaveBeenCalledOnce()
  })

  it('question: Enter submits, Esc cancels', () => {
    const { submit, cancel } = makeQuestionPanel()
    const submitSpy = vi.spyOn(submit, 'click')
    const cancelSpy = vi.spyOn(cancel, 'click')
    expect(press('Enter')).toBe('confirm')
    expect(submitSpy).toHaveBeenCalledOnce()
    expect(press('Escape')).toBe('cancel')
    expect(cancelSpy).toHaveBeenCalledOnce()
  })

  it('plan review: Enter approves, Esc discusses (slot buttons do not shift the suffix)', () => {
    const { approve, discuss } = makePlanPanel(2)
    const approveSpy = vi.spyOn(approve, 'click')
    const discussSpy = vi.spyOn(discuss, 'click')
    expect(press('Enter')).toBe('confirm')
    expect(approveSpy).toHaveBeenCalledOnce()
    expect(press('Escape')).toBe('cancel')
    expect(discussSpy).toHaveBeenCalledOnce()
  })
})

describe('runtime verdict', () => {
  it('answers exactly the pending request', () => {
    const { allowOnce } = makeApprovalPanel(document.body, 'approval:1')
    const spy = vi.spyOn(allowOnce, 'click')
    expect(pressWith('Enter', pending('approval', 'approval:1'))).toBe('confirm')
    expect(spy).toHaveBeenCalledOnce()
  })

  it('locates the pending request by key, not by DOM order', () => {
    const stale = makeApprovalPanel(document.body, 'approval:1')
    const live = makeApprovalPanel(document.body, 'approval:2')
    const staleSpy = vi.spyOn(stale.allowOnce, 'click')
    const liveSpy = vi.spyOn(live.allowOnce, 'click')
    expect(pressWith('Enter', pending('approval', 'approval:2'))).toBe('confirm')
    expect(liveSpy).toHaveBeenCalledOnce()
    expect(staleSpy).not.toHaveBeenCalled()
  })

  it('stays out while the runtime reports nothing awaiting an answer', () => {
    const { allowOnce, reject } = makeApprovalPanel()
    const allowSpy = vi.spyOn(allowOnce, 'click')
    const rejectSpy = vi.spyOn(reject, 'click')
    expect(pressWith('Enter', IDLE)).toBe('none')
    expect(pressWith('Escape', IDLE)).toBe('none')
    expect(allowSpy).not.toHaveBeenCalled()
    expect(rejectSpy).not.toHaveBeenCalled()
  })

  it('does nothing when the pending request has no panel or an unknown domain', () => {
    const { allowOnce } = makeApprovalPanel(document.body, 'approval:1')
    const spy = vi.spyOn(allowOnce, 'click')
    expect(pressWith('Enter', pending('approval', 'approval:9'))).toBe('none')
    expect(pressWith('Enter', pending('unknown-domain', 'approval:1'))).toBe('none')
    expect(spy).not.toHaveBeenCalled()
  })

  it('routes pending question and plan-review requests to their panels', () => {
    const question = makeQuestionPanel()
    const plan = makePlanPanel(1)
    const cancelSpy = vi.spyOn(question.cancel, 'click')
    const approveSpy = vi.spyOn(plan.approve, 'click')
    expect(pressWith('Escape', pending('question', 'question:1'))).toBe('cancel')
    expect(cancelSpy).toHaveBeenCalledOnce()
    expect(pressWith('Enter', pending('plan-review', 'plan-review:1'))).toBe('confirm')
    expect(approveSpy).toHaveBeenCalledOnce()
  })

  it('prefers the approval panel over later kinds when the runtime is unreadable', () => {
    const approval = makeApprovalPanel()
    const question = makeQuestionPanel()
    const allowSpy = vi.spyOn(approval.allowOnce, 'click')
    const submitSpy = vi.spyOn(question.submit, 'click')
    expect(press('Enter')).toBe('confirm')
    expect(allowSpy).toHaveBeenCalledOnce()
    expect(submitSpy).not.toHaveBeenCalled()
  })
})

describe('answerable panels only', () => {
  const hiddenHost = (attribute: string) => {
    const wrapper = document.createElement('div')
    wrapper.setAttribute(attribute, '')
    document.body.append(wrapper)
    return wrapper
  }

  it('skips a panel in a hidden subtree and falls through to the next panel', () => {
    makeApprovalPanel(hiddenHost('hidden'))
    const live = makeApprovalPanel()
    const liveSpy = vi.spyOn(live.allowOnce, 'click')
    expect(press('Enter')).toBe('confirm')
    expect(liveSpy).toHaveBeenCalledOnce()
  })

  it('skips a panel in an inert subtree', () => {
    makeApprovalPanel(hiddenHost('inert'))
    expect(press('Enter')).toBe('none')
  })

  it('skips a panel reported hidden through checkVisibility', () => {
    const { root, allowOnce } = makeApprovalPanel()
    Object.defineProperty(root, 'checkVisibility', { value: () => false, configurable: true })
    const spy = vi.spyOn(allowOnce, 'click')
    expect(press('Enter')).toBe('none')
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('guards', () => {
  it('ignores chorded keys and repeats', () => {
    const { allowOnce } = makeApprovalPanel()
    const spy = vi.spyOn(allowOnce, 'click')
    expect(press('Enter', document.body, { ctrlKey: true })).toBe('none')
    expect(press('Enter', document.body, { shiftKey: true })).toBe('none')
    expect(press('Escape', document.body, { shiftKey: true })).toBe('none')
    expect(press('Enter', document.body, { repeat: true })).toBe('none')
    expect(spy).not.toHaveBeenCalled()
  })

  it('ignores an already-claimed key', () => {
    const { allowOnce } = makeApprovalPanel()
    const spy = vi.spyOn(allowOnce, 'click')
    const event = keyEvent('Enter', document.body)
    event.preventDefault()
    expect(dispatch(event)).toBe('none')
    expect(spy).not.toHaveBeenCalled()
  })

  it('ignores IME composition (flag and legacy keyCode 229)', () => {
    const { allowOnce } = makeApprovalPanel()
    const spy = vi.spyOn(allowOnce, 'click')
    expect(press('Enter', document.body, { isComposing: true })).toBe('none')
    const event = keyEvent('Enter', document.body)
    Object.defineProperty(event, 'keyCode', { value: 229 })
    expect(dispatch(event)).toBe('none')
    expect(spy).not.toHaveBeenCalled()
  })

  it('ignores keystrokes inside editable seats', () => {
    const { allowOnce } = makeApprovalPanel()
    const spy = vi.spyOn(allowOnce, 'click')
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    const textarea = document.createElement('textarea')
    const input = document.createElement('input')
    document.body.append(editable, textarea, input)
    for (const seat of [editable, textarea, input]) {
      expect(press('Enter', seat)).toBe('none')
    }
    expect(spy).not.toHaveBeenCalled()
  })

  it('ignores Enter with focus on a button', () => {
    const { submit, skip } = makeQuestionPanel()
    const spy = vi.spyOn(skip, 'click')
    expect(press('Enter', submit)).toBe('none')
    expect(spy).not.toHaveBeenCalled()
  })

  it('does nothing when the target button is disabled, absent, or the key is unrelated', () => {
    const { allowOnce } = makeApprovalPanel()
    const spy = vi.spyOn(allowOnce, 'click')
    expect(press('a')).toBe('none')
    allowOnce.disabled = true
    expect(press('Enter')).toBe('none')
    expect(spy).not.toHaveBeenCalled()
    document.body.innerHTML = ''
    expect(press('Enter')).toBe('none')
    expect(press('Escape')).toBe('none')
  })

  it('skips opt-out tool buttons (data-hotkey="none")', () => {
    const root = document.createElement('div')
    root.setAttribute('data-approval-key', 'approval:1')
    const tool = button('Collapse diff')
    tool.setAttribute('data-hotkey', 'none')
    const reject = button('Reject')
    const allowOnce = button('Allow once')
    root.append(tool, reject, allowOnce)
    document.body.append(root)
    const toolSpy = vi.spyOn(tool, 'click')
    const allowSpy = vi.spyOn(allowOnce, 'click')
    expect(press('Enter')).toBe('confirm')
    expect(press('Escape')).toBe('cancel')
    expect(toolSpy).not.toHaveBeenCalled()
    expect(allowSpy).toHaveBeenCalledOnce()
  })

  it('question minimized (footer unmounted): Enter does nothing, Esc still cancels', () => {
    const { root, submit, cancel } = makeQuestionPanel()
    root.querySelector('footer')?.remove()
    const submitSpy = vi.spyOn(submit, 'click')
    const cancelSpy = vi.spyOn(cancel, 'click')
    expect(press('Enter')).toBe('none')
    expect(submitSpy).not.toHaveBeenCalled()
    expect(press('Escape')).toBe('cancel')
    expect(cancelSpy).toHaveBeenCalledOnce()
  })
})
