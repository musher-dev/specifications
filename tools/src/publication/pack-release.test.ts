/**
 * A pack from its proposal to its staged assets (docs/adr/0091 §1, §3, §5, §6):
 * what is recorded for each kind of change, what is refused, and what is verified
 * again at the tag. `packs.test.ts` covers what is served afterwards.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Failures, type Json, LEDGER_FILE, SPECIFICATIONS_ROOT } from '../lib/layout.ts'
import { writeInterfaces } from '../testing/interfaces.ts'
import {
  CONTEXT,
  proposePack,
  releaseAgentMajorInPack,
  releaseBeforePacks,
  releaseComponentInPack,
  releaseFirstPack,
  releasePack,
} from '../testing/pack.ts'
import type { Pipeline } from '../testing/pipeline.ts'
import { pipelineTemplate } from '../testing/template.ts'
import { fetchReleases } from './fetch.ts'
import { type Pack, packsOf, readLedger } from './ledger.ts'
import { assertFollows } from './packs.ts'
import { type RecordError, record } from './record.ts'
import { sha256 } from './releases.ts'
import { assembleSite } from './site.ts'
import { stageRelease } from './stage.ts'
import { unrecordedVersion, verifyPublications } from './verify.ts'

const ARCHIVE = 'specifications-pack-v2.20.0.tar.gz'

const pipelines: Pipeline[] = []

afterEach(() => {
  for (const p of pipelines.splice(0)) p.fx.cleanup()
})

const olderReleases = pipelineTemplate(async (p) => releaseBeforePacks(p))
const firstPack = pipelineTemplate(async (p) => {
  releaseBeforePacks(p)
  releaseFirstPack(p)
})
/** 2.20.0; 2.21.0, for component; 2.21.1, for a README alone; 3.0.0, for agent v3. */
const everyPack = pipelineTemplate(async (p) => {
  releaseBeforePacks(p)
  releaseFirstPack(p)
  releaseComponentInPack(p)
  p.fx.writeFile(`${p.fx.paths('agent', 'v2').dir}/README.md`, '# Agent, said better\n')
  p.fx.commit('docs(agent): say it better')
  releasePack(p, '2.21.1')
  releaseAgentMajorInPack(p)
})

async function copyOf(template: typeof firstPack): Promise<Pipeline> {
  const p = await template()
  pipelines.push(p)
  return p
}

const packAt = (p: Pipeline, tag: string): Pack => packsOf(readLedger(p.fx.root))[tag] ?? {}

function changedIn(p: Pipeline, tag: string): { [name: string]: string } {
  return Object.fromEntries(
    Object.entries(packAt(p, tag)).map(([name, { changedIn: version }]) => [name, version]),
  )
}

/** What `record` refuses, one string for each reason. */
function refusals(p: Pipeline): readonly string[] {
  try {
    record(p.fx.root)
  } catch (error) {
    return (error as RecordError).problems
  }
  return []
}

function verified(p: Pipeline): readonly string[] {
  const failures = new Failures()
  verifyPublications(p.fx.root, failures, [])
  return failures.messages
}

function stage(p: Pipeline, tag: string, name = 'site-staged'): string {
  const out = join(p.fx.root, name)
  stageRelease(p.fx.root, tag, out, { baseLedgerRef: 'main' })
  return out
}

const listed = (archive: string): string[] =>
  execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trim().split('\n')
const member = (archive: string, path: string): string =>
  execFileSync('tar', ['-xzOf', archive, path], { encoding: 'utf8' })

/** Edit one specification of a recorded pack in the working ledger. */
function editLedger(p: Pipeline, tag: string, edit: (pack: { [name: string]: Json }) => void) {
  const ledger = JSON.parse(readFileSync(join(p.fx.root, LEDGER_FILE), 'utf8'))
  edit(ledger.packs[tag])
  p.fx.setLedger(ledger)
}

