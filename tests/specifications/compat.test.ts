/**
 * The compatibility replay must replay something.
 *
 * It reads each release's examples and conformance corpus out of the tag, under
 * the ledger's path. Read at a path the tag does not carry, that corpus is
 * empty, the replay checks zero documents, and the gate reports that nothing
 * regressed. These tests hold that a missing corpus is a failure instead.
 */
import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import {
  discoverKinds,
  Failures,
  familyPaths,
  LayoutError,
  LEDGER_FILE,
} from '../../tools/src/lib/layout.ts'
import {
  type PackedSpecification,
  readLedger,
  serializeLedger,
  taggedEntries,
} from '../../tools/src/publication/ledger.ts'
import { packTag } from '../../tools/src/publication/releases.ts'
import { FixtureRepo } from '../../tools/src/testing/fixture.ts'
import { Pipeline } from '../../tools/src/testing/pipeline.ts'
import { pipelineTemplate, releaseCore } from '../../tools/src/testing/template.ts'
import {
  Candidate,
  type ReplayCount,
  replayAll,
  replayConcurrently,
  replayRelease,
} from './compat.ts'

const COMPONENT = familyPaths('component', 'v1')

let repo: FixtureRepo | null = null

afterEach(() => {
  repo?.cleanup()
  repo = null
})

/** Release component 1.0.0 to its tag, optionally without one of its parts. */
const coreTemplate = pipelineTemplate(releaseCore)

async function cut(without?: 'examples' | 'conformance'): Promise<FixtureRepo> {
  const p = await coreTemplate()
  const fx = p.fx
  repo = fx
  fx.writeFamilySkeleton('component', 'v1')
  if (without !== undefined) fx.remove(COMPONENT[without])
  p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), {
    skeleton: false,
    publish: false,
  })
  return fx
}

/** Replay the fixture's component release, with the shipped relaxations unless given others. */
function replay(
  fx: FixtureRepo,
  failures: Failures,
  relaxed?: ReadonlyMap<string, string>,
): number {
  return replayCount(fx, failures, relaxed).count
}

function replayCount(
  fx: FixtureRepo,
  failures: Failures,
  relaxed?: ReadonlyMap<string, string>,
): ReplayCount {
  const family = discoverKinds(fx.root).find((f) => f.name === 'component')
  const recorded = taggedEntries(fx.root, readLedger(fx.root)).find(
    (r) => r.release.family === 'component',
  )
  if (family === undefined || recorded === undefined) throw new Error('fixture has no release')
  return replayRelease(fx.root, family, recorded, failures, relaxed)
}

function thrown(fn: () => unknown): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }
  return undefined
}

