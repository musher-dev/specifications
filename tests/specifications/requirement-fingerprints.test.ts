/**
 * `check:requirements:text` fails on a reworded requirement and names its
 * cases, and nothing but the accept command clears it.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { inRepo, REPO_ROOT } from '../../tools/src/lib/layout.ts'
import { accept, changedRequirements } from './requirement-fingerprints.ts'
import { readDeclarations } from './requirement-text.ts'

const declare = (rule: string) =>
  readDeclarations(`<a id="CORE-ENV-001"></a>${rule}\n\n<a id="CORE-ENV-002"></a>Other.`, 'spec.md')
const IDS = ['CORE-ENV-001', 'CORE-ENV-002']
const accepted = JSON.parse(accept(IDS, declare('It MUST be v2.'), {}))
const cited = new Map([
  ['CORE-ENV-001', [{ family: 'listing', major: 'v2', path: 'structural/021-missing' }]],
])

describe('changedRequirements', () => {
  test('passes on the text that was accepted', () => {
    expect(changedRequirements(declare('It MUST be\nv2.'), accepted, cited)).toEqual([])
  })

  test('fails a rewording, naming the case to read and the command that accepts it', () => {
    const problems = changedRequirements(declare('It MUST be v3.'), accepted, cited)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('CORE-ENV-001 was reworded')
    expect(problems[0]).toContain('listing/conformance/structural/021-missing')
    expect(problems[0]).toContain('task requirements:accept -- CORE-ENV-001')
  })

  test('shows the written exclusion of a requirement no case pins', () => {
    const [problem] = changedRequirements(
      readDeclarations('<a id="COMP-VOL-002"></a>It MUST b.', 'spec.md'),
      { 'COMP-VOL-002': 'sha256:0' },
      new Map(),
    )
    expect(problem).toContain('No case pins it. Check that its reason in exemptions.ts still holds')
  })

  test('fails a new requirement, and one that is gone', () => {
    const { 'CORE-ENV-002': kept, ...rest } = accepted
    expect(changedRequirements(declare('It MUST be v2.'), rest, cited)[0]).toContain(
      'have no accepted text',
    )
    expect(
      changedRequirements(declare('It MUST be v2.'), { ...accepted, 'CORE-ENV-003': kept }, cited),
    ).toHaveLength(1)
  })
})

describe('accept', () => {
  test('takes the text of the IDs named, and of no other', () => {
    const both = declare('It MUST be v3.')
    const next = JSON.parse(accept(['CORE-ENV-002'], both, accepted))
    expect(next).toEqual(accepted)
    expect(changedRequirements(both, next, cited)).toHaveLength(1)
    const reviewed = JSON.parse(accept(['CORE-ENV-001'], both, accepted))
    expect(changedRequirements(both, reviewed, cited)).toEqual([])
  })

  test('drops an ID that is gone, and refuses none or an unknown one', () => {
    const declared = declare('It MUST be v2.')
    const stale = { ...accepted, 'CORE-ENV-003': 'sha256:0' }
    expect(JSON.parse(accept(['CORE-ENV-003'], declared, stale))).toEqual(accepted)
    expect(() => accept([], declared, accepted)).toThrow('Name the requirements')
    expect(() => accept(['CORE-ENV-404'], declared, accepted)).toThrow('declared by no spec.md')
  })

  test('is never run by `task docs`, which would accept a rewording unread', () => {
    const docs = readFileSync(inRepo(REPO_ROOT, 'taskfiles/docs.Taskfile.yml'), 'utf8')
    expect(docs).toContain('render/traceability.ts')
    expect(docs).not.toContain('requirement-fingerprints')
    expect(docs).not.toContain('requirements:accept')
  })
})