describe('recording a pack', () => {
  test('holds every specification, with what each is and when it last changed', async () => {
    const p = await copyOf(everyPack)
    expect(packAt(p, 'v2.20.0')).toEqual({
      agent: {
        applies: { core: 'v2' },
        bundleSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
        changedIn: '2.20.0',
        major: 'v2',
        path: p.fx.paths('agent', 'v2').dir,
        tree: p.fx.treeId('v2.20.0', p.fx.paths('agent', 'v2').dir),
      },
      component: expect.objectContaining({ changedIn: '2.20.0', applies: { core: 'v2' } }),
      core: {
        bundleSha256: null,
        changedIn: '2.20.0',
        major: 'v2',
        path: p.fx.paths('core', 'v2').dir,
        tree: p.fx.treeId('v2.20.0', p.fx.paths('core', 'v2').dir),
      },
    })
    expect(changedIn(p, 'v2.21.0')).toEqual({
      agent: '2.20.0',
      component: '2.21.0',
      core: '2.20.0',
    })
    // Its digest differs in every pack, because its `$id` names the pack.
    const digests = ['v2.20.0', 'v2.21.0'].map((tag) => packAt(p, tag).agent?.bundleSha256)
    expect(digests[0]).not.toBe(digests[1] as string)
    expect(changedIn(p, 'v3.0.0')).toEqual({ agent: '3.0.0', component: '2.21.0', core: '2.20.0' })
    expect(packAt(p, 'v3.0.0').agent?.major).toBe('v3')
    expect(packAt(p, 'v3.0.0').component?.major).toBe('v2')
    expect(verified(p)).toEqual([])
  })

  test('a pack for a README alone is recorded, and says that nothing changed', async () => {
    const p = await copyOf(everyPack)
    expect(changedIn(p, 'v2.21.1')).toEqual(changedIn(p, 'v2.21.0'))
    const trees = ['v2.21.0', 'v2.21.1'].map((tag) => packAt(p, tag).agent?.tree)
    expect(trees[0]).not.toBe(trees[1] as string)
  })

  test('a family that moved with the same files has not changed', async () => {
    const p = await copyOf(firstPack)
    p.fx.layOut('major')
    p.fx.commit('refactor(repo): move every family')
    p.recordAndTag(proposePack(p, '2.20.1'))
    expect(packAt(p, 'v2.20.1').agent?.path).not.toBe(packAt(p, 'v2.20.0').agent?.path as string)
    expect(changedIn(p, 'v2.20.1')).toEqual(changedIn(p, 'v2.20.0'))
    expect(verified(p)).toEqual([])
  })

  test('is written again when its branch moves, and dropped when its version does', async () => {
    const p = await copyOf(firstPack)
    proposePack(p, '2.20.1')
    expect(record(p.fx.root)).toMatchObject({ recorded: ['v2.20.1'], changed: true })
    expect(record(p.fx.root)).toMatchObject({ recorded: [], updated: [], changed: false })
    writeInterfaces(p, 'agent', { [CONTEXT]: 'Context, again' })
    p.fx.commit('feat(agent): another context')
    expect(verified(p)).toContainEqual(expect.stringContaining('Re-run `task release:record`'))
    expect(record(p.fx.root)).toMatchObject({ updated: ['v2.20.1'], changed: true })
    expect(changedIn(p, 'v2.20.1').agent).toBe('2.20.1')
    proposePack(p, '2.21.0')
    expect(record(p.fx.root)).toMatchObject({ recorded: ['v2.21.0'], dropped: ['v2.20.1'] })
    expect(Object.keys(packsOf(readLedger(p.fx.root)))).toEqual(['v2.20.0', 'v2.21.0'])
  })

  test('records nothing before a pack is proposed', async () => {
    const p = await copyOf(olderReleases)
    proposePack(p, '0.0.0')
    const before = readFileSync(join(p.fx.root, LEDGER_FILE), 'utf8')
    expect(record(p.fx.root)).toMatchObject({ recorded: [], changed: false })
    expect(readFileSync(join(p.fx.root, LEDGER_FILE), 'utf8')).toBe(before)
    expect(verified(p)).toEqual([])
    expect(unrecordedVersion(p.fx.root)).toBeNull()
    proposePack(p, '2.20.0')
    expect(verified(p)).toEqual([
      expect.stringContaining(`${SPECIFICATIONS_ROOT} reads 2.20.0, which is neither tagged`),
    ])
  })

  test('refuses what HEAD cannot release', async () => {
    const p = await copyOf(firstPack)
    proposePack(p, '2.21.0')
    p.fx.writeFile(`${p.fx.paths('agent', 'v2').dir}/README.md`, 'not committed\n')
    expect(refusals(p)).toEqual([expect.stringContaining('has uncommitted changes')])
    p.fx.remove(p.fx.paths('agent', 'v2').conformance)
    p.fx.commit('feat(agent): lose the corpus')
    expect(refusals(p)).toEqual([expect.stringContaining('every release of agent carries it')])
  })
})