describe('replayRelease', () => {
  test("replays a release's examples from its tag", async () => {
    const fx = await cut()
    const failures = new Failures()
    expect(replay(fx, failures)).toBe(1)
    expect(failures.count).toBe(0)
  })

  test('counts a case in a phase this repository cannot run, without failing it', () => {
    const fx = new FixtureRepo()
    repo = fx
    const p = new Pipeline(fx)
    p.releaseCore('1.0.0')
    fx.writeFamilySkeleton('component', 'v1')
    const id = 'admission-001-needs-a-server'
    fx.writeFile(`${COMPONENT.conformance}/admission/001-needs-a-server/case.yaml`, 'kind: X\n')
    fx.writeFile(
      `${COMPONENT.conformance}/admission/001-needs-a-server/metadata.json`,
      JSON.stringify({ id, phase: 'admission', expected: 'pass' }, null, 2),
    )
    fx.writeFile(
      `${COMPONENT.conformance}/cases.json`,
      JSON.stringify(
        { cases: [{ id, phase: 'admission', path: 'admission/001-needs-a-server' }] },
        null,
        2,
      ),
    )
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), {
      skeleton: false,
      publish: false,
    })
    const failures = new Failures()
    expect(replayCount(fx, failures)).toEqual({ count: 1, unrunnable: 1 })
    expect(failures.messages).toEqual([])
  })

  for (const part of ['examples', 'conformance'] as const) {
    test(`a release tag lacking its ${part} throws rather than replaying nothing`, async () => {
      const fx = await cut(part)
      const error = thrown(() => replay(fx, new Failures()))
      expect(error).toBeInstanceOf(LayoutError)
      expect((error as Error).message).toContain('component/v1.0.0')
      expect((error as Error).message).toContain(COMPONENT[part])
    })
  }

  describe('replayAll', () => {
    test('replays the core parser corpus even without a schema', () => {
      const fx = new FixtureRepo()
      repo = fx
      new Pipeline(fx).releaseCore('1.0.0')
      const failures = new Failures()
      expect(replayAll(fx.root, failures)).toEqual({ replayed: 0, checked: 1 })
      expect(failures.count).toBe(0)
    })

    test('skips a retired major whose directory is gone, and says why', async () => {
      const fx = await cut()
      fx.remove(COMPONENT.dir)
      fx.commit('refactor(component): retire v1')
      const failures = new Failures()
      expect(replayAll(fx.root, failures)).toEqual({ replayed: 0, checked: 1 })
      expect(failures.count).toBe(0)
    })

    test('fails a tagged major that is missing but not retired', () => {
      const fx = new FixtureRepo()
      repo = fx
      const p = new Pipeline(fx)
      const v3 = familyPaths('component', 'v3')
      p.releaseKind('component', 'v3', '3.0.0', fx.bundleDoc('component', 'v3'), {
        publish: false,
      })
      fx.remove(v3.dir)
      fx.commit('refactor(component): drop v3 without retiring it')
      const failures = new Failures()
      replayAll(fx.root, failures)
      expect(failures.messages.join('\n')).toContain(
        'component/v3.0.0: no component/v3 in the working tree, and v3 is not a retired major',
      )
    })

    test('still replays a kind release beside a core one', async () => {
      const fx = await cut()
      const failures = new Failures()
      expect(replayAll(fx.root, failures)).toEqual({ replayed: 1, checked: 2 })
      expect(failures.count).toBe(0)
    })
  })

  describe('replayConcurrently', () => {
    test('replays each release in a process of its own, with the same result', async () => {
      const fx = await cut()
      const failures = new Failures()
      expect(await replayConcurrently(fx.root, failures)).toEqual(
        replayAll(fx.root, new Failures()),
      )
      expect(failures.count).toBe(0)
    })

    test("a release tag lacking its corpus still throws the child's LayoutError", async () => {
      const fx = await cut('conformance')
      const error = await replayConcurrently(fx.root, new Failures()).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(LayoutError)
      expect((error as Error).message).toContain(COMPONENT.conformance)
    })
  })
})

/**
 * A declared relaxation, and the two ways it is refused.
 *
 * ADR 0032 §3. The repository ships no relaxation, so these tests declare their
 * own for the fixture's release, keyed as `RELAXED` keys one.
 */
