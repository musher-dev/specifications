/**
 * `check:requirements` fails on a rule with no ID, and on an entry whose
 * sentence is no longer there.
 */
import { describe, expect, test } from 'bun:test'
import { checkCoverage } from './requirements.ts'

const HEAD = '## <a id="envelope"></a>2. Envelope\n\n<a id="CORE-ENV-001"></a>It MUST a.\n\n'
const check = (body: string, exemptions = '{}') =>
  checkCoverage([{ key: 'core/v2', path: 'spec.md', markdown: HEAD + body }], exemptions)
const entry = (sentence: string, fields = 'class: author-obligation, reason: untold') =>
  `{ sentence: "${sentence}", ${fields} }`

describe('checkCoverage', () => {
  test('passes when every rule has an ID', () => {
    const { problems, rules } = check('It MUST b, by CORE-ENV-001.\n')
    expect(problems).toEqual([])
    expect(rules).toBe(2)
  })

  test('fails a rule with no ID, naming where it is', () => {
    const { problems } = check('It MUST b.\n')
    expect(problems).toHaveLength(1)
    expect(problems[0]).toStartWith('spec.md:5: a rule with no requirement ID:\n      It MUST b.')
  })

  test('passes a rule that is listed with a reason, and counts it by class', () => {
    const { problems, exempt } = check('It MUST b.\n', `core/v2: [${entry('It MUST b.')}]`)
    expect(problems).toEqual([])
    expect(exempt['author-obligation']).toBe(1)
  })

  test('fails when a listed sentence is reworded: a new rule, and a stale entry', () => {
    const { problems } = check('It MUST c.\n', `core/v2: [${entry('It MUST b.')}]`)
    expect(problems).toHaveLength(2)
    expect(problems[0]).toContain('It MUST c.')
    expect(problems[1]).toContain('no longer states')
  })

  test('fails when a listed sentence is gone, or was given an ID', () => {
    for (const body of ['', '<a id="CORE-ENV-002"></a>It MUST b.\n']) {
      const { problems } = check(body, `core/v2: [${entry('It MUST b.')}]`)
      expect(problems).toHaveLength(1)
      expect(problems[0]).toContain('no longer states')
    }
  })

  test('needs an entry for each time the same words are written', () => {
    const { problems } = check('It MUST b.\n\nIt MUST b.\n', `core/v2: [${entry('It MUST b.')}]`)
    expect(problems).toHaveLength(1)
  })

  test('holds a restated rule to an ID that exists', () => {
    const restated = (target: string) =>
      check(
        'It MUST b.\n',
        `core/v2: [${entry('It MUST b.', `class: restated, reason: same, restates: ["${target}"]`)}]`,
      ).problems
    expect(restated('CORE-ENV-001')).toEqual([])
    expect(restated('CORE-ENV-404')).toHaveLength(1)
    expect(restated('core/v2#envelope')).toHaveLength(1)
  })

  test('refuses an entry with no reason, an unknown class, or no target to restate', () => {
    for (const fields of [
      'class: author-obligation',
      'class: missing-id, reason: a gap',
      'class: restated, reason: same',
    ])
      expect(check('', `core/v2: [${entry('It MUST b.', fields)}]`).problems).toHaveLength(1)
  })

  test('refuses a family version that does not exist', () => {
    expect(check('', `core/v9: [${entry('It MUST b.')}]`).problems).toHaveLength(1)
  })
})