describe('what a pack must follow', () => {
  test('a version that is not above every other one is refused', async () => {
    const p = await copyOf(olderReleases)
    for (const version of ['2.0.0', '2.1.0']) {
      proposePack(p, version)
      expect(refusals(p)).toEqual([
        expect.stringContaining(`v${version}: must be above every version released before it`),
      ])
    }
  })

  test('the first pack refuses a specification at another major', async () => {
    const p = await copyOf(olderReleases)
    p.fx.writeSpec('agent', 'v3', p.fx.kindSpec('agent', undefined, 'v2'))
    p.fx.writeSources('agent', 'v3', p.fx.bundleDoc('agent', 'v3'))
    for (const version of ['2.20.0', '3.0.0']) {
      proposePack(p, version)
      expect(refusals(p)).toContainEqual(expect.stringContaining('agent goes from v2 to v3'))
    }
  })

  test('the major of a pack and of a specification in it rise together', async () => {
    const p = await copyOf(firstPack)
    proposePack(p, '3.0.0')
    expect(refusals(p)).toEqual([
      expect.stringContaining('its major rises from v2.20.0, and that of no specification'),
    ])
    p.fx.writeSpec('agent', 'v3', p.fx.kindSpec('agent', undefined, 'v2'))
    p.fx.writeSources('agent', 'v3', p.fx.bundleDoc('agent', 'v3'))
    writeInterfaces(p, 'agent', { [CONTEXT]: 'Context, third major' }, 'v3')
    proposePack(p, '2.21.0')
    expect(refusals(p)).toEqual([expect.stringContaining('agent is at a new major')])
  })

  test('a specification of the last pack that is missing is refused', async () => {
    const p = await copyOf(firstPack)
    p.fx.remove(p.fx.paths('component', 'v2').dir)
    proposePack(p, '2.21.0')
    expect(refusals(p)).toContainEqual(
      expect.stringContaining('component was released before, and is not in this pack'),
    )
  })

  test('a new major of core brings every family with it, and none goes back', () => {
    const at = (majors: { [name: string]: string }): Pack =>
      Object.fromEntries(
        Object.entries(majors).map(([name, major]) => [
          name,
          { path: name, tree: 'a'.repeat(40), major, bundleSha256: null, changedIn: '2.20.0' },
        ]),
      ) as Pack
    const last = at({ core: 'v2', agent: 'v3', component: 'v2' })
    const before = { version: 3 as const, releases: {}, packs: { 'v3.4.0': last } }
    const problems = (version: string, majors: { [name: string]: string }) => {
      const failures = new Failures()
      assertFollows(before, version, at(majors), failures)
      return failures.messages
    }
    expect(problems('4.0.0', { core: 'v3', agent: 'v4', component: 'v3' })).toEqual([])
    expect(problems('4.0.0', { core: 'v3', agent: 'v4', component: 'v2' })).toEqual([
      expect.stringContaining('core is at a new major, which every family applies, and component'),
    ])
    expect(problems('3.5.0', { core: 'v2', agent: 'v2', component: 'v2' })).toEqual([
      expect.stringContaining('agent goes back from v3 to v2'),
    ])
    // A family no pack held is new, and raises nothing.
    expect(problems('3.5.0', { core: 'v2', agent: 'v3', component: 'v2', desk: 'v1' })).toEqual([])
  })
})

