/**
 * The section a requirement is declared under, and the sections enclosing it.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { inRepo, REPO_ROOT, registrySchemaDir } from './layout.ts'
import { enclosingSections, REQUIREMENT_ID, readOutline } from './outline.ts'

const SOURCE = [
  '<a id="CORE-TOP-001"></a>before any heading',
  '## <a id="scope"></a>1. Scope',
  '### <a id="bindings"></a>1.1 Bindings',
  '## <a id="validation-layers"></a>6. Validation layers',
  '<a id="CORE-VAL-001"></a>under the top-level section',
  '### <a id="yaml-profile"></a>6.1 The Musher YAML profile',
  '| <a id="CORE-YAML-001"></a>`CORE-YAML-001` | rule |',
  '### <a id="format-policy"></a>6.2 The `format` keyword',
  '<a id="CORE-FMT-001"></a>rule',
].join('\n')

describe('enclosingSections', () => {
  const outline = readOutline(SOURCE)

  test('lists the declaring section, then each parent', () => {
    expect(enclosingSections(outline, 'CORE-YAML-001')).toEqual([
      'yaml-profile',
      'validation-layers',
    ])
  })

  test('does not treat a preceding sibling as a parent', () => {
    expect(enclosingSections(outline, 'CORE-FMT-001')).toEqual([
      'format-policy',
      'validation-layers',
    ])
  })

  test('a requirement under a top-level section has only that section', () => {
    expect(enclosingSections(outline, 'CORE-VAL-001')).toEqual(['validation-layers'])
  })

  test('is empty for an undeclared ID or one before the first heading', () => {
    expect(enclosingSections(outline, 'CORE-NONE-001')).toEqual([])
    expect(enclosingSections(outline, 'CORE-TOP-001')).toEqual([])
  })
})

describe('a requirement ID', () => {
  // COMPUTER- is the first prefix of more than six letters (docs/adr/0085 §2).
  // The released schemas spell the grammar too, and each may only widen it.
  const patterns = ['requirements', 'diagnostics'].map((name) => {
    const path = inRepo(REPO_ROOT, `${registrySchemaDir('v2')}/${name}.schema.json`)
    const pattern = /"pattern": "(\^\[A-Z\]\{2,6\}-[^"]*)"/.exec(readFileSync(path, 'utf8'))?.[1]
    return new RegExp(pattern ?? '(?!)')
  })

  test.each(['BP-REF-003', 'COMPUTER-SRC-001', 'COMPUTER-COMPUTE-002'])('may be %s', (id) => {
    expect(REQUIREMENT_ID.test(id)).toBe(true)
    for (const pattern of patterns) expect(pattern.test(id)).toBe(true)
    expect([...readOutline(`<a id="${id}"></a>rule`).requirements.keys()]).toEqual([id])
  })

  test.each(['COMPUTER-TEMPLATE-SRC-001', 'COMPUTER_TEMPLATE-SRC-001', 'C-SRC-001'])(
    'is not %s',
    (id) => {
      expect(REQUIREMENT_ID.test(id)).toBe(false)
      for (const pattern of patterns) expect(pattern.test(id)).toBe(false)
    },
  )
})

describe('readOutline', () => {
  test('a heading with several anchors keeps its number and a clean title', () => {
    const outline = readOutline('## <a id="coverage"></a><a id="merge"></a>5.1 Recipients')
    expect(outline.sections).toEqual([
      { id: 'coverage', number: '5.1', title: 'Recipients', level: 2 },
    ])
    expect(outline.byNumber.get('5.1')).toBe('coverage')
  })
})
