/**
 * The ledger's shape (docs/adr/0023 §3, docs/adr/0091 §3), its one invariant,
 * that nothing already recorded may ever change, and the view its readers share.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CORE_FAMILY,
  Failures,
  familyPaths,
  type Json,
  LEDGER_FILE,
  REPO_ROOT,
} from '../lib/layout.ts'
import { FixtureRepo } from '../testing/fixture.ts'
import {
  assertAppendOnly,
  EMPTY_LEDGER,
  type Ledger,
  ledgerAtRef,
  type Pack,
  type PackedSpecification,
  parseLedger,
  readLedger,
  serializeLedger,
  taggedEntries,
  validateLedger,
} from './ledger.ts'

const COMPONENT = familyPaths('component', 'v1')
const CORE = familyPaths(CORE_FAMILY, 'v1')
const TREE = 'a'.repeat(40)
const SHA = 'b'.repeat(64)

const kindEntry = {
  path: COMPONENT.dir,
  tree: TREE,
  bundleSha256: SHA,
  requires: { core: '1.0.0' },
}
const coreEntry = { path: CORE.dir, tree: TREE, bundleSha256: null }

/** One specification of a pack, at major 2 and changed in the first pack unless said otherwise. */
function packed(name: string, fields: Partial<PackedSpecification> = {}): PackedSpecification {
  return {
    path: familyPaths(name, 'v2').dir,
    tree: TREE,
    bundleSha256: name === CORE_FAMILY ? null : SHA,
    major: 'v2',
    changedIn: '2.20.0',
    ...(name === CORE_FAMILY ? {} : { applies: { core: 'v2' } }),
    ...fields,
  }
}

const RELEASES = { 'component/v1.0.0': kindEntry, 'core/v1.0.0': coreEntry }
const FIRST_PACK: Pack = {
  agent: packed('agent', { applies: { component: 'v2', core: 'v2' } }),
  component: packed('component'),
  core: packed(CORE_FAMILY),
}
/** Only agent changed, and to a new major: the pack is 3.0.0 and the others stay at `v2`. */
const SECOND_PACK: Pack = {
  ...FIRST_PACK,
  agent: packed('agent', {
    applies: { component: 'v2', core: 'v2' },
    bundleSha256: 'd'.repeat(64),
    changedIn: '3.0.0',
    major: 'v3',
    tree: 'c'.repeat(40),
  }),
}
const PACKED = {
  version: 3,
  releases: RELEASES,
  packs: { 'v2.20.0': FIRST_PACK, 'v3.0.0': SECOND_PACK },
} as const satisfies Ledger

let repo: FixtureRepo | null = null

afterEach(() => {
  repo?.cleanup()
  repo = null
})

function problems(doc: Json): string[] {
  const failures = new Failures()
  validateLedger(doc, failures)
  return [...failures.messages]
}

function appendOnly(base: Ledger, head: Ledger): string[] {
  const failures = new Failures()
  assertAppendOnly(base, head, failures)
  return [...failures.messages]
}

describe('validateLedger', () => {
  test('accepts a kind family entry and a core entry', () => {
    expect(
      problems({
        version: 2,
        releases: { 'component/v1.0.0': kindEntry, 'core/v1.0.0': coreEntry },
      }),
    ).toEqual([])
  })

  test('bundleSha256 is null if and only if the family is core', () => {
    expect(
      problems({ version: 2, releases: { 'core/v1.0.0': { ...coreEntry, bundleSha256: SHA } } }),
    ).toEqual([expect.stringContaining('"bundleSha256" must be null')])
    expect(
      problems({
        version: 2,
        releases: { 'component/v1.0.0': { ...kindEntry, bundleSha256: null } },
      }),
    ).toEqual([expect.stringContaining('must be a sha256 hex digest')])
  })

  test('requires is present if and only if the family is not core', () => {
    expect(
      problems({
        version: 2,
        releases: { 'core/v1.0.0': { ...coreEntry, requires: { core: '1.0.0' } } },
      }),
    ).toEqual([expect.stringContaining('"requires" must be absent')])

    const { requires: _, ...withoutRequires } = kindEntry
    expect(problems({ version: 2, releases: { 'component/v1.0.0': withoutRequires } })).toEqual([
      expect.stringContaining('must record "requires"'),
    ])
    expect(
      problems({
        version: 2,
        releases: { 'component/v1.0.0': { ...kindEntry, requires: { core: '1.0' } } },
      }),
    ).toEqual([expect.stringContaining('exact X.Y.Z')])
    expect(
      problems({
        version: 2,
        releases: {
          'component/v1.0.0': { ...kindEntry, requires: { core: '1.0.0', listing: '1.0.0' } },
        },
      }),
    ).toEqual([])
  })

  test('rejects a non-tag key, an unknown field, a bad tree, and a path that escapes', () => {
    expect(problems({ version: 2, releases: { 'component-1.0.0': kindEntry } })[0]).toContain(
      'not a release tag',
    )
    expect(
      problems({ version: 2, releases: { 'component/v1.0.0': { ...kindEntry, sha: SHA } } }),
    ).toEqual([expect.stringContaining('unknown field "sha"')])
    expect(
      problems({ version: 2, releases: { 'component/v1.0.0': { ...kindEntry, tree: 'HEAD' } } }),
    ).toEqual([expect.stringContaining('git tree id')])
    for (const path of ['../component', '/specifications/component/v1', 'a/./b', '']) {
      expect(
        problems({ version: 2, releases: { 'component/v1.0.0': { ...kindEntry, path } } }),
      ).toEqual([expect.stringContaining('repo-relative directory')])
    }
  })

  test('a version 1 ledger is not a head ledger', () => {
    expect(problems({ version: 1, releases: {} })).toEqual([
      expect.stringContaining('"version" must be 2'),
    ])
  })
})

