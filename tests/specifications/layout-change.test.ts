/**
 * Releases tagged before docs/adr/0089 §2, when each family was under a
 * directory for its major version, read by the tools of today: verified,
 * replayed, served and depended on, exactly as before the move.
 */
import { afterEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  discoverFamilies,
  Failures,
  familyPaths,
  SPECIFICATIONS_ROOT,
} from '../../tools/src/lib/layout.ts'
import { assertCoreGatePending } from '../../tools/src/publication/core-gate.ts'
import { readLedger, taggedEntries } from '../../tools/src/publication/ledger.ts'
import { RecordError, record } from '../../tools/src/publication/record.ts'
import { assembleSite } from '../../tools/src/publication/site.ts'
import { verifyPublications } from '../../tools/src/publication/verify.ts'
import { FixtureRepo } from '../../tools/src/testing/fixture.ts'
import { Pipeline } from '../../tools/src/testing/pipeline.ts'
import { readSite } from '../../tools/src/testing/site.ts'
import { replayRelease } from './compat.ts'
import { compareRegistries } from './compat-registry.ts'

const COMPONENT = familyPaths('component', 'v1')
const BLUEPRINT = familyPaths('blueprint', 'v1')

let fx: FixtureRepo
afterEach(() => fx.cleanup())

/** Core and component 1.0.0 tagged under `v1/`, in a tree that has since moved up. */
function moved(): Pipeline {
  fx = new FixtureRepo()
  const p = new Pipeline(fx)
  p.nested = true
  p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))
  p.nested = false
  return p
}

function messagesOf(check: (failures: Failures) => void): readonly string[] {
  const failures = new Failures()
  check(failures)
  return failures.messages
}

/** Blueprint 1.0.0, on core and component 1.0.0, ready to record. */
function blueprint(): void {
  fx.writeFamilySkeleton('blueprint', 'v1')
  fx.writeSpec(
    'blueprint',
    'v1',
    `${fx.kindSpec('blueprint').trim()}\n| [component](../component/spec.md) | v1 |\n`,
  )
  fx.writeSources('blueprint', 'v1', fx.bundleDoc('blueprint', 'v1'))
  fx.setManifestVersion(BLUEPRINT.manifestKey, '1.0.0')
  fx.commit('feat(blueprint): composition')
}

test('the entries keep the paths they recorded, and verify against their tags', () => {
  moved()
  const { releases } = readLedger(fx.root)
  expect(Object.values(releases).map(({ path }) => path)).toEqual([
    `${SPECIFICATIONS_ROOT}/component/v1`,
    `${SPECIFICATIONS_ROOT}/core/v1`,
  ])
  expect(discoverFamilies(fx.root).map(({ name, major }) => `${name}/${major}`)).toEqual([
    'core/v1',
    'component/v1',
  ])
  expect(messagesOf((failures) => verifyPublications(fx.root, failures))).toEqual([])
})

test('a released version is replayed against the tree that moved', () => {
  moved()
  const recorded = taggedEntries(fx.root, readLedger(fx.root))
  for (const family of discoverFamilies(fx.root)) {
    const release = recorded.find((r) => r.release.family === family.name)
    if (release === undefined) throw new Error(`${family.name} has no release`)
    expect(messagesOf((failures) => replayRelease(fx.root, family, release, failures))).toEqual([])
  }
  expect(messagesOf((failures) => compareRegistries(fx.root, failures))).toEqual([])

  fx.remove(`${COMPONENT.examples}/minimal.yaml`)
  expect(messagesOf((failures) => compareRegistries(fx.root, failures))).toEqual([
    `${COMPONENT.examples}/minimal.yaml: component/v1.0.0 delivered it, and the working tree removed it`,
  ])
})

test('the site serves the release, its links included', async () => {
  const p = moved()
  await p.fetch()
  assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
  const page = readSite(fx, 'reference', 'component', 'v1.0.0', 'spec', 'index.html')
  expect(page).toContain('href="/reference/core/v1.0.0/spec/"')
})

test('a new release is built on one from before the move, and recorded where it is now', async () => {
  const p = moved()
  await p.fetch()
  blueprint()
  p.recordAndTag('blueprint/v1.0.0')
  p.publish('blueprint/v1.0.0')
  const entry = readLedger(fx.root).releases['blueprint/v1.0.0']
  expect(entry?.path).toBe(`${SPECIFICATIONS_ROOT}/blueprint`)
  expect(entry?.requires).toEqual({ core: '1.0.0', component: '1.0.0' })
  expect(messagesOf((failures) => verifyPublications(fx.root, failures))).toEqual([])
})

test('a change to a dependency since the move still holds what is built on it', () => {
  moved()
  fx.writeFile(COMPONENT.readme, '# component\n')
  fx.commit('docs(component): the README, which no release carries')
  blueprint()
  expect(record(fx.root).recorded).toEqual(['blueprint/v1.0.0'])

  fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', { minProperties: 1 }))
  fx.commit('feat(component): a rule nobody released')
  expect(() => record(fx.root)).toThrow(RecordError)
})

test.each(['core', 'component'])(
  'a new major of %s is never released as a version of the old one',
  (name) => {
    moved()
    const spec = familyPaths(name, 'v1').spec
    const prose = readFileSync(join(fx.root, spec), 'utf8')
    fx.setManifestVersion(familyPaths(name, 'v1').manifestKey, '1.1.0')
    fx.commit(`feat(${name}): a minor release`)
    record(fx.root)
    fx.writeFile(spec, prose.replace(/, version 1$/m, ', version 2'))
    fx.commit(`feat(${name}): the next major version, not marked breaking`)

    const refusal = `${name}/v1.1.0: ${spec} declares v2 at HEAD, not v1`
    expect(() => record(fx.root)).toThrow(refusal)
    expect(messagesOf((failures) => verifyPublications(fx.root, failures)).join('\n')).toContain(
      refusal,
    )
  },
)

test('a change to core since the move still holds every family', () => {
  moved()
  const pending = () =>
    messagesOf((failures) =>
      assertCoreGatePending(
        fx.root,
        failures,
        [],
        [{ tag: 'component/v1.1.0', path: COMPONENT.dir, requiresCore: '1.0.0' }],
      ),
    )
  fx.writeFile(familyPaths('core', 'v1').readme, '# core\n')
  fx.commit('docs(core): the README, which no release carries')
  expect(pending()).toEqual([])
  fx.writeSpec('core', 'v1', '## <a id="scope"></a>1. Core scope, amended\n')
  fx.commit('fix(core): a rule nobody released')
  expect(pending().join('\n')).toContain('fix(core): a rule nobody released')
})
