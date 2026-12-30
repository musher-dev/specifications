/**
 * Every family is in each list of families that is kept by hand.
 *
 * Adding a family means adding it to every list below, and none of them fails
 * by itself when it is missed: a family release-please does not know is never
 * released, one the notice workflow does not know is never announced, and one a
 * page does not name is never found. A list that is generated, or that
 * something already fails on, is not here: the commit scopes, for one, refuse
 * the first commit that names a new family.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import {
  discoverFamilies,
  type Family,
  familyPaths,
  inRepo,
  OUTPUTS_DECLARATION_FILE,
  RELEASE_PLEASE_CONFIG_FILE,
  RELEASE_PLEASE_MANIFEST_FILE,
  REPO_ROOT,
  SPECIFICATIONS_ROOT,
} from '../../tools/src/lib/layout.ts'
import { FixtureRepo } from '../../tools/src/testing/fixture.ts'

interface FamilyList {
  readonly file: string
  /** Which list in the file. */
  readonly list: string
  /** Leaves out core, which has no `kind`, no schema and no document to edit. */
  readonly kindsOnly?: true
  /** The entries the list must hold for a family. */
  readonly needs: (family: Family) => readonly string[]
  /** The entries the list holds. */
  readonly holds: (text: string) => readonly string[]
}

const byName = (family: Family): string[] => [family.name]
const byDirectory = (family: Family): string[] => [
  familyPaths(family.name, family.major).manifestKey,
]
const bySchemaUrl = (family: Family): string[] => [family.bundleUrl]

/** The first group of every match. */
function every(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].map((match) => match[1] as string)
}

/** The part of a file that holds a list. A list that moved is an error, not an empty list. */
function part(text: string, pattern: RegExp): string {
  const found = pattern.exec(text)?.[1]
  if (found === undefined) throw new Error(`no list matches ${pattern}`)
  return found
}

/** The keys of an object literal in a TypeScript source. */
function keysOf(text: string, constant: string): string[] {
  const literal = part(text, new RegExp(`const ${constant}\\b[^{]*\\{([^}]*)\\}`))
  return every(literal, /^\s+'?([a-z-]+)'?:/gm)
}

const CODE_NAME = /`([a-z-]+)`/g

