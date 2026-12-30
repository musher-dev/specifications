/**
 * Build the SchemaStore-compatible catalog. `bundle.ts` writes it into `dist/`
 * beside the bundles, and `site.ts` serves it at `/catalog.json`.
 *
 * The catalog is how a generic editor discovers the right schema for a file
 * without the author writing a modeline. It intentionally points at the
 * major-version alias, not an immutable version: editors should pick up
 * backward-compatible additions without a config change.
 *
 * `versions` names every major an editor may bind: each one the ledger records,
 * retired majors included, since their aliases keep serving released bytes,
 * and each one the working tree authors. `url` is the newest released major,
 * so editors move to a new major only once it is tagged. A family with no
 * release yet points at its newest authored major.
 *
 * An interface schema is listed too, so a person or a tool can find it, with no
 * `fileMatch`: the catalog format makes that optional, and an editor binds only
 * by one. Nobody authors a file one describes, so nothing may bind to it.
 *
 * `bundle.ts` imports this module, so it reads the ledger with `node:`
 * builtins rather than through `ledger.ts`.
 */
import { existsSync } from 'node:fs'
import {
  bundleUrl,
  discoverKinds,
  inRepo,
  isObject,
  type Json,
  LEDGER_FILE,
  REPO_ROOT,
  readJson,
} from '../lib/layout.ts'
import { isCore, parseReleaseTag } from './releases.ts'

/**
 * Glob patterns an editor uses to bind a family's schema to a file.
 *
 * A blueprint's `component` reference is a relative path, so a component
 * document is not obliged to live under `components/`; a flat directory
 * beside the blueprint is equally valid. The component patterns cover both;
 * binding only the directory form would leave the flat layout with no editor
 * support for the exact layout the reference form exists to permit.
 */
const FILE_MATCH: Record<string, string[]> = {
  component: [
    '**/components/*.yaml',
    '**/components/*.yml',
    '**/component.yaml',
    '**/component.yml',
    '**/component-*.yaml',
    '**/component-*.yml',
  ],
  blueprint: ['**/blueprint.yaml', '**/blueprint.yml'],
  listing: ['**/listing.yaml', '**/listing.yml'],
  agent: ['**/agent.yaml', '**/agent.yml'],
  desk: ['**/desk.yaml', '**/desk.yml'],
  // Core v2 §4.1 reads `config.yaml` alone, and the bare name is anyone's.
  project: ['**/.musher/config.yaml'],
  'computer-template': ['**/computer-template.yaml', '**/computer-template.yml'],
  model: ['**/model.yaml', '**/model.yml'],
}

const DESCRIPTION: Record<string, string> = {
  component: 'Musher component document: one reusable, versioned workload definition.',
  blueprint: 'Musher blueprint document: a graph of nodes deployed together.',
  listing: 'Musher listing document: the catalog entry for a blueprint or component.',
  agent:
    'Musher agent document: who one agent is, where it is reached and what it should be given.',
  desk: 'Musher desk document: one area of work agents staff, its charter, work and access.',
  project: 'Musher project config: what marks a directory as a project, and its slug.',
  'computer-template': 'Musher computer template: what the computers made from it are built from.',
  model:
    'Musher model document: what one AI model is, what it can do, its terms, and how to run it.',
}

const TITLE: Record<string, string> = {
  component: 'Musher Component Document',
  blueprint: 'Musher Blueprint Document',
  listing: 'Musher Listing Document',
  agent: 'Musher Agent Document',
  desk: 'Musher Desk Document',
  project: 'Musher Project Document',
  'computer-template': 'Musher Computer Template Document',
  model: 'Musher Model Document',
}

