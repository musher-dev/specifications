/**
 * The compatibility replay must replay something.
 *
 * It reads each release's examples and conformance corpus out of the tag, under
 * the ledger's path. Read at a path the tag does not carry, that corpus is
 * empty, the replay checks zero documents, and the gate reports that nothing
 * regressed. These tests hold that a missing corpus is a failure instead.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { discoverKinds, Failures, familyPaths, LayoutError } from '../../tools/src/lib/layout.ts'
import { readLedger, taggedEntries } from '../../tools/src/publication/ledger.ts'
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
