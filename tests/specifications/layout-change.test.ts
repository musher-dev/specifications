/**
 * Releases tagged in one layout, read by the tools from a tree in another:
 * verified, replayed, served and followed by a pack, exactly as before the move. The
 * layouts are those of docs/adr/0089 §2 and docs/adr/0091 §5.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import {
  discoverFamilies,
  Failures,
  familyAtRef,
  SPECIFICATIONS_ROOT,
} from '../../tools/src/lib/layout.ts'
import { packsOf, readLedger, taggedEntries } from '../../tools/src/publication/ledger.ts'
import { record } from '../../tools/src/publication/record.ts'
import { assembleSite } from '../../tools/src/publication/site.ts'
import { verifyPublications } from '../../tools/src/publication/verify.ts'
import { type FamilyLayout, FixtureRepo, LAYOUTS } from '../../tools/src/testing/fixture.ts'
import { Pipeline } from '../../tools/src/testing/pipeline.ts'
import { readSite } from '../../tools/src/testing/site.ts'
import { replayRelease } from './compat.ts'
import { compareRegistries } from './compat-registry.ts'

type Move = readonly [from: FamilyLayout, to: FamilyLayout]
const MOVES: readonly Move[] = [
  ['major', 'families'],
  ['flat', 'families'],
]

let fx: FixtureRepo
afterEach(() => fx.cleanup())

/** Core and component 1.0.0 tagged in one layout, in a tree that has since moved to another. */
function moved([from, to]: Move): Pipeline {
  fx = new FixtureRepo()
  const p = new Pipeline(fx)
  p.nested = from === 'major'
  if (!p.nested) fx.layOut(from)
  // The declarations name families nobody has written yet, which `layOut` cannot find.
  fx.writeDeclarations()
  p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))
  p.nested = false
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
    }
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

  test('a pack after them records each specification where it is now', () => {
    moved(move)
    fx.setManifest({ [SPECIFICATIONS_ROOT]: '1.1.0' })
    fx.commit('chore(release): propose pack 1.1.0')
    expect(record(fx.root).recorded).toEqual(['v1.1.0'])
    const pack = packsOf(readLedger(fx.root))['v1.1.0'] ?? {}
    expect(Object.entries(pack).map(([name, { path }]) => [name, path])).toEqual(
      ['component', 'core'].map((name) => [name, LAYOUTS[to](name, 'v1')]),
    )
    expect(messagesOf((failures) => verifyPublications(fx.root, failures))).toEqual([])
  })
})
