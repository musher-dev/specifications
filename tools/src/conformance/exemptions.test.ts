import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { discoverFamilies, REPO_ROOT } from '../lib/layout.ts'
import { readOutline } from '../lib/outline.ts'
import { citations } from '../render/traceability.ts'
import { exclusionOf, isExcluded, UNPINNED, UNPINNED_UNTIL } from './exemptions.ts'

const DAY = 24 * 60 * 60 * 1000
const [gapId, gap] = [...UNPINNED_UNTIL][0] ?? []

describe('the requirements without a case', () => {
  const excluded = [...UNPINNED.keys(), ...UNPINNED_UNTIL.keys()]

  test('are each declared by a specification, and cited by no case', () => {
    const declared = new Set(
      discoverFamilies(REPO_ROOT).flatMap((family) => [
        ...readOutline(readFileSync(family.specPath, 'utf8')).requirements.keys(),
      ]),
    )
    const cited = citations(REPO_ROOT)
    expect(excluded.filter((id) => !declared.has(id))).toEqual([])
    expect(excluded.filter((id) => cited.has(id))).toEqual([])
  })

  test('are each in one list only', () => {
    expect(new Set(excluded).size).toBe(excluded.length)
  })

  test('expire within 180 days when they are a gap', () => {
    const latest = new Date(Date.now() + 180 * DAY).toISOString().slice(0, 10)
    for (const [id, { expires }] of UNPINNED_UNTIL) {
      expect(expires, id).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(expires <= latest, `${id} expires on ${expires}, after ${latest}`).toBe(true)
    }
  })
})

describe('an exemption that expires', () => {
  test('holds on its last day and not on the next', () => {
    if (gapId === undefined || gap === undefined) return
    const next = new Date(Date.parse(gap.expires) + DAY).toISOString().slice(0, 10)
    expect(isExcluded(gapId, gap.expires)).toBe(true)
    expect(isExcluded(gapId, next)).toBe(false)
    expect(exclusionOf(gapId)).toEndWith(`Until ${gap.expires}, tracked in #${gap.issue}`)
  })

  test('leaves one that cannot end alone', () => {
    const id = [...UNPINNED.keys()][0] as string
    expect(isExcluded(id, '9999-12-31')).toBe(true)
    expect(isExcluded('CORE-NONE-001', '2000-01-01')).toBe(false)
  })
})