describe('validateLedger, on packs', () => {
  const withPacks = (packs: unknown): string[] =>
    problems({ version: 3, releases: RELEASES, packs } as Json)
  /** The problems of the first pack alone, with one specification of it changed. */
  const withChange = (name: string, change: object): string[] =>
    withPacks({ 'v2.20.0': { ...FIRST_PACK, [name]: { ...FIRST_PACK[name], ...change } } })

  test('accepts old releases beside packs, one of them at a major its families are not', () => {
    expect(problems(PACKED as unknown as Json)).toEqual([])
  })

  test('packs belong to version 3, which needs one', () => {
    expect(problems({ ...PACKED, version: 2 } as unknown as Json)).toEqual([
      expect.stringContaining('unknown key "packs"'),
    ])
    for (const packs of [undefined, {}, []]) {
      expect(withPacks(packs)).toEqual([expect.stringContaining('must record "packs"')])
    }
    expect(problems({ ...PACKED, bundles: {} } as unknown as Json)).toEqual([
      expect.stringContaining('unknown key "bundles"'),
    ])
  })

  test('rejects a tag of another form, a pack without core, and what is not an object', () => {
    for (const tag of ['2.20.0', 'v2.20', 'core/v2.20.0']) {
      expect(withPacks({ 'v2.20.0': FIRST_PACK, [tag]: FIRST_PACK })).toEqual([
        expect.stringContaining(`packs/${tag}: not a pack tag`),
      ])
    }
    const { core: _, ...withoutCore } = FIRST_PACK
    expect(withPacks({ 'v2.20.0': withoutCore })).toEqual([
      expect.stringContaining('packs/v2.20.0: a pack must hold core'),
    ])
    expect(withPacks({ 'v2.20.0': null })).toEqual([expect.stringContaining('must be an object')])
    expect(withPacks({ 'v2.20.0': { ...FIRST_PACK, desk: 'v2' } })).toEqual([
      expect.stringContaining('packs/v2.20.0/desk: must be an object'),
    ])
    expect(withPacks({ 'v2.20.0': { ...FIRST_PACK, Desk: packed('desk') } })).toEqual([
      expect.stringContaining('not the name of a specification'),
    ])
  })

  test('holds each field of a specification to its form', () => {
    for (const [name, change, problem] of [
      ['agent', { requires: { core: '2.20.0' } }, 'unknown field "requires"'],
      ['agent', { path: '../agent' }, 'repo-relative directory'],
      ['agent', { tree: 'HEAD' }, 'git tree id'],
      ['agent', { bundleSha256: null }, 'must be a sha256 hex digest'],
      ['core', { bundleSha256: SHA }, '"bundleSha256" must be null'],
      ['agent', { major: 2 }, '"major" must be a major version'],
      ['agent', { major: '2.20.0' }, '"major" must be a major version'],
      ['agent', { changedIn: 'v2.20.0' }, 'exact X.Y.Z version of a pack'],
      ['core', { applies: {} }, '"applies" must be absent'],
      ['agent', { applies: undefined }, 'must record "applies"'],
      ['agent', { applies: { component: 'v2' } }, 'must record "applies"'],
    ] as const) {
      expect(withChange(name, change)).toEqual([expect.stringContaining(problem)])
    }
  })

  test('changedIn names a recorded pack that holds the family, and no later one', () => {
    expect(withChange('agent', { changedIn: '2.19.0' })).toEqual([
      expect.stringContaining('names 2.19.0, and no such pack holds agent'),
    ])
    const { agent: _, ...withoutAgent } = FIRST_PACK
    const later = { ...SECOND_PACK, agent: { ...SECOND_PACK.agent, changedIn: '2.20.0' } }
    expect(withPacks({ 'v2.20.0': withoutAgent, 'v3.0.0': later })).toEqual([
      expect.stringContaining('packs/v3.0.0/agent: "changedIn" names 2.20.0, and no such pack'),
    ])
    const early = { ...FIRST_PACK, component: packed('component', { changedIn: '3.0.0' }) }
    expect(withPacks({ 'v2.20.0': early, 'v3.0.0': SECOND_PACK })).toEqual([
      expect.stringContaining('packs/v2.20.0/component: "changedIn" names 3.0.0, which is later'),
    ])
  })

  test('an applied specification is another one in the pack, at the major it has there', () => {
    expect(withChange('agent', { applies: { core: 'v2', listing: 'v2' } })).toEqual([
      expect.stringContaining('names listing, which is not in this pack'),
    ])
    expect(withChange('agent', { applies: { core: 'v2', agent: 'v2' } })).toEqual([
      expect.stringContaining('names the family itself'),
    ])
    for (const major of ['v3', 2]) {
      expect(withChange('agent', { applies: { core: major } })).toEqual([
        expect.stringContaining(
          `has core at ${JSON.stringify(major)}, but this pack holds it at v2`,
        ),
      ])
    }
  })
})

