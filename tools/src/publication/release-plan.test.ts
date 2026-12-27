import { describe, expect, test } from 'bun:test'
import { familyPaths } from '../lib/layout.ts'
import type { Ledger, LedgerEntry } from './ledger.ts'
import { type PlanInput, planReleases } from './release-plan.ts'

const entry = (family: string, requires?: LedgerEntry['requires']): LedgerEntry => ({
  path: familyPaths(family, 'v1').dir,
  tree: 'a'.repeat(40),
  bundleSha256: requires === undefined ? null : 'b'.repeat(64),
  ...(requires === undefined ? {} : { requires }),
})

/** Two sets: core and component 1.0.0, then core, component and agent at 1.1.0. */
const ledger: Ledger = {
  version: 2,
  releases: {
    'agent/v1.1.0': entry('agent', { core: '1.1.0', component: '1.1.0' }),
    'component/v1.0.0': entry('component', { core: '1.0.0' }),
    'component/v1.1.0': entry('component', { core: '1.1.0' }),
    'core/v1.0.0': entry('core'),
    'core/v1.1.0': entry('core'),
  },
}
const published = (tag_name: string, id: number) => ({ id, tag_name, draft: false })
const draft = (tag_name: string, id: number) => ({ id, tag_name, draft: true })
const FIRST = [published('core/v1.0.0', 1), published('component/v1.0.0', 2)]

function plan(input: Partial<PlanInput> = {}) {
  return planReleases({
    ledger,
    commitOf: (tag) => (tag.endsWith('1.0.0') ? 'first' : 'second'),
    releases: FIRST,
    ...input,
  })
}

describe('planReleases', () => {
  test('is empty when every release is published', () => {
    const all = Object.keys(ledger.releases).map((tag, id) => published(tag, id))
    expect(plan({ releases: all })).toEqual([])
  })

  test('finishes every tag without a published release, each after what it requires', () => {
    const releases = [...FIRST, draft('agent/v1.1.0', 5), draft('core/v1.1.0', 3)]
    expect(plan({ releases })).toEqual([
      { tag: 'core/v1.1.0', release_id: 3, set: 'second' },
      { tag: 'component/v1.1.0', release_id: null, set: 'second' },
      { tag: 'agent/v1.1.0', release_id: 5, set: 'second' },
    ])
  })

  test('takes the id release-please reports when the listing does not show it yet', () => {
    const cut = [{ tag: 'component/v1.1.0', release_id: 9 }]
    const planned = plan({ cut }).find((release) => release.tag === 'component/v1.1.0')
    expect(planned?.release_id).toBe(9)
  })

  test('finishes what an earlier run left, beside a new set and told apart from it', () => {
    const releases = [published('core/v1.0.0', 1), draft('component/v1.0.0', 2)]
    const sets = plan({ releases }).map(({ tag, set }) => `${set} ${tag}`)
    expect(sets).toContain('first component/v1.0.0')
    expect(sets).toContain('second component/v1.1.0')
  })

  test('leaves out a recorded release that is not tagged yet', () => {
    expect(plan({ commitOf: (tag) => (tag.endsWith('1.0.0') ? 'first' : null) })).toEqual([])
  })

  test('includes a named tag that is already published, to verify it again', () => {
    const all = Object.keys(ledger.releases).map((tag, id) => published(tag, id))
    expect(plan({ releases: all, named: 'core/v1.0.0' }).map((r) => r.tag)).toEqual(['core/v1.0.0'])
  })

  test('refuses a named tag that is malformed, missing or not recorded', () => {
    expect(() => plan({ named: 'core-1.0.0' })).toThrow('is not a release tag')
    expect(() => plan({ named: 'core/v9.0.0', commitOf: () => null })).toThrow('does not exist')
    expect(() => plan({ named: 'core/v9.0.0' })).toThrow('is not in the ledger')
  })

  test('refuses a tag with two releases', () => {
    const releases = [...FIRST, draft('core/v1.1.0', 3), draft('core/v1.1.0', 4)]
    expect(() => plan({ releases })).toThrow('core/v1.1.0 has 2 releases')
  })
})
