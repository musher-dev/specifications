import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { deskWorkSchemaPath, discoverKinds, REPO_ROOT } from '../lib/layout.ts'
import type { BehaviorCase } from './behavior.ts'

const desk = discoverKinds().find((family) => family.name === 'desk')
if (desk === undefined) throw new Error('no desk family')
const schema = JSON.parse(readFileSync(deskWorkSchemaPath(REPO_ROOT, desk.major), 'utf8')) as {
  $defs: { RefusalCode: { enum: string[] } }
}
const cases = JSON.parse(
  readFileSync(join(desk.conformanceDir, 'behavior.json'), 'utf8'),
) as BehaviorCase[]

describe('worklist refusals', () => {
  test('spec.md §13.4 lists the codes of the schema', () => {
    const table = readFileSync(desk.specPath, 'utf8').split('| Refusal | Means |')[1] ?? ''
    const rows = [...(table.split('\n\n')[0] ?? '').matchAll(/^\| `([A-Z_]+)` \|/gm)]
    expect(rows.map((row) => row[1] as string).sort()).toEqual(
      [...schema.$defs.RefusalCode.enum].sort(),
    )
  })

  test('every code has a case, and no case names another', () => {
    const pinned = new Set(
      cases.flatMap((c) => {
        const results = c.expect['/results'] as { code?: string }[] | undefined
        return (results ?? []).flatMap((result) => (result.code === undefined ? [] : [result.code]))
      }),
    )
    expect([...pinned].sort()).toEqual([...schema.$defs.RefusalCode.enum].sort())
  })
})