describe('verifying a pack', () => {
  test.each([
    ['path', 'elsewhere'],
    ['tree', 'a'.repeat(40)],
    ['bundleSha256', 'b'.repeat(64)],
    ['changedIn', '2.20.0'],
  ])('refuses a tagged pack whose %s was edited', async (field, value) => {
    const p = await copyOf(everyPack)
    editLedger(p, 'v2.21.0', (pack) => {
      ;(pack.component as { [field: string]: Json })[field] = value
    })
    expect(verified(p)).toContainEqual(
      expect.stringContaining("v2.21.0: the entry differs from the one in the tag's own"),
    )
  })

  test('reads a pack again at its tag, though its own ledger agrees', async () => {
    const p = await copyOf(firstPack)
    proposePack(p, '2.21.0')
    record(p.fx.root)
    editLedger(p, 'v2.21.0', (pack) => {
      ;(pack.component as { [field: string]: Json }).changedIn = '2.21.0'
    })
    p.fx.commit('chore(release): release v2.21.0')
    p.fx.tag('v2.21.0')
    const wrong = 'component has changedIn "2.20.0" at v2.21.0'
    expect(verified(p)).toEqual([expect.stringContaining(wrong)])
    expect(() => stage(p, 'v2.21.0')).toThrow(wrong)
  })

  test('refuses a pack tag nobody recorded, and a pack nobody proposes', async () => {
    const p = await copyOf(firstPack)
    p.fx.tag('v2.22.0')
    expect(verified(p)).toEqual([expect.stringContaining('v2.22.0 is tagged but absent')])
    p.fx.setManifest({ [SPECIFICATIONS_ROOT]: '2.21.0' })
    p.fx.commit('chore(release): propose pack 2.21.0')
    record(p.fx.root)
    p.fx.setManifest({ [SPECIFICATIONS_ROOT]: '2.20.0' })
    expect(verified(p)).toContainEqual(expect.stringContaining('v2.21.0 has no tag'))
  })
})