const LISTS: readonly FamilyList[] = [
  {
    file: RELEASE_PLEASE_CONFIG_FILE,
    list: 'packages',
    needs: byDirectory,
    holds: (text) => Object.keys(JSON.parse(text).packages),
  },
  {
    file: RELEASE_PLEASE_MANIFEST_FILE,
    list: 'the versions',
    needs: byDirectory,
    holds: (text) => Object.keys(JSON.parse(text)),
  },
  {
    file: '.github/workflows/notify-release.yml',
    list: 'the release tag pattern',
    needs: byName,
    holds: (text) => part(text, /=~ \^\(([a-z|-]+)\)\/v/).split('|'),
  },
  {
    file: OUTPUTS_DECLARATION_FILE,
    list: 'outputs and interfaces',
    needs: ({ name, role }) => [
      `${name}-release`,
      `${name}-registry`,
      `${name}-prose`,
      ...(role === 'kind' ? [`${name}-schema`] : []),
    ],
    holds: (text) => {
      const declared = Bun.TOML.parse(text) as Record<'outputs' | 'interfaces', { id: string }[]>
      return [...declared.outputs, ...declared.interfaces].map(({ id }) => id)
    },
  },
  {
    file: 'README.md',
    list: 'what <family> stands for, under "Produces"',
    needs: byName,
    holds: (text) => every(part(text, /^## Produces\n([^|]*)/m), CODE_NAME),
  },
  {
    file: `${SPECIFICATIONS_ROOT}/README.md`,
    list: 'the kind families',
    kindsOnly: true,
    needs: byName,
    holds: (text) => every(part(text, /^<a id="kind-family">(.*?)\n\n/ms), CODE_NAME),
  },
  {
    file: `${SPECIFICATIONS_ROOT}/README.md`,
    list: 'the table of families',
    needs: byName,
    holds: (text) => every(text, /^\| \[([a-z-]+)\]\((?:families\/)?\1\/spec\.md\) \|/gm),
  },
  {
    file: 'docs/using-schemas.md',
    list: 'the modeline of each family',
    kindsOnly: true,
    needs: bySchemaUrl,
    holds: (text) => every(text, /^\| [a-z-]+ \| `# yaml-language-server: \$schema=(\S+)` \|$/gm),
  },
  {
    file: 'docs/using-schemas.md',
    list: 'the VS Code settings',
    kindsOnly: true,
    needs: bySchemaUrl,
    holds: (text) => Object.keys(JSON.parse(part(text, /^```json\n(.*?)^```/ms))['yaml.schemas']),
  },
  {
    file: 'tools/src/publication/catalog.ts',
    list: 'DESCRIPTION',
    kindsOnly: true,
    needs: byName,
    holds: (text) => keysOf(text, 'DESCRIPTION'),
  },
  {
    file: 'tools/src/publication/catalog.ts',
    list: 'TITLE',
    kindsOnly: true,
    needs: byName,
    holds: (text) => keysOf(text, 'TITLE'),
  },
  {
    file: 'tools/src/publication/site.ts',
    list: 'FAMILY_PURPOSE',
    needs: byName,
    holds: (text) => keysOf(text, 'FAMILY_PURPOSE'),
  },
  {
    file: 'tools/src/publication/site.ts',
    list: 'the order of the index',
    needs: byName,
    holds: (text) => every(part(text, /const order = \[([^\]]*)\]/), /'([a-z-]+)'/g),
  },
  {
    file: 'tools/src/render/terminology.ts',
    list: 'the sources it links',
    needs: byName,
    holds: (text) => part(text, /\^\(([a-z|-]+)\) \(v/).split('|'),
  },
]

/** One message per entry a list lacks. */
function missingEntries(repoRoot: string): string[] {
  const families = discoverFamilies(repoRoot)
  return LISTS.flatMap(({ file, list, kindsOnly, needs, holds }) => {
    const held = new Set(holds(readFileSync(inRepo(repoRoot, file), 'utf8')))
    return families
      .filter((family) => kindsOnly !== true || family.role === 'kind')
      .flatMap(needs)
      .filter((entry) => !held.has(entry))
      .map((entry) => `${file}: ${list}: ${entry} is missing`)
  })
}

let repo: FixtureRepo | null = null

afterEach(() => {
  repo?.cleanup()
  repo = null
})

/** This repository's families and its lists, as they are. */
function copy(): FixtureRepo {
  const fx = new FixtureRepo()
  repo = fx
  for (const { name, major } of discoverFamilies()) fx.writeFamilySkeleton(name, major)
  for (const { file } of LISTS) fx.writeFile(file, readFileSync(inRepo(REPO_ROOT, file), 'utf8'))
  return fx
}

describe('the hand-kept lists of families', () => {
  test('hold every family', () => {
    expect(missingEntries(REPO_ROOT)).toEqual([])
  })

  test('each lack a family nobody added to them', () => {
    const fx = copy()
    expect(missingEntries(fx.root)).toEqual([])

    fx.writeFamilySkeleton('invented', 'v2')
    const missing = missingEntries(fx.root)
    for (const { file, list } of LISTS) {
      const reported = missing.filter((message) => message.startsWith(`${file}: ${list}: `))
      expect(reported.length, `${file}: ${list}`).toBeGreaterThan(0)
    }
    expect(missing.filter((message) => !message.includes('invented'))).toEqual([])
  })

  test('are an error when they cannot be found, never empty', () => {
    const fx = copy()
    fx.writeFile('README.md', '# No list\n')
    expect(() => missingEntries(fx.root)).toThrow('no list matches')
  })
})
