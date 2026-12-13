#!/usr/bin/env node
/**
 * check-dsh-version.mjs — has a published DSH release moved off the declared line?
 *
 * DSH publishes every @deepseek-ai/dsh-* package at one version but spreads the
 * releases across dist-tags: 0.3.0-rc.1 ships under `next` while `latest` still
 * says 0.2.2-rc.5, and 0.3.0-alpha.1 sits under `alpha`. Reading every tag is
 * the only way not to miss a line, and missing one is exactly how the 0.1.7 and
 * 0.3 adaptations went unnoticed.
 *
 * Top-level `engines.dsh` (beside `engines.node`) decides plugin admission
 * ALONE — the harness ignores peer ranges when it is present — so that range is
 * the probe. The nested `dsh.engines.dsh` spelling is ignored by the runtime and
 * must not be used. The range is evaluated with the harness's own predicate,
 * `semver.satisfies(version, range, { includePrerelease: true })`, so a
 * prerelease floor such as `>=0.3.0-rc.1` rejects `0.3.0-alpha.1` exactly as the
 * runtime does.
 *
 * Old lines are expected to sit outside the window: a release targets one DSH
 * line, and the release frozen on an older line keeps serving it. Only a tag on
 * a *newer* line is actionable.
 *
 * Exit:
 *   0 — every published dist-tag is admitted by the window, or is an older line.
 *   1 — a tag is on a newer line than the ceiling: verify it, then move the
 *       window and the pins.
 *   2 — registry unreachable, or the declared window is unusable.
 */

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import semver from 'semver'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MANIFEST = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'))
const PROBE_URL = 'https://registry.npmjs.org/@deepseek-ai/dsh'
const OPTIONS = { includePrerelease: true }

// Top-level `engines.dsh` is what the harness reads; the peer list stays as
// metadata and as the fallback probe for a package that declares no window.
const declared = MANIFEST.engines?.dsh
const fallbackPeers = Object.keys(MANIFEST.peerDependencies ?? {}).filter((name) => name.startsWith('@deepseek-ai/dsh'))
const range = typeof declared === 'string' && declared !== '' ? declared : MANIFEST.peerDependencies?.[fallbackPeers[0]]
const declaredBy = typeof declared === 'string' && declared !== ''
  ? 'engines.dsh'
  : fallbackPeers.length > 0 ? `peer ${fallbackPeers[0]}` : undefined
if (declaredBy === undefined) {
  console.log('check-dsh-version: neither engines.dsh nor a @deepseek-ai/dsh-* peer is declared — nothing to track')
  process.exit(0)
}
if (typeof range !== 'string' || semver.validRange(range, OPTIONS) === null) {
  console.error(`check-dsh-version: ${declaredBy} "${String(range)}" is not a usable semver range`)
  process.exit(2)
}

let tags
try {
  const response = await fetch(PROBE_URL)
  if (!response.ok) throw new Error(`registry responded ${response.status}`)
  // The registry spells the field `dist-tags`.
  tags = (await response.json())['dist-tags']
} catch (error) {
  console.error(`check-dsh-version: cannot reach npm registry (${error.message})`)
  process.exit(2)
}
if (typeof tags !== 'object' || tags === null || Object.keys(tags).length === 0) {
  console.error(`check-dsh-version: no dist-tags in the registry document for ${PROBE_URL}`)
  process.exit(2)
}

const published = []
for (const [tag, version] of Object.entries(tags)) {
  if (typeof version !== 'string' || semver.valid(version) === null) {
    console.error(`check-dsh-version: unparseable version "${String(version)}" on tag "${tag}"`)
    process.exit(2)
  }
  const admitted = semver.satisfies(version, range, OPTIONS)
  published.push({ tag, version, admitted, newer: !admitted && semver.gtr(version, range, OPTIONS) })
}

console.log(`declared:     ${declaredBy} = "${range}"`)
for (const { tag, version, admitted, newer } of published.sort((left, right) => semver.compare(left.version, right.version))) {
  const verdict = admitted
    ? 'admitted'
    : newer
      ? 'NEWER LINE — outside the declared window'
      : 'below the floor — an older line or prerelease; its frozen release serves it'
  console.log(`dist-tag:     ${tag.padEnd(8)} ${version}  ${verdict}`)
}

const newer = published.filter((entry) => entry.newer)
if (newer.length === 0) {
  console.log('OK: no published dist-tag is on a newer DSH line than the declared window.')
  process.exit(0)
}

const newest = newer.sort((left, right) => semver.compare(left.version, right.version)).at(-1)
console.log(`ACTION NEEDED: DSH ${newest.version} (tag "${newest.tag}") is on a newer line than the declared window.`)
console.log('  1. Verify the plugin against that line: a local monorepo checkout of the tag')
console.log('     (docs/subsystems/ + packages/client/*/src) plus the published tarballs, which show')
console.log('     what the client panels and .d.ts actually shipped.')
console.log('  2. Move the window and the pins together — engines.dsh (top-level) is the only range DSH reads:')
console.log('       engines.dsh: ">=<verified release> <next tuple>.0-0"')
console.log('     then point every @deepseek-ai/dsh-* devDependency at the verified release.')
console.log('  3. npm install → npm run check → release.')
process.exit(1)