/** Kind family name to the majors the ledger records a release of. */
function releasedMajors(repoRoot: string): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>()
  const path = inRepo(repoRoot, LEDGER_FILE)
  if (!existsSync(path)) return out
  const ledger = readJson(path)
  if (!isObject(ledger)) return out
  const add = (family: string, major: string): void => {
    if (isCore(family)) return
    out.set(family, (out.get(family) ?? new Set<number>()).add(Number(major.slice(1))))
  }
  for (const tag of Object.keys(isObject(ledger.releases) ? ledger.releases : {})) {
    const release = parseReleaseTag(tag)
    if (release !== null) add(release.family, release.major)
  }
  // A pack says the major of each family in it, which its own version does not.
  for (const pack of Object.values(isObject(ledger.packs) ? ledger.packs : {})) {
    for (const [family, held] of Object.entries(isObject(pack) ? pack : {}))
      if (isObject(held) && typeof held.major === 'string') add(family, held.major)
  }
  return out
}

/** An interface schema the site serves at its `$id`, in the major that released it. */
export interface CatalogInterface {
  readonly family: string
  readonly major: string
  readonly schema: {
    readonly file: string
    readonly id: string
    readonly title: string
    readonly description: string
  }
}

/** One entry for each interface schema, at its newest major, naming every major it has. */
function interfaceEntries(interfaces: readonly CatalogInterface[]): Json[] {
  const majorsOf = new Map<string, CatalogInterface[]>()
  for (const served of interfaces) {
    const key = `${served.family}/${served.schema.file}`
    majorsOf.set(key, [...(majorsOf.get(key) ?? []), served])
  }
  return [...majorsOf.values()].map((served) => {
    const majors = served.sort((a, b) => Number(a.major.slice(1)) - Number(b.major.slice(1)))
    const { schema } = majors.at(-1) as CatalogInterface
    return {
      name: schema.title,
      description: schema.description,
      url: schema.id,
      versions: Object.fromEntries(majors.map((of) => [of.major, of.schema.id])),
    }
  })
}

/**
 * The catalog. `interfaces` are the interface schemas served beside it, which
 * only the site knows: `dist/`'s copy, built without reading a release, has none.
 */
export function buildCatalog(
  repoRoot: string = REPO_ROOT,
  interfaces: readonly CatalogInterface[] = [],
): Json {
  const schemas: Json[] = []
  const released = releasedMajors(repoRoot)
  const authored = new Map<string, Set<number>>()
  // Kind families only: core has no schema for an editor to bind, and no file
  // is a core document; every document is of some kind.
  for (const family of discoverKinds(repoRoot)) {
    const majors = authored.get(family.name) ?? new Set<number>()
    majors.add(Number(family.major.slice(1)))
    authored.set(family.name, majors)
  }

  const names = [...new Set([...authored.keys(), ...released.keys()])].sort(
    (a, b) => Object.keys(FILE_MATCH).indexOf(a) - Object.keys(FILE_MATCH).indexOf(b),
  )
  for (const name of names) {
    const fileMatch = FILE_MATCH[name]
    if (fileMatch === undefined) {
      throw new Error(
        `catalog: family "${name}" has no fileMatch patterns. Add them in ` +
          'tools/src/publication/catalog.ts; an unlisted family is invisible to editors.',
      )
    }
    const ofRelease = [...(released.get(name) ?? [])]
    const all = [...new Set([...ofRelease, ...(authored.get(name) ?? [])])].sort((a, b) => a - b)
    const current = ofRelease.length > 0 ? Math.max(...ofRelease) : Math.max(...all)
    const versions: { [major: string]: Json } = {}
    for (const major of all) versions[`v${major}`] = bundleUrl(name, `v${major}`)
    schemas.push({
      name: TITLE[name] ?? name,
      description: DESCRIPTION[name] ?? '',
      fileMatch,
      url: bundleUrl(name, `v${current}`),
      versions,
    })
  }

  return {
    $schema: 'https://json.schemastore.org/schema-catalog.json',
    version: 1,
    schemas: [...schemas, ...interfaceEntries(interfaces)],
  }
}