describe('staging a pack', () => {
  test('gives one archive, every bundle and their checksums, the same each time', async () => {
    const p = await copyOf(firstPack)
    const [once, twice] = [stage(p, 'v2.20.0'), stage(p, 'v2.20.0', 'site-again')]
    const names = readdirSync(once).sort()
    expect(names).toEqual(['SHA256SUMS', 'agent.schema.json', 'component.schema.json', ARCHIVE])
    for (const name of names)
      expect(readFileSync(join(once, name)).equals(readFileSync(join(twice, name)))).toBe(true)
    expect(readFileSync(join(once, 'SHA256SUMS'), 'utf8')).toBe(
      names
        .slice(1)
        .map((name) => `${sha256(readFileSync(join(once, name)))}  ${name}\n`)
        .join(''),
    )
  })

  test('lays the archive out at its root, each specification once', async () => {
    const p = await copyOf(firstPack)
    const { dir } = p.fx.paths('agent', 'v2')
    for (const file of ['README.md', 'CHANGELOG.md', 'dependencies.json'])
      p.fx.writeFile(`${dir}/${file}`, '{}\n')
    p.fx.commit('docs(agent): files no pack carries')
    releasePack(p, '2.20.1')
    const archive = join(stage(p, 'v2.20.1'), ARCHIVE.replace('2.20.0', '2.20.1'))
    const members = listed(archive)
    expect(new Set(members).size).toBe(members.length)
    expect([...new Set(members.map((path) => path.split('/')[0]))].sort()).toEqual([
      'LICENSE',
      'NOTICE',
      'conformance.md',
      'core',
      'families',
      'release.json',
      'specification.json',
    ])
    expect(members).toContain('core/spec.md')
    expect(members).toContain('families/agent/agent.schema.json')
    expect(members).toContain('families/agent/interfaces/agent-context.schema.json')
    expect(members.filter((path) => /README|CHANGELOG|dependencies/.test(path))).toEqual([])
    // Prose links the same pack, whatever each specification's major.
    expect(member(archive, 'families/component/spec.md')).toContain('/releases/v2.20.1/agent/spec/')
  })

  test('records the pack in the archive, and every interface it delivers', async () => {
    const p = await copyOf(firstPack)
    const archive = join(stage(p, 'v2.20.0'), ARCHIVE)
    const specification = JSON.parse(member(archive, 'specification.json'))
    expect(specification.tag).toBe('v2.20.0')
    expect(specification.specifications).toEqual(packAt(p, 'v2.20.0'))
    const release = JSON.parse(member(archive, 'release.json'))
    expect(release).toMatchObject({ output: 'pack', version: '2.20.0', tag: 'v2.20.0' })
    expect(specification.commit).toBe(release.commit)
    const paths = release.interfaces.flatMap(
      ({ id, files }: { id: string; files: { path: string; sha256: string }[] }) =>
        files.map((file) => {
          expect(sha256(member(archive, file.path))).toBe(file.sha256)
          return [id, file.path]
        }),
    )
    expect(paths.sort()).toEqual([
      ['agent-interfaces', 'families/agent/interfaces/agent-context.schema.json'],
      ['agent-schema', 'families/agent/agent.schema.json'],
      ['component-schema', 'families/component/component.schema.json'],
      ['core-interfaces', 'core/interfaces/registry/terms.schema.json'],
    ])
  })

  test('refuses a pack that main does not record, or records differently', async () => {
    const p = await copyOf(firstPack)
    const staged = (ref: string) => () =>
      stageRelease(p.fx.root, 'v2.20.0', join(p.fx.root, 'site-staged'), { baseLedgerRef: ref })
    expect(staged('agent/v2.1.0')).toThrow("agent/v2.1.0's ledger does not record it")
    editLedger(p, 'v2.20.0', (pack) => {
      ;(pack.agent as { [field: string]: Json }).tree = 'a'.repeat(40)
    })
    p.fx.commit('chore(repo): edit the ledger')
    expect(staged('main')).toThrow("the tag's ledger entry differs from main's")
    expect(existsSync(join(p.fx.root, 'site-staged', ARCHIVE))).toBe(false)
  })

  test('refuses a pack when nothing declares what it delivers', async () => {
    const p = await copyOf(olderReleases)
    // The declarations are still those of the outputs before packs.
    const tag = proposePack(p, '2.20.0')
    p.recordAndTag(tag)
    expect(() => stage(p, tag)).toThrow('pack')
  })
})

test('the whole path: every pack is fetched, verified and served', async () => {
  const p = await copyOf(everyPack)
  const { failures, verified: fetched } = await fetchReleases(p.fx.root, p.source, p.cacheDir)
  expect(failures).toEqual([])
  expect(fetched).toEqual(expect.arrayContaining(['v2.20.0', 'v2.21.0', 'v2.21.1', 'v3.0.0']))
  expect(verified(p)).toEqual([])
  const siteDir = join(p.fx.root, 'site')
  assembleSite({ repoRoot: p.fx.root, siteDir, cacheDir: p.cacheDir })
  expect(existsSync(join(siteDir, 'releases', 'v2.21.1', 'agent', 'agent.schema.json'))).toBe(true)
})