describe('a declared relaxation', () => {
  const RELAXED_CASE = 'structural-093-metadata-without-a-description'
  const RELAXATIONS: ReadonlyMap<string, string> = new Map([
    [`component/v1.0.0:${RELAXED_CASE}`, 'the candidate stops requiring metadata.description'],
  ])

  /** Release component 1.0.0 carrying one case, with the verdict it declared. */
  function cutWithCase(expected: 'pass' | 'fail', reject = false): FixtureRepo {
    const fx = new FixtureRepo()
    repo = fx
    const p = new Pipeline(fx)
    p.releaseCore('1.0.0')
    fx.writeFamilySkeleton('component', 'v1')
    const dir = `${COMPONENT.conformance}/structural/093-metadata-without-a-description`
    fx.writeFile(`${dir}/case.yaml`, 'metadata:\n  revision: 1\n')
    fx.writeFile(
      `${dir}/metadata.json`,
      JSON.stringify({ id: RELAXED_CASE, phase: 'structural', expected }, null, 2),
    )
    if (expected === 'fail')
      fx.writeFile(
        `${dir}/diagnostics.json`,
        JSON.stringify([{ code: 'ERR_MISSING_FIELD', path: '/metadata' }], null, 2),
      )
    fx.writeFile(
      `${COMPONENT.conformance}/cases.json`,
      JSON.stringify(
        {
          cases: [
            {
              id: RELAXED_CASE,
              phase: 'structural',
              path: 'structural/093-metadata-without-a-description',
            },
          ],
        },
        null,
        2,
      ),
    )
    p.releaseKind(
      'component',
      'v1',
      '1.0.0',
      fx.bundleDoc(
        'component',
        'v1',
        reject
          ? { properties: { description: { type: 'string' } }, required: ['description'] }
          : {},
      ),
      { skeleton: false, publish: false },
    )
    return fx
  }

  test('a rejection the candidate no longer makes is replayed as a pass', () => {
    const failures = new Failures()
    expect(replay(cutWithCase('fail'), failures, RELAXATIONS)).toBe(2)
    expect(failures.messages).toEqual([])
  })

  test('the same rejection, undeclared, fails the replay: nothing is relaxed by default', () => {
    const failures = new Failures()
    replay(cutWithCase('fail'), failures)
    expect(failures.messages.some((message) => message.includes(RELAXED_CASE))).toBe(true)
  })

  test('a relaxation whose case still rejects is reported, so it cannot go stale', () => {
    const failures = new Failures()
    replay(cutWithCase('fail', true), failures, RELAXATIONS)
    expect(failures.messages.join('\n')).toContain('expected to pass but failed')
  })

  test('a relaxation naming a case the release accepted is refused', () => {
    const error = thrown(() => replay(cutWithCase('pass'), new Failures(), RELAXATIONS))
    expect(error).toBeInstanceOf(LayoutError)
    expect((error as Error).message).toContain('moves a verdict from fail to pass')
  })
})

/**
 * Two releases that carry the same case share one evaluation of it. What must
 * not be shared is the report: a break is named for every release it breaks.
 */
describe('a case two releases carry', () => {
  const CASE = 'structural-001-shared'
  const CASE_DIR = `${COMPONENT.conformance}/structural/001-shared`

  const OPTIONS = { skeleton: false, publish: false }

  /** Component 1.0.0, carrying the case. */
  const onceTemplate = pipelineTemplate((p) => {
    const { fx } = p
    p.releaseCore('1.0.0')
    fx.writeFamilySkeleton('component', 'v1')
    fx.writeFile(`${CASE_DIR}/case.yaml`, 'kind: COMPONENT\n')
    fx.writeFile(
      `${CASE_DIR}/metadata.json`,
      JSON.stringify({ id: CASE, phase: 'structural', expected: 'pass' }, null, 2),
    )
    fx.writeFile(
      `${COMPONENT.conformance}/cases.json`,
      JSON.stringify({
        cases: [{ id: CASE, phase: 'structural', path: 'structural/001-shared' }],
      }),
    )
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), OPTIONS)
  })

  /** Then component 1.1.0, whose case, unless `edit`ed first, is the same bytes. */
  async function cutTwice(edit?: (fx: FixtureRepo) => void): Promise<FixtureRepo> {
    const p = await onceTemplate()
    repo = p.fx
    edit?.(p.fx)
    p.releaseKind('component', 'v1', '1.1.0', p.fx.bundleDoc('component', 'v1'), OPTIONS)
    return p.fx
  }

  function replayBoth(fx: FixtureRepo, relaxed?: ReadonlyMap<string, string>) {
    const family = discoverKinds(fx.root).find((f) => f.name === 'component')
    if (family === undefined) throw new Error('fixture has no component')
    const releases = taggedEntries(fx.root, readLedger(fx.root)).filter(
      (r) => r.release.family === 'component',
    )
    const candidate = new Candidate(fx.root, family)
    const failures = new Failures()
    const counts = releases.map(
      (r) => replayRelease(fx.root, family, r, failures, relaxed, candidate).count,
    )
    return { candidate, failures, counts }
  }

  test('is evaluated once, and counted for both', async () => {
    const { candidate, failures, counts } = replayBoth(await cutTwice())
    expect(failures.messages).toEqual([])
    expect(counts).toEqual([2, 2])
    // The case and the example.
    expect(candidate.evaluated).toBe(2)
  })

  test('is evaluated again when one byte of it changed', async () => {
    const fx = await cutTwice((fx) => fx.writeFile(`${CASE_DIR}/case.yaml`, 'kind:  COMPONENT\n'))
    expect(replayBoth(fx).candidate.evaluated).toBe(3)
  })

  test('is reported for each release when the candidate rejects it', async () => {
    const fx = await cutTwice()
    const stricter = { properties: { absent: { type: 'string' } }, required: ['absent'] }
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', stricter))
    const { messages } = replayBoth(fx).failures
    for (const tag of ['component/v1.0.0', 'component/v1.1.0'])
      expect(messages.some((m) => m.startsWith(`${tag}: `) && m.includes(CASE))).toBe(true)
  })

  test('is relaxed only for the release that declared it', async () => {
    const fx = await cutTwice()
    const relaxed = new Map([[`component/v1.0.0:${CASE}`, 'a relaxation of a case it accepted']])
    expect(thrown(() => replayBoth(fx, relaxed))).toBeInstanceOf(LayoutError)
    const later = new Map([[`component/v1.1.0:${CASE}`, 'the later release only']])
    const error = thrown(() => replayBoth(fx, later))
    expect((error as Error).message).toContain('component/v1.1.0 relaxes')
  })
})

