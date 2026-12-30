/**
 * The families that changed release as one set (docs/adr/0082): recorded in one
 * ledger commit, tagged at one commit, and each staged before any is published.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CORE_FAMILY, Failures, familyPaths } from '../lib/layout.ts'
import type { FixtureRepo } from '../testing/fixture.ts'
import { pipelineTemplate, releaseComponent } from '../testing/template.ts'
import { readLedger, serializeLedger } from './ledger.ts'
import { record } from './record.ts'
import { stageRelease } from './stage.ts'
import { verifyPublications } from './verify.ts'

const CORE = familyPaths(CORE_FAMILY, 'v1')
const COMPONENT = familyPaths('component', 'v1')
const BLUEPRINT = familyPaths('blueprint', 'v1')
const SET = ['core/v1.1.0', 'component/v1.1.0', 'blueprint/v1.0.0']

const scratch: string[] = []
let repo: FixtureRepo | undefined

afterEach(() => {
  repo?.cleanup()
  repo = undefined
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Core and component 1.0.0 are out. The rest of a set is on HEAD, not recorded. */
const released = pipelineTemplate(releaseComponent)

async function set(): Promise<FixtureRepo> {
  const { fx } = await released()
  repo = fx
  fx.writeSpec('core', 'v1', '## <a id="scope"></a>1. Core scope, amended\n')
  fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', { description: 'moved' }))
  fx.writeFamilySkeleton('blueprint', 'v1')
  fx.writeSpec(
    'blueprint',
    'v1',
    `${fx.kindSpec('blueprint').trim()}\n| [component](../../component/v1/spec.md) | v1 |\n`,
  )
  fx.writeSources('blueprint', 'v1', fx.bundleDoc('blueprint', 'v1'))
  fx.commit('feat(core): a rule every family applies')
  fx.setManifestVersion(CORE.manifestKey, '1.1.0')
  fx.setManifestVersion(COMPONENT.manifestKey, '1.1.0')
  fx.setManifestVersion(BLUEPRINT.manifestKey, '1.0.0')
  fx.commit('chore(release): release specifications from main')
  return fx
}

function tagSet(fx: FixtureRepo): void {
  fx.commit('chore(repo): record pending release in published.json')
  for (const tag of SET) fx.tag(tag)
}

function stage(fx: FixtureRepo, tag: string): string {
  const out = mkdtempSync(join(tmpdir(), 'musher-set-'))
  scratch.push(out)
  stageRelease(fx.root, tag, out, { baseLedgerRef: 'main' })
  return out
}

function problems(fx: FixtureRepo): readonly string[] {
  const failures = new Failures()
  verifyPublications(fx.root, failures)
  return failures.messages
}

describe('a set', () => {
  test('is recorded at once, each family requiring the versions beside it', async () => {
    const fx = await set()
    record(fx.root)
    const { releases } = readLedger(fx.root)
    expect(releases['component/v1.1.0']?.requires).toEqual({ core: '1.1.0' })
    expect(releases['blueprint/v1.0.0']?.requires).toEqual({ core: '1.1.0', component: '1.1.0' })
    fx.commit('chore(repo): record pending release in published.json')
    expect(problems(fx)).toEqual([])
    expect(record(fx.root).changed).toBe(false)
  })

  test('is staged in any order before any of it is published', async () => {
    const fx = await set()
    record(fx.root)
    tagSet(fx)
    expect(problems(fx)).toEqual([])
    const blueprint = stage(fx, 'blueprint/v1.0.0')
    const component = stage(fx, 'component/v1.1.0')
    stage(fx, 'core/v1.1.0')
    const inside = spawnSync('tar', [
      '-xzOf',
      join(blueprint, 'blueprint-v1.0.0.tar.gz'),
      'blueprint-v1/component/component.schema.json',
    ]).stdout
    expect(inside.equals(readFileSync(join(component, 'component.schema.json')))).toBe(true)
  })

  test('is refused when one of it moved after it was recorded', async () => {
    const fx = await set()
    record(fx.root)
    fx.commit('chore(repo): record pending release in published.json')
    fx.writeSpec('core', 'v1', '## <a id="scope"></a>1. Core scope, amended again\n')
    fx.commit('feat(core): a rule that landed late')
    const found = problems(fx).join('\n')
    expect(found).toContain('core/v1.1.0: specifications/core/v1 has tree')
    expect(found).toContain('component/v1.1.0: requires core 1.1.0, but core/v1.1.0 does not exist')
    expect(found).toContain('blueprint/v1.0.0: core/v1.1.0 does not exist')
  })

  test('is not staged on a dependency whose bytes are not the recorded ones', async () => {
    const fx = await set()
    record(fx.root)
    const ledger = readLedger(fx.root)
    const component = ledger.releases['component/v1.1.0']
    if (component === undefined) throw new Error('component is not recorded')
    const forged = { ...component, bundleSha256: '0'.repeat(64) }
    const releases = { ...ledger.releases, 'component/v1.1.0': forged }
    fx.writeFile('published.json', serializeLedger({ ...ledger, releases }))
    tagSet(fx)
    expect(() => stage(fx, 'blueprint/v1.0.0')).toThrow('component/v1.1.0, of the same set, builds')
  })

  test('must hold every family between: one left on the old core is waited for', async () => {
    const fx = await set()
    fx.setManifestVersion(COMPONENT.manifestKey, '1.0.0')
    fx.commit('chore(release): component left out')
    expect(() => record(fx.root)).toThrow('conflicting core releases')
  })
})
