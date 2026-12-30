/**
 * The matrix states core's requirements before any family's, because every
 * family applies them.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { dirname } from 'node:path'
import { UNPINNED } from '../conformance/exemptions.ts'
import { CORE_FAMILY, familyPaths, repoLink, TRACEABILITY_FILE } from '../lib/layout.ts'
import { FixtureRepo } from '../testing/fixture.ts'
import { buildMatrix, clauseTitle, exclusionCell } from './traceability.ts'

let repo: FixtureRepo | null = null

afterEach(() => {
  repo?.cleanup()
  repo = null
})

describe('buildMatrix', () => {
  test('puts a core section first, then each kind family in name order', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.writeSpec(
      'blueprint',
      'v1',
      '## <a id="identity"></a>3. Identity\n\n<a id="BP-ID-003"></a>rule\n',
    )
    fx.writeFamilySkeleton('blueprint', 'v1')
    fx.writeSpec(
      CORE_FAMILY,
      'v1',
      '## <a id="envelope"></a>2. Document envelope\n\n<a id="CORE-ENV-001"></a>rule\n',
    )
    fx.writeCoreSkeleton('v1')

    const matrix = buildMatrix(fx.root)
    const core = matrix.indexOf('## core/v1')
    const blueprint = matrix.indexOf('## blueprint/v1')
    expect(core).toBeGreaterThan(-1)
    expect(blueprint).toBeGreaterThan(core)
    expect(matrix).toContain('(../specifications/core/spec.md#CORE-ENV-001)')
    expect(matrix).toContain('2 requirement(s)')
  })

  test('has no core section when no core family exists', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.writeSpec(
      'listing',
      'v1',
      '## <a id="identity"></a>3. Identity\n\n<a id="LIST-ID-003"></a>rule\n',
    )
    expect(buildMatrix(fx.root)).not.toContain('## core/')
  })

  test('renders a heading with several anchors as plain text', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.writeSpec(
      'component',
      'v1',
      '## <a id="workload"></a><a id="type"></a>5. The shape\n\n<a id="COMP-TYPE-001"></a>rule\n',
    )
    const matrix = buildMatrix(fx.root)
    const spec = repoLink(dirname(TRACEABILITY_FILE), familyPaths('component', 'v1', fx.root).spec)
    expect(matrix).toContain(`[§The shape](${spec}#workload)`)
    expect(matrix).not.toContain('<a id="type">')
  })
})

describe('a requirement no case pins', () => {
  test('shows its written exclusion reason, and a dash only without one', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.writeSpec(
      'blueprint',
      'v2',
      '## <a id="hosts"></a>4. Hosts\n\n<a id="BP-HOST-001"></a>rule\n\n' +
        '<a id="BP-HOST-999"></a>rule\n',
    )
    const rows = buildMatrix(fx.root).split('\n')
    const row = (id: string) => rows.find((line) => line.startsWith(`| [\`${id}\``))
    expect(row('BP-HOST-001')).toEndWith(`| **No case.** ${UNPINNED.get('BP-HOST-001')} |`)
    expect(row('BP-HOST-999')).toEndWith('| — |')
  })

  test('escapes a pipe, which would end the cell', () => {
    expect(exclusionCell('either a | b')).toBe('**No case.** either a \\| b')
  })
})

describe('clauseTitle', () => {
  test('leaves a plain title alone', () => {
    expect(clauseTitle('Document envelope')).toBe('Document envelope')
  })

  test('drops trailing anchors and the number behind them', () => {
    expect(clauseTitle('<a id="type"></a>5. The shape')).toBe('The shape')
    expect(clauseTitle('<a id="a"></a><a id="b"></a>5.1 Recipients')).toBe('Recipients')
  })

  test('keeps a number that is part of the title', () => {
    expect(clauseTitle('Version 2 names')).toBe('Version 2 names')
  })
})
