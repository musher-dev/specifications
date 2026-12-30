import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { discoverFamilies, REPO_ROOT } from '../../tools/src/lib/layout.ts'
import { readOutline } from '../../tools/src/lib/outline.ts'

/** `DESK-CHANNEL`, of `DESK-CHANNEL-001`. */
const prefixOf = (id: string): string => id.slice(0, id.lastIndexOf('-'))

/** The first cell of each row under "Requirement IDs" in a family's README. */
const listed = (readme: string): string[] =>
  [...readme.matchAll(/^\| `([A-Z]+-[A-Z0-9]+)` \|/gm)].map((row) => row[1] as string)

test("a family's README lists every requirement prefix its spec.md declares, and no other", () => {
  for (const family of discoverFamilies(REPO_ROOT)) {
    const spec = readFileSync(family.specPath, 'utf8')
    const readme = readFileSync(join(dirname(family.specPath), 'README.md'), 'utf8')
    const declared = new Set([...readOutline(spec).requirements.keys()].map(prefixOf))
    expect(listed(readme).toSorted(), family.name).toEqual([...declared].toSorted())
  }
})
