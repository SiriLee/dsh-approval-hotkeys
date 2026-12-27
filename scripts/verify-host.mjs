#!/usr/bin/env node
/**
 * Built-artifact verification: reads the tarball's `lib/` output, loads the
 * client bundle through the web ModuleLoader handoff in jsdom, mounts it on a
 * minimal ctx, and exercises Enter/Esc, visibility skipping, and disposal.
 */
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))

let failures = 0
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` — ${detail}`}`)
  if (!ok) failures += 1
}

// 1. manifest policy and client declaration
check('dsh.client.platform is web', pkg.dsh?.client?.platform === 'web', String(pkg.dsh?.client?.platform))
check('exports a ./client bundle', typeof pkg.exports?.['./client'] === 'string', 'missing')
check(
  'declares no DSH compatibility range',
  pkg.engines?.dsh === undefined
    && Object.keys(pkg.peerDependencies ?? {}).every((name) => name !== '@deepseek-ai/dsh' && !name.startsWith('@deepseek-ai/dsh-')),
  `engines.dsh=${String(pkg.engines?.dsh)}`,
)
for (const name of ['en.json', 'zh.json']) {
  try {
    const meta = JSON.parse(await readFile(join(ROOT, 'locale', name), 'utf8')).meta
    const text = (value) => typeof value === 'string' && value.trim() !== ''
    check(`locale ${name} has title/description`, text(meta?.title) && text(meta?.description))
  } catch (error) {
    check(`locale ${name} has title/description`, false, error.message)
  }
}
check(
  'locale dictionaries are exported and packed',
  typeof pkg.exports?.['./locale/*.json'] === 'string' && (pkg.files ?? []).includes('locale/*.json'),
  'en.json, zh.json',
)

// 2. host half
const hostModule = await import(pathToFileURL(join(ROOT, 'lib', 'index.js')).href)
check('host exports apply', typeof hostModule.apply === 'function', typeof hostModule.apply)

// 3. client half: self-contained loader registration
const client = await readFile(join(ROOT, 'lib', 'client.js'), 'utf8')
check('client has loader handoff', client.includes('window.__ModuleLoader__.load'), 'missing handoff')
check('client carries package id', client.includes(`id: ${JSON.stringify(pkg.name)}`), 'id mismatch')
check('client references no harness package', !client.includes('@deepseek-ai/'), 'harness import inlined')
check('client calls no require()', !/\brequire\s*\(/.test(client), 'require() call in bundle')

// 4. run the client half
const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' })
const { window } = dom
const registrations = []
window.__ModuleLoader__ = {
  mode: 'queue',
  pendingQueue: registrations,
  load: (registration) => registrations.push(registration),
  create() {},
}
window.eval(client)
const registration = registrations.find((candidate) => candidate.id === pkg.name)
check('client registers under the package id', registration !== undefined)

if (registration !== undefined) {
  const face = registration.factory(() => {
    throw new Error('the client half must not require an external module')
  })
  check('client exports apply', typeof face.apply === 'function', Object.keys(face).join(', '))

  const { document } = window
  const root = document.createElement('div')
  root.setAttribute('data-approval-key', 'approval:1')
  const reject = document.createElement('button')
  reject.textContent = 'Reject'
  const allowOnce = document.createElement('button')
  allowOnce.textContent = 'Allow once'
  root.append(reject, allowOnce)
  document.body.append(root)
  const clicks = []
  reject.addEventListener('click', () => clicks.push('reject'))
  allowOnce.addEventListener('click', () => clicks.push('allow-once'))

  const key = (name) => {
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
  }
  const mount = (pending) => {
    const disposers = []
    const ctx = {
      effect: (execute) => {
        disposers.push(execute())
      },
      get: (name) => {
        if (name === 'sessions') {
          return { list: { getSnapshot: () => ({ byId: { viewed: { retainedBy: { mainView: 1 } } } }) } }
        }
        if (name === 'uiSession' && pending !== undefined) {
          return {
            pendingInteractions: {
              getSnapshot: () => new Map(pending === null ? [] : [['viewed', pending]]),
            },
          }
        }
        return undefined
      },
    }
    face.apply(ctx)
    return () => {
      for (const dispose of disposers) dispose()
    }
  }

  const awaiting = { kind: 'approval', key: 'approval:1' }
  let unmount = mount(awaiting)
  key('Enter')
  check('Enter answers the approval', clicks.join() === 'allow-once', clicks.join() || 'no click')
  clicks.length = 0
  key('Escape')
  check('Esc rejects the approval', clicks.join() === 'reject', clicks.join() || 'no click')
  clicks.length = 0
  unmount()

  root.hidden = true
  unmount = mount(awaiting)
  key('Enter')
  check('hidden panel is not answered', clicks.length === 0, clicks.join())
  unmount()
  root.hidden = false

  unmount = mount(null)
  key('Enter')
  check('idle runtime stays out', clicks.length === 0, clicks.join())
  unmount()

  unmount = mount(undefined)
  key('Enter')
  check('DOM fallback answers without a runtime surface', clicks.join() === 'allow-once', clicks.join() || 'no click')
  unmount()
  clicks.length = 0

  unmount = mount(awaiting)
  unmount()
  key('Enter')
  check('dispose unbinds the keydown listener', clicks.length === 0, clicks.join())
}

console.log(failures === 0 ? '\nverify:host: all checks passed' : `\nverify:host: ${failures} check(s) FAILED`)
process.exit(failures === 0 ? 0 : 1)