describe('serializeLedger', () => {
  test('is canonical: sorted tags and fields, and no requires on core', () => {
    const ledger: Ledger = {
      version: 2,
      releases: { 'core/v1.0.0': coreEntry, 'component/v1.0.0': kindEntry },
    }
    const text = serializeLedger(ledger)
    expect(text).toBe(
      `${JSON.stringify(
        {
          releases: {
            'component/v1.0.0': {
              bundleSha256: SHA,
              path: COMPONENT.dir,
              requires: { core: '1.0.0' },
              tree: TREE,
            },
            'core/v1.0.0': { bundleSha256: null, path: CORE.dir, tree: TREE },
          },
          version: 2,
        },
        null,
        2,
      )}\n`,
    )
    expect(parseLedger(text)).toEqual(ledger)
    expect(serializeLedger(EMPTY_LEDGER)).toBe('{\n  "releases": {},\n  "version": 2\n}\n')
  })

  test('is version 3 once a pack is recorded, and only then', () => {
    const { 'v2.20.0': first, 'v3.0.0': second } = PACKED.packs
    const text = serializeLedger({ ...PACKED, packs: { 'v3.0.0': second, 'v2.20.0': first } })
    expect(parseLedger(text)).toEqual(PACKED)
    expect(text).toBe(serializeLedger(PACKED))
    const doc = JSON.parse(text)
    expect(Object.keys(doc)).toEqual(['packs', 'releases', 'version'])
    expect(Object.keys(doc.packs)).toEqual(['v2.20.0', 'v3.0.0'])
    expect(Object.keys(doc.packs['v2.20.0'])).toEqual(['agent', 'component', 'core'])
    expect(Object.keys(doc.packs['v2.20.0'].agent)).toEqual([
      'applies',
      'bundleSha256',
      'changedIn',
      'major',
      'path',
      'tree',
    ])
    expect(serializeLedger({ version: 3, releases: RELEASES, packs: {} })).toBe(
      serializeLedger({ version: 2, releases: RELEASES }),
    )
  })

  test('leaves the ledger of this repository byte for byte as it is', () => {
    const text = readFileSync(join(REPO_ROOT, LEDGER_FILE), 'utf8')
    expect(serializeLedger(parseLedger(text))).toBe(text)
  })
})

