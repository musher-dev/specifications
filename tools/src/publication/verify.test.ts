/**
 * `check:published`, offline, over releases of one family: what `verifyPublications`
 * holds each to, and the ledger's field rules. `pack-release.test.ts` has packs.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git } from '../lib/git.ts'
import { Failures, LEDGER_FILE } from '../lib/layout.ts'
import { FixtureRepo } from '../testing/fixture.ts'
import type { Pipeline } from '../testing/pipeline.ts'
import { pipelineTemplate, releaseComponent, releaseCore } from '../testing/template.ts'
import { type LedgerEntry, readLedger, serializeLedger } from './ledger.ts'
import { verifyPublications } from './verify.ts'

let repo: FixtureRepo | null = null
let scratch: string | null = null

afterEach(() => {
  repo?.cleanup()
  repo = null
  if (scratch !== null) rmSync(scratch, { recursive: true, force: true })
  scratch = null
})

const coreTemplate = pipelineTemplate(releaseCore)

/** A new pipeline with core 1.0.0 released, as a copy of one template. */
async function withCore(): Promise<{ fx: FixtureRepo; p: Pipeline }> {
  const p = await coreTemplate()
  repo = p.fx
  return { fx: p.fx, p }
}

const componentTemplate = pipelineTemplate(releaseComponent)

/** A new pipeline with component 1.0.0 released after core, as a copy of one template. */
async function withComponent(): Promise<{ fx: FixtureRepo; p: Pipeline }> {
  const p = await componentTemplate()
  repo = p.fx
  return { fx: p.fx, p }
}

function verify(root: string): { failures: string[]; warnings: string[] } {
  const failures = new Failures()
  const warnings: string[] = []
  verifyPublications(root, failures, warnings)
  return { failures: [...failures.messages], warnings }
}

describe('verifyPublications', () => {
  test('an empty repository verifies as clean', () => {
    const fx = new FixtureRepo()
    repo = fx
    expect(verify(fx.root)).toEqual({ failures: [], warnings: [] })
  })

  test('released core and component pass', async () => {
    const { fx } = await withComponent()
    expect(verify(fx.root)).toEqual({ failures: [], warnings: [] })
  })

  test('a tag with no ledger entry fails', async () => {
    const { fx } = await withCore()
    fx.tag('component/v9.9.9')
    expect(verify(fx.root).failures).toEqual([
      expect.stringContaining('component/v9.9.9 is tagged but absent from published.json'),
    ])
  })

  test('a tagged entry whose tree does not match fails', async () => {
    const { fx } = await withComponent()
    const ledger = readLedger(fx.root)
    const entry = ledger.releases['component/v1.0.0']
    fx.writeFile(
      LEDGER_FILE,
      serializeLedger({
        version: 2,
        releases: {
          ...ledger.releases,
          'component/v1.0.0': { ...(entry as LedgerEntry), tree: '0'.repeat(40) },
        },
      }),
    )
    expect(verify(fx.root).failures).toEqual([
      expect.stringContaining('A released version has been altered'),
    ])
  })

  test('a tagged entry absent from the tag’s own ledger fails', async () => {
    const { fx, p } = await withCore()
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })
    const recorded = readFileSync(join(fx.root, LEDGER_FILE), 'utf8')
    // Tag first, record after: the order ADR 0006 §4 exists to rule out.
    fx.writeFile(LEDGER_FILE, git(fx.root, ['show', `core/v1.0.0:${LEDGER_FILE}`]))
    fx.commit('chore(repo): not recorded yet')
    fx.forceTag('component/v1.0.0', 'HEAD')
    fx.writeFile(LEDGER_FILE, recorded)
    fx.commit('chore(repo): record after the tag')
    expect(verify(fx.root).failures).toEqual([
      expect.stringContaining("the tag's own published.json does not record it"),
    ])
  })

  test('an entry whose tag is gone fails: no family has a release pending', async () => {
    const { fx } = await withComponent()
    git(fx.root, ['tag', '-d', 'component/v1.0.0'])
    expect(verify(fx.root).failures).toEqual([
      expect.stringContaining('component/v1.0.0 has no tag'),
    ])
  })

  test('an entry that requires a release nobody recorded fails', async () => {
    const { fx, p } = await withCore()
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })
    const ledger = readLedger(fx.root)
    const entry = ledger.releases['component/v1.0.0'] as LedgerEntry
    const releases = {
      ...ledger.releases,
      'component/v1.0.0': { ...entry, requires: { core: '1.9.0' } },
    }
    fx.writeFile(LEDGER_FILE, serializeLedger({ ...ledger, releases }))
    fx.commit('chore(repo): forge what it requires')
    fx.forceTag('component/v1.0.0', 'HEAD')
    expect(verify(fx.root).failures).toEqual([
      expect.stringContaining('core/v1.9.0, which it requires, has no ledger entry'),
    ])
  })

  test('a core entry with a hash, or a kind entry without one, fails', async () => {
    const { fx } = await withComponent()
    const text = readFileSync(join(fx.root, LEDGER_FILE), 'utf8')
    const doc = JSON.parse(text)
    doc.releases['core/v1.0.0'].bundleSha256 = 'f'.repeat(64)
    doc.releases['component/v1.0.0'].bundleSha256 = null
    fx.writeFile(LEDGER_FILE, JSON.stringify(doc))
    expect(verify(fx.root).failures).toEqual([
      expect.stringContaining('a family\'s "bundleSha256" must be a sha256 hex digest'),
      expect.stringContaining('core publishes no schema, so "bundleSha256" must be null'),
    ])
  })

  test('fails when the required core tag is not an ancestor of the release', async () => {
    const { fx } = await withComponent()
    fx.commit('chore: a later commit')
    // Moved, not rewritten: the core tree and ledger entry still match.
    fx.forceTag('core/v1.0.0', 'HEAD')
    expect(verify(fx.root).failures).toEqual([
      expect.stringContaining('core/v1.0.0 is not an ancestor of it'),
    ])
  })

  test('a shallow clone with recorded releases and no tags fails', async () => {
    const { fx } = await withComponent()
    scratch = mkdtempSync(join(tmpdir(), 'musher-shallow-'))
    const clone = join(scratch, 'clone')
    git(scratch, ['clone', '-q', '--depth', '1', '--no-tags', `file://${fx.root}`, clone])
    expect(verify(clone).failures).toEqual([expect.stringContaining('shallow clone with no tags')])
    // A real `git clone` against a fixture repository: slow on a loaded runner.
  }, 30_000)
})
