/**
 * Releases tagged in one layout, read by the tools from a tree in another:
 * verified, replayed, served and depended on, exactly as before the move. The
 * layouts are those of docs/adr/0089 §2 and docs/adr/0091 §5.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  conformanceFormatFile,
  discoverFamilies,
  Failures,
  familyAtRef,
} from '../../tools/src/lib/layout.ts'
import { assertCoreGatePending } from '../../tools/src/publication/core-gate.ts'
import { readLedger, taggedEntries } from '../../tools/src/publication/ledger.ts'
import { RecordError, record } from '../../tools/src/publication/record.ts'
import { assembleSite } from '../../tools/src/publication/site.ts'
import { verifyPublications } from '../../tools/src/publication/verify.ts'
import {
  type FamilyLayout,
  FixtureRepo,
  formatFileIn,
  LAYOUTS,
} from '../../tools/src/testing/fixture.ts'
import { Pipeline } from '../../tools/src/testing/pipeline.ts'
import { readSite } from '../../tools/src/testing/site.ts'
import { replayRelease } from './compat.ts'
import { compareRegistries } from './compat-registry.ts'

type Move = readonly [from: FamilyLayout, to: FamilyLayout]
const MOVES: readonly Move[] = [
  ['major', 'flat'],
  ['major', 'families'],
  ['flat', 'families'],
]

let fx: FixtureRepo
afterEach(() => fx.cleanup())

/** Core and component 1.0.0 tagged in one layout, in a tree that has since moved to another. */
function moved([from, to]: Move, beforeTheMove = () => {}): Pipeline {
  fx = new FixtureRepo()
  const p = new Pipeline(fx)
  p.nested = from === 'major'
  if (!p.nested) fx.layOut(from)
  // The declarations name families nobody has written yet, which `layOut` cannot find.
  fx.writeDeclarations()
  p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))
  p.nested = false
  beforeTheMove()
  fx.layOut(to)
  fx.writeDeclarations()
  fx.commit('refactor(repo): move the families')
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
  fx.setManifestVersion(fx.paths('blueprint', 'v1').dir, '1.0.0')
  fx.commit('feat(blueprint): composition')
}

describe.each(MOVES)('released in the %s layout, read in the %s one', (...move) => {
  const [from, to] = move

  test('the entries keep the paths they recorded, and verify against their tags', () => {
    moved(move)
    const { releases } = readLedger(fx.root)
    expect(Object.keys(releases)).toEqual(['component/v1.0.0', 'core/v1.0.0'])
    for (const [tag, { path }] of Object.entries(releases)) {
      const name = tag.split('/')[0] as string
      expect(path).toBe(LAYOUTS[from](name, 'v1'))
      expect(familyAtRef(fx.root, tag, name)?.dir).toBe(path)
      expect(familyAtRef(fx.root, 'HEAD', name)?.dir).toBe(LAYOUTS[to](name, 'v1'))
      expect(conformanceFormatFile(fx.root, tag)).toBe(formatFileIn(from))
    }
    expect(conformanceFormatFile(fx.root)).toBe(formatFileIn(to))
    expect(discoverFamilies(fx.root).map(({ name, major }) => `${name}/${major}`)).toEqual([
      'core/v1',
      'component/v1',
    ])
    expect(messagesOf((failures) => verifyPublications(fx.root, failures))).toEqual([])
  })

  test('a released version is replayed against the tree that moved', () => {
    moved(move)
    const recorded = taggedEntries(fx.root, readLedger(fx.root))
    for (const family of discoverFamilies(fx.root)) {
      const release = recorded.find((r) => r.release.family === family.name)
      if (release === undefined) throw new Error(`${family.name} has no release`)
      expect(messagesOf((failures) => replayRelease(fx.root, family, release, failures))).toEqual(
        [],
      )
    }
    expect(messagesOf((failures) => compareRegistries(fx.root, failures))).toEqual([])

    const { examples } = fx.paths('component', 'v1')
    fx.remove(`${examples}/minimal.yaml`)
    expect(messagesOf((failures) => compareRegistries(fx.root, failures))).toEqual([
      `${examples}/minimal.yaml: component/v1.0.0 delivered it, and the working tree removed it`,
    ])
  })

  test('the site serves the release, its links included', async () => {
    const p = moved(move)
    await p.fetch()
    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const page = readSite(fx, 'reference', 'component', 'v1.0.0', 'spec', 'index.html')
    expect(page).toContain('href="/reference/core/v1.0.0/spec/"')
  })

  test('a new release is built on one from before the move, and recorded where it is now', async () => {
    const p = moved(move)
    await p.fetch()
    blueprint()
    p.recordAndTag('blueprint/v1.0.0')
    p.publish('blueprint/v1.0.0')
    const entry = readLedger(fx.root).releases['blueprint/v1.0.0']
    expect(entry?.path).toBe(LAYOUTS[to]('blueprint', 'v1'))
    expect(entry?.requires).toEqual({ core: '1.0.0', component: '1.0.0' })
    expect(messagesOf((failures) => verifyPublications(fx.root, failures))).toEqual([])
  })

  test('a change to a dependency since the move still holds what is built on it', () => {
    moved(move)
    fx.writeFile(`${fx.paths('component', 'v1').dir}/README.md`, '# component\n')
    fx.commit('docs(component): the README, which no release carries')
    blueprint()
    expect(record(fx.root).recorded).toEqual(['blueprint/v1.0.0'])

    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', { minProperties: 1 }))
    fx.commit('feat(component): a rule nobody released')
    expect(() => record(fx.root)).toThrow(RecordError)
  })

  test('a change to a dependency before the move holds it too', () => {
    moved(move, () => {
      fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', { minProperties: 1 }))
      fx.commit('feat(component): a rule nobody released')
    })
    blueprint()
    expect(() => record(fx.root)).toThrow(/component carries releasable commit/)
  })

  test.each(['core', 'component'])(
    'a new major of %s is never released as a version of the old one',
    (name) => {
      moved(move)
      const spec = fx.paths(name, 'v1').spec
      const prose = readFileSync(join(fx.root, spec), 'utf8')
      fx.setManifestVersion(fx.paths(name, 'v1').dir, '1.1.0')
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
    moved(move)
    const pending = () =>
      messagesOf((failures) =>
        assertCoreGatePending(
          fx.root,
          failures,
          [],
          [
            {
              tag: 'component/v1.1.0',
              path: fx.paths('component', 'v1').dir,
              requiresCore: '1.0.0',
            },
          ],
        ),
      )
    fx.writeFile(`${fx.paths('core', 'v1').dir}/README.md`, '# core\n')
    fx.commit('docs(core): the README, which no release carries')
    expect(pending()).toEqual([])
    fx.writeSpec('core', 'v1', '## <a id="scope"></a>1. Core scope, amended\n')
    fx.commit('fix(core): a rule nobody released')
    expect(pending().join('\n')).toContain('fix(core): a rule nobody released')
  })
})