describe('assertAppendOnly', () => {
  const base: Ledger = { version: 2, releases: { 'component/v1.0.0': kindEntry } }

  test('accepts an addition', () => {
    expect(
      appendOnly(base, { version: 2, releases: { ...base.releases, 'core/v1.0.0': coreEntry } }),
    ).toEqual([])
  })

  test('rejects a removal', () => {
    expect(appendOnly(base, EMPTY_LEDGER)[0]).toContain('cannot be unpublished')
  })

  test('rejects a change to any recorded field, requires included', () => {
    for (const changed of [
      { ...kindEntry, tree: 'c'.repeat(40) },
      { ...kindEntry, bundleSha256: 'c'.repeat(64) },
      { ...kindEntry, path: familyPaths('blueprint', 'v1').dir },
      { ...kindEntry, requires: { core: '1.0.1' } },
    ]) {
      expect(
        appendOnly(base, { version: 2, releases: { 'component/v1.0.0': changed } })[0],
      ).toContain('is immutable')
    }
  })

  const { 'v2.20.0': first } = PACKED.packs
  const onePack: Ledger = { ...PACKED, packs: { 'v2.20.0': first } }

  test('accepts the first pack, and the next', () => {
    expect(appendOnly({ version: 2, releases: RELEASES }, onePack)).toEqual([])
    expect(appendOnly(onePack, PACKED)).toEqual([])
  })

  test('rejects a pack removed, and so version 2 after version 3', () => {
    expect(appendOnly(PACKED, onePack)).toEqual([expect.stringContaining('v3.0.0 was removed')])
    expect(appendOnly(onePack, { version: 2, releases: RELEASES })).toEqual([
      expect.stringContaining('v2.20.0 was removed'),
    ])
  })

  test('rejects a pack modified: a field, or a specification more or fewer', () => {
    const { agent: _, ...withoutAgent } = first
    for (const changed of [
      { ...first, agent: { ...first.agent, tree: 'c'.repeat(40) } as PackedSpecification },
      { ...first, desk: packed('desk') },
      withoutAgent,
    ]) {
      expect(appendOnly(onePack, { ...PACKED, packs: { 'v2.20.0': changed } })).toEqual([
        expect.stringContaining('v2.20.0 was modified'),
      ])
    }
  })

  test('freezes the releases of one family from the first pack on', () => {
    const releases = { ...RELEASES, 'core/v1.1.0': coreEntry }
    const added = [expect.stringContaining('core/v1.1.0 was added beside a pack')]
    expect(appendOnly(onePack, { ...onePack, releases })).toEqual(added)
    expect(appendOnly({ version: 2, releases: RELEASES }, { ...onePack, releases })).toEqual(added)
    const { 'core/v1.0.0': _, ...fewer } = RELEASES
    expect(appendOnly(onePack, { ...onePack, releases: fewer })).toEqual([
      expect.stringContaining('core/v1.0.0 was removed'),
    ])
  })
})

describe('taggedEntries', () => {
  test('gives one view of each specification, for a release and for a pack', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.commit('docs: start')
    for (const tag of ['core/v1.0.0', 'component/v1.0.0', 'v2.20.0', 'v3.0.0']) fx.tag(tag)
    const found = taggedEntries(fx.root, PACKED)

    expect(found.map(({ release }) => Object.values(release).join(' ')).sort()).toEqual([
      'component/v1.0.0 component v1 1.0.0',
      'core/v1.0.0 core v1 1.0.0',
      'v2.20.0 agent v2 2.20.0',
      'v2.20.0 component v2 2.20.0',
      'v2.20.0 core v2 2.20.0',
      // The pack's major is 3, and only agent's is.
      'v3.0.0 agent v3 3.0.0',
      'v3.0.0 component v2 3.0.0',
      'v3.0.0 core v2 3.0.0',
    ])
    // By family, and each oldest first, whichever way it was tagged.
    expect(found.map(({ release }) => `${release.family} ${release.version}`)).toEqual([
      'agent 2.20.0',
      'agent 3.0.0',
      'component 1.0.0',
      'component 2.20.0',
      'component 3.0.0',
      'core 1.0.0',
      'core 2.20.0',
      'core 3.0.0',
    ])
    expect(found[1]?.entry).toEqual({
      path: familyPaths('agent', 'v3').dir,
      tree: 'c'.repeat(40),
      bundleSha256: 'd'.repeat(64),
      requires: { component: '3.0.0', core: '3.0.0' },
    })
    expect(found[2]?.entry).toEqual(kindEntry)
    expect(found[7]?.entry).toEqual({ path: CORE.dir, tree: TREE, bundleSha256: null })
  })

  test('leaves out a pack that has no tag yet', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.commit('docs: start')
    fx.tag('v2.20.0')
    expect(taggedEntries(fx.root, PACKED).map(({ release }) => release.tag)).toEqual([
      'v2.20.0',
      'v2.20.0',
      'v2.20.0',
    ])
  })
})

describe('reading', () => {
  test('an absent file is the empty ledger, at a ref and in the working tree', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.writeFile('README.md', '# fixture\n')
    fx.commit('docs: start')
    expect(readLedger(fx.root)).toEqual(EMPTY_LEDGER)
    expect(ledgerAtRef(fx.root, 'HEAD')).toEqual(EMPTY_LEDGER)
  })

  test('a version 1 ledger at a ref is refused, as in the working tree', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.setLedger({ version: 1, releases: {} })
    fx.commit('chore: the old ledger')
    expect(() => ledgerAtRef(fx.root, 'HEAD')).toThrow(/"version" must be 2/)
  })

  test('a ref that does not resolve fails rather than reading as empty', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.setLedger({ version: 2, releases: {} })
    fx.commit('chore: ledger')
    expect(() => ledgerAtRef(fx.root, 'origin/never-fetched')).toThrow(/failed/)
  })

  test('an invalid working ledger throws every problem', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.setLedger({ version: 2, releases: { 'core/v1.0.0': { ...coreEntry, bundleSha256: SHA } } })
    expect(() => readLedger(fx.root)).toThrow(new RegExp(`${LEDGER_FILE}: releases/core/v1.0.0`))
  })
})