/**
 * Packs (docs/adr/0091): one tag for several specifications, each at its own major.
 */
describe('the specifications of a pack', () => {
  const MAJORS = { core: 'v2', component: 'v2', listing: 'v2' }
  const CASE = 'structural-001-shared'

  /** Write a specification at `major`. A kind family accepts `kind` alone, and carries one case. */
  function write(fx: FixtureRepo, name: string, major: string): void {
    if (name === 'core') {
      fx.writeCoreSkeleton(major)
      return
    }
    fx.writeSpec(name, major, fx.kindSpec(name, undefined, MAJORS.core))
    fx.writeFamilySkeleton(name, major)
    const { conformance } = fx.paths(name, major)
    const path = 'structural/001-shared'
    fx.writeFile(`${conformance}/${path}/case.yaml`, `kind: ${name.toUpperCase()}\n`)
    fx.writeFile(
      `${conformance}/${path}/metadata.json`,
      JSON.stringify({ id: CASE, phase: 'structural', expected: 'pass' }),
    )
    fx.writeFile(
      `${conformance}/cases.json`,
      JSON.stringify({ cases: [{ id: CASE, phase: 'structural', path }] }),
    )
    fx.writeSources(name, major, fx.bundleDoc(name, major))
  }

  /** Commit the working tree, and record and tag it as one pack. */
  function cutPack(fx: FixtureRepo, version: string, majors: Record<string, string>): void {
    fx.commit(`feat(repo): pack ${version}`)
    const pack: { [name: string]: PackedSpecification } = {}
    for (const [name, major] of Object.entries(majors)) {
      const { dir } = fx.paths(name, major)
      const kind = name !== 'core'
      pack[name] = {
        path: dir,
        tree: fx.treeId('HEAD', dir),
        bundleSha256: kind ? 'a'.repeat(64) : null,
        major,
        changedIn: version,
        ...(kind ? { applies: { core: majors.core as string } } : {}),
      }
    }
    const ledger = readLedger(fx.root)
    const packs = ledger.version === 3 ? ledger.packs : {}
    fx.writeFile(
      LEDGER_FILE,
      serializeLedger({ ...ledger, version: 3, packs: { ...packs, [packTag(version)]: pack } }),
    )
    fx.commit(`chore(release): release ${version}`)
    fx.tag(packTag(version))
  }

  /** Pack 2.20.0, of core, component and listing. */
  function firstPack(): FixtureRepo {
    const fx = new FixtureRepo()
    repo = fx
    for (const [name, major] of Object.entries(MAJORS)) write(fx, name, major)
    cutPack(fx, '2.20.0', MAJORS)
    return fx
  }

  /** Make the candidate of one family reject every document. */
  function reject(fx: FixtureRepo, name: string, major: string): void {
    const stricter = { properties: { absent: { type: 'string' } }, required: ['absent'] }
    fx.writeSources(name, major, fx.bundleDoc(name, major, stricter))
  }

  function replayed(fx: FixtureRepo, relaxed?: ReadonlyMap<string, string>) {
    const log = spyOn(console, 'log').mockImplementation(() => {})
    try {
      const failures = new Failures()
      const result = replayAll(fx.root, failures, relaxed)
      return { ...result, messages: failures.messages, lines: log.mock.calls.map(String) }
    } finally {
      log.mockRestore()
    }
  }

  test('are each replayed, and only the one that changed in the next pack', () => {
    const fx = firstPack()
    const { examples } = fx.paths('component', 'v2')
    fx.writeFile(`${examples}/second.yaml`, 'kind: COMPONENT\n')
    cutPack(fx, '2.21.0', MAJORS)
    expect(replayed(fx)).toEqual({
      replayed: 7,
      checked: 4,
      messages: [],
      lines: [
        '  ✓ v2.20.0 component: 2 document(s) replayed',
        '  ✓ v2.21.0 component: 3 document(s) replayed',
        '  ✓ v2.20.0 core: 0 document(s) replayed',
        '  · v2.21.0 core: skipped, its files are those of v2.20.0 core',
        '  ✓ v2.20.0 listing: 2 document(s) replayed',
        '  · v2.21.0 listing: skipped, its files are those of v2.20.0 listing',
      ],
    })
  })

  test('are replayed at their own major, which is not that of the pack', () => {
    const fx = firstPack()
    write(fx, 'component', 'v3')
    cutPack(fx, '3.0.0', { ...MAJORS, component: 'v3' })
    const { checked, messages, lines } = replayed(fx)
    // Component v2 is in no working tree and no list of retired majors: that is a fault.
    expect(messages).toEqual([
      expect.stringContaining('v2.20.0 component: no component/v2 in the working tree'),
    ])
    expect(checked).toBe(3)
    expect(lines).toContain('  ✓ v3.0.0 component: 2 document(s) replayed')
    expect(lines).toContain('  · v3.0.0 listing: skipped, its files are those of v2.20.0 listing')
  })

  test('are reported by name when two of them fail, in one process and in several', async () => {
    const fx = firstPack()
    for (const name of ['component', 'listing']) reject(fx, name, 'v2')
    const { messages } = replayed(fx)
    for (const name of ['component', 'listing']) {
      const of = messages.filter((m) => m.startsWith(`v2.20.0 ${name}`))
      expect(of.some((m) => m.includes(CASE))).toBe(true)
      expect(of.some((m) => m.includes('the candidate schema rejects it'))).toBe(true)
    }
    const failures = new Failures()
    expect(await replayConcurrently(fx.root, failures)).toEqual({ replayed: 4, checked: 3 })
    expect(failures.messages).toEqual(messages)
  })

  test('are relaxed one at a time, and a relaxed release stands for no other', () => {
    const fx = firstPack()
    cutPack(fx, '2.21.0', MAJORS)
    const why = 'a relaxation of a case the release accepted, which is refused'
    // Whichever pack it names, the refusal shows that the release was replayed.
    for (const version of ['v2.20.0', 'v2.21.0']) {
      const relaxed = new Map([[`${version} listing:${CASE}`, why]])
      const error = thrown(() => replayed(fx, relaxed))
      expect((error as Error).message).toContain(`${version} listing relaxes ${CASE}`)
    }
    // A key without its specification names no part of a pack.
    expect(replayed(fx, new Map([[`v2.20.0:${CASE}`, why]])).messages).toEqual([])
    // The case is another one, so nothing is refused, and both releases are replayed.
    const { lines } = replayed(fx, new Map([['v2.20.0 listing:structural-999-other', why]]))
    expect(lines).toContain('  ✓ v2.21.0 listing: 2 document(s) replayed')
    expect(lines).toContain(
      '  · v2.21.0 component: skipped, its files are those of v2.20.0 component',
    )
  })
})
