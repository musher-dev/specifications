/**
 * `published.json`: the record of every version this repository has
 * irrevocably published (docs/adr/0006, as refined by docs/adr/0023 §3).
 *
 *   {
 *     "releases": {
 *       "component/v2.0.0": {
 *         "bundleSha256": "<sha256 of the bytes served at the pinned URL>",
 *         "path": "specifications/component",
 *         "requires": { "core": "2.0.0" },
 *         "tree": "<git tree id of path at the tagged commit>"
 *       },
 *       "core/v2.0.0": { "bundleSha256": null, "path": "…", "tree": "…" }
 *     },
 *     "version": 2
 *   }
 *
 * From the first pack on (docs/adr/0091 §1, §3) it is version 3. `releases`
 * stays as it was, and each pack says what is in it and what changed:
 *
 *     "packs": {
 *       "v2.20.0": {
 *         "component": {
 *           "applies": { "core": "v2" },
 *           "bundleSha256": "<sha256>",
 *           "changedIn": "2.20.0",
 *           "major": "v2",
 *           "path": "specifications/families/component",
 *           "tree": "<git tree id>"
 *         },
 *         "core": { "bundleSha256": null, "changedIn": "2.20.0", … }
 *       }
 *     }
 *
 * The ledger answers what git alone cannot: whether a missing tag means "never
 * fetched" or "never released", where each release lived, which bytes its
 * pinned URL serves, and which core release a kind family was built against. Its
 * readers ask `taggedEntries`, which answers alike for a release and for a pack.
 *
 * Entries are written on the release pull request by `record.ts`, and only
 * ever grow: `check` fails a removal or an edit against the base branch.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { existsSync, readFileSync } from 'node:fs'
import { assertCommit, listTags, readBlobAtRef, tagExists, treeId } from '../lib/git.ts'
import {
  canonicalJson,
  Failures,
  inRepo,
  isObject,
  type Json,
  LEDGER_FILE,
  REPO_ROOT,
} from '../lib/layout.ts'
import {
  compareReleases,
  compareVersions,
  isCore,
  isVersion,
  packTag,
  parsePackTag,
  parseReleaseTag,
  type Release,
} from './releases.ts'

export { LEDGER_FILE }

/** What one publication of a specification holds, whichever way it was tagged. */
interface Contents {
  /** Repo-relative directory of the specification at the tag. */
  readonly path: string
  /** Git's tree id for `path` at the tagged commit. */
  readonly tree: string
  /** SHA-256 of the bytes served at the pinned schema URL. Null exactly for core. */
  readonly bundleSha256: string | null
}

/** One recorded release of one specification. */
export interface LedgerEntry extends Contents {
  /** Exact versions this release was built against. Present exactly when not core. */
  readonly requires?: { readonly core: string; readonly [family: string]: string }
}

/** One specification as one pack holds it (docs/adr/0091 §3). */
export interface PackedSpecification extends Contents {
  /** The major version its `spec.md` declares, which the pack's own version does not say. */
  readonly major: string
  /** The version of the last pack that changed a released file of it. */
  readonly changedIn: string
  /** The specifications it applies, each with its major. Present exactly when not core. */
  readonly applies?: { readonly core: string; readonly [family: string]: string }
}

/** One pack: core and every family in it, by name. */
export interface Pack {
  readonly [name: string]: PackedSpecification
}

interface Releases {
  readonly [tag: string]: LedgerEntry
}
interface Packs {
  readonly [tag: string]: Pack
}

export type Ledger =
  | { readonly version: 2; readonly releases: Releases }
  | { readonly version: 3; readonly releases: Releases; readonly packs: Packs }

export const EMPTY_LEDGER: Ledger = { version: 2, releases: {} }

const TREE_ID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/
const SHA256 = /^[0-9a-f]{64}$/
const REPO_PATH = /^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/
const NAME = /^[a-z][a-z0-9-]*$/
const MAJOR = /^v[1-9]\d*$/
const ENTRY_KEYS = new Set(['path', 'tree', 'bundleSha256', 'requires'])
const PACKED_KEYS = new Set(['path', 'tree', 'bundleSha256', 'major', 'changedIn', 'applies'])

/** The packs a ledger records: none before version 3. */
export function packsOf(ledger: Ledger): Packs {
  return ledger.version === 3 ? ledger.packs : {}
}

/** The fields a release and a packed specification share, and that there is no other. */
function validateContents(
  name: string,
  value: { readonly [key: string]: Json },
  keys: ReadonlySet<string>,
  failures: Failures,
  where: string,
): void {
  for (const key of Object.keys(value)) {
    if (!keys.has(key)) failures.add(`${where}: unknown field "${key}"`)
  }
  const { path, tree, bundleSha256 } = value
  if (typeof path !== 'string' || !REPO_PATH.test(path)) {
    failures.add(`${where}: "path" must be a repo-relative directory`)
  }
  if (typeof tree !== 'string' || !TREE_ID.test(tree)) {
    failures.add(`${where}: "tree" must be a git tree id`)
  }
  if (isCore(name)) {
    if (bundleSha256 !== null) {
      failures.add(`${where}: core publishes no schema, so "bundleSha256" must be null`)
    }
  } else if (typeof bundleSha256 !== 'string' || !SHA256.test(bundleSha256)) {
    failures.add(`${where}: a kind family's "bundleSha256" must be a sha256 hex digest`)
  }
}

/** Validate one specification of a pack on its own. `validatePacks` holds it to the others. */
function validatePacked(name: string, value: Json, failures: Failures, where: string): void {
  if (!NAME.test(name)) failures.add(`${where}: not the name of a specification`)
  if (!isObject(value)) {
    failures.add(`${where}: must be an object`)
    return
  }
  validateContents(name, value, PACKED_KEYS, failures, where)
  const { major, changedIn, applies } = value
  if (typeof major !== 'string' || !MAJOR.test(major)) {
    failures.add(`${where}: "major" must be a major version, such as "v2"`)
  }
  if (typeof changedIn !== 'string' || !isVersion(changedIn)) {
    failures.add(`${where}: "changedIn" must be the exact X.Y.Z version of a pack`)
  }
  if (isCore(name)) {
    if (applies !== undefined) {
      failures.add(`${where}: core applies nothing, so "applies" must be absent`)
    }
  } else if (!isObject(applies) || applies.core === undefined) {
    failures.add(`${where}: a kind family must record "applies": { "core": "v<N>" }`)
  }
}

/** Validate every pack, and then what each says of the others and of itself. */
function validatePacks(doc: Json | undefined, failures: Failures, source: string): Packs {
  const before = failures.count
  if (!isObject(doc) || Object.keys(doc).length === 0) {
    failures.add(`${source}: version 3 must record "packs", an object keyed by pack tag`)
    return {}
  }
  for (const [tag, pack] of Object.entries(doc)) {
    const where = `${source}: packs/${tag}`
    if (parsePackTag(tag) === null) {
      failures.add(`${where}: not a pack tag (v<MAJOR>.<MINOR>.<PATCH>)`)
    }
    if (!isObject(pack)) {
      failures.add(`${where}: must be an object keyed by specification`)
      continue
    }
    if (pack.core === undefined) failures.add(`${where}: a pack must hold core`)
    for (const [name, value] of Object.entries(pack)) {
      validatePacked(name, value, failures, `${where}/${name}`)
    }
  }
  if (failures.count > before) return {}

  // Every field has its type from here on.
  const packs = doc as unknown as Packs
  for (const [tag, pack] of Object.entries(packs)) {
    for (const [name, { changedIn, applies = {} }] of Object.entries(pack)) {
      const where = `${source}: packs/${tag}/${name}`
      if (packs[packTag(changedIn)]?.[name] === undefined) {
        failures.add(`${where}: "changedIn" names ${changedIn}, and no such pack holds ${name}`)
      } else if (compareVersions(changedIn, parsePackTag(tag) as string) > 0) {
        failures.add(`${where}: "changedIn" names ${changedIn}, which is later than this pack`)
      }
      for (const [applied, major] of Object.entries(applies)) {
        const held = pack[applied]?.major
        if (applied === name) {
          failures.add(`${where}: "applies" names the family itself`)
        } else if (held === undefined) {
          failures.add(`${where}: "applies" names ${applied}, which is not in this pack`)
        } else if (held !== major) {
          failures.add(
            `${where}: "applies" has ${applied} at ${JSON.stringify(major)}, but this pack ` +
              `holds it at ${held}`,
          )
        }
      }
    }
  }
  return packs
}

/**
 * Validate a parsed ledger document, adding one failure per problem. Returns the
 * ledger when it is well formed, and null otherwise.
 *
 * The field rules of a release are docs/adr/0023 §3: `bundleSha256` is null if
 * and only if the family is core, and `requires` is present if and only if it is
 * not. Those of a pack are docs/adr/0091 §3.
 */
export function validateLedger(
  doc: Json,
  failures: Failures,
  source: string = LEDGER_FILE,
): Ledger | null {
  const before = failures.count
  if (!isObject(doc)) {
    failures.add(`${source}: expected { "version": 2, "releases": { … } }`)
    return null
  }
  const { version } = doc
  if (version !== 2 && version !== 3) {
    failures.add(`${source}: "version" must be 2 or 3, found ${JSON.stringify(version ?? null)}`)
  }
  for (const key of Object.keys(doc)) {
    if (key === 'version' || key === 'releases' || (key === 'packs' && version === 3)) continue
    failures.add(`${source}: unknown key "${key}"`)
  }
  if (!isObject(doc.releases)) {
    failures.add(`${source}: "releases" must be an object keyed by release tag`)
    return null
  }

  const releases: { [tag: string]: LedgerEntry } = {}
  for (const [tag, value] of Object.entries(doc.releases)) {
    const where = `${source}: releases/${tag}`
    const release = parseReleaseTag(tag)
    if (release === null) {
      failures.add(`${where}: not a release tag (<family>/v<MAJOR>.<MINOR>.<PATCH>)`)
      continue
    }
    if (!isObject(value)) {
      failures.add(`${where}: must be an object`)
      continue
    }
    validateContents(release.family, value, ENTRY_KEYS, failures, where)
    const { path, tree, bundleSha256, requires } = value
    if (isCore(release.family)) {
      if (requires !== undefined) {
        failures.add(`${where}: core requires nothing, so "requires" must be absent`)
      }
    } else {
      if (!isObject(requires)) {
        failures.add(`${where}: a kind family must record "requires": { "core": "X.Y.Z" }`)
      } else {
        for (const key of Object.keys(requires)) {
          if (!NAME.test(key) || key === release.family) {
            failures.add(`${where}: "requires" names invalid dependency "${key}"`)
          }
          if (typeof requires[key] !== 'string' || !isVersion(requires[key] as string)) {
            failures.add(`${where}: "requires.${key}" must be an exact X.Y.Z version`)
          }
        }
        if (requires.core === undefined) {
          failures.add(`${where}: "requires.core" must be an exact X.Y.Z version`)
        }
      }
    }
    if (failures.count > before) continue
    releases[tag] = {
      path: path as string,
      tree: tree as string,
      bundleSha256: bundleSha256 as string | null,
      ...(isCore(release.family)
        ? {}
        : { requires: { ...(requires as { core: string; [family: string]: string }) } }),
    }
  }
  const packs = version === 3 ? validatePacks(doc.packs, failures, source) : null
  if (failures.count > before) return null
  return packs === null ? { version: 2, releases } : { version: 3, releases, packs }
}

/** Parse ledger text, throwing every problem at once. */
export function parseLedger(text: string, source: string = LEDGER_FILE): Ledger {
  let doc: Json
  try {
    doc = JSON.parse(text) as Json
  } catch (error) {
    throw new Error(`${source}: not JSON: ${(error as Error).message}`)
  }
  const failures = new Failures()
  const ledger = validateLedger(doc, failures, source)
  if (ledger === null) throw new Error(failures.messages.join('\n'))
  return ledger
}

/** The working tree's ledger. An absent file is an empty ledger. */
export function readLedger(repoRoot: string): Ledger {
  const path = inRepo(repoRoot, LEDGER_FILE)
  if (!existsSync(path)) return EMPTY_LEDGER
  return parseLedger(readFileSync(path, 'utf8'))
}

/**
 * Canonical JSON: sorted tags, sorted fields, `requires` only where it exists.
 * It is version 3 once there is a pack to record, and version 2 until then.
 */
export function serializeLedger(ledger: Ledger): string {
  const releases: { [tag: string]: Json } = {}
  for (const tag of Object.keys(ledger.releases).sort()) {
    const entry = ledger.releases[tag] as LedgerEntry
    releases[tag] = {
      path: entry.path,
      tree: entry.tree,
      bundleSha256: entry.bundleSha256,
      ...(entry.requires === undefined ? {} : { requires: { ...entry.requires } }),
    }
  }
  const packs = packsOf(ledger)
  if (Object.keys(packs).length === 0) return canonicalJson({ version: 2, releases })
  return canonicalJson({ version: 3, releases, packs: packs as unknown as Json })
}

/** Whether two entries record the same release. */
export function sameEntry(a: LedgerEntry, b: LedgerEntry): boolean {
  return (
    a.path === b.path &&
    a.tree === b.tree &&
    a.bundleSha256 === b.bundleSha256 &&
    canonicalJson(a.requires ?? {}) === canonicalJson(b.requires ?? {}) &&
    (a.requires === undefined) === (b.requires === undefined)
  )
}

/** Whether two packs record the same specifications. */
export function samePack(a: Pack, b: Pack): boolean {
  return canonicalJson(a as unknown as Json) === canonicalJson(b as unknown as Json)
}

/**
 * Whether `tag` is a pending release whose recorded tree is HEAD's own: one that
 * the merge of this commit will tag, beside every other in the ledger that is
 * (docs/adr/0082 §3).
 */
export function pendingAtHead(repoRoot: string, tag: string, ledger: Ledger): boolean {
  const entry = ledger.releases[tag]
  return (
    entry !== undefined &&
    !tagExists(repoRoot, tag) &&
    treeId(repoRoot, 'HEAD', entry.path) === entry.tree
  )
}

/**
 * The ledger as of a git ref, held to the same shape as the working tree's.
 * Absent there is empty.
 *
 * The ref itself must resolve, so a base branch that was never fetched fails
 * rather than reading as "nothing was ever published".
 */
export function ledgerAtRef(repoRoot: string, ref: string): Ledger {
  assertCommit(repoRoot, ref)
  const blob = readBlobAtRef(repoRoot, ref, LEDGER_FILE)
  if (blob === null) return EMPTY_LEDGER
  return parseLedger(blob.toString('utf8'), `${ref}:${LEDGER_FILE}`)
}

/**
 * The ledger only ever grows. Removing or editing an entry is the paper form of
 * unpublishing a released version, so it fails the build rather than the review.
 *
 * From the first pack on only packs are added: no family has a tag of its own
 * after it (docs/adr/0091 §9).
 */
export function assertAppendOnly(base: Ledger, head: Ledger, failures: Failures): void {
  /** `same` is undefined for an entry the head no longer holds. */
  const kept = (tag: string, same: boolean | undefined): void => {
    if (same === undefined) {
      failures.add(`${LEDGER_FILE}: ${tag} was removed. Released versions cannot be unpublished.`)
    } else if (!same) {
      failures.add(
        `${LEDGER_FILE}: ${tag} was modified. A recorded release is immutable; ` +
          'supersede it with a new version instead.',
      )
    }
  }
  const packs = packsOf(head)
  for (const [tag, entry] of Object.entries(base.releases)) {
    const now = head.releases[tag]
    kept(tag, now && sameEntry(entry, now))
  }
  for (const [tag, pack] of Object.entries(packsOf(base))) {
    const now = packs[tag]
    kept(tag, now && samePack(pack, now))
  }

  if (Object.keys(packs).length === 0) return
  for (const tag of Object.keys(head.releases)) {
    if (base.releases[tag] !== undefined) continue
    failures.add(
      `${LEDGER_FILE}: ${tag} was added beside a pack. Every specification is released in a ` +
        'pack from the first one on.',
    )
  }
}

/**
 * One specification as one tag published it: a release of its own, or its part
 * of a pack. The other parts of that pack carry the same tag.
 */
export interface RecordedRelease {
  readonly release: Release
  readonly entry: LedgerEntry
}

/**
 * What a pack published, one view for each specification in it. What each one
 * applies is in the same commit, so the version it requires is the pack's own
 * (docs/adr/0091 §3).
 */
function packedReleases(tag: string, pack: Pack): RecordedRelease[] {
  const version = parsePackTag(tag)
  if (version === null) return []
  return Object.entries(pack).map(([family, { major, path, tree, bundleSha256, applies }]) => {
    const release: Release = { tag, family, major, version }
    if (applies === undefined) return { release, entry: { path, tree, bundleSha256 } }
    const requires = Object.fromEntries(Object.keys(applies).map((name) => [name, version]))
    return {
      release,
      entry: { path, tree, bundleSha256, requires: { ...requires, core: version } },
    }
  })
}

/** What the ledger records under one tag, whether or not the tag exists: nothing, if it does not. */
export function recordedAt(ledger: Ledger, tag: string): RecordedRelease[] {
  const release = parseReleaseTag(tag)
  const entry = ledger.releases[tag]
  if (release !== null && entry !== undefined) return [{ release, entry }]
  const pack = packsOf(ledger)[tag]
  return pack === undefined ? [] : packedReleases(tag, pack)
}

/** Every tag the ledger records, a pack's after those of the older releases. */
export function recordedTags(ledger: Ledger): string[] {
  return [...Object.keys(ledger.releases), ...Object.keys(packsOf(ledger))]
}

/**
 * Every specification the ledger records under a tag that exists, in release
 * order. An entry with no tag is pending (a release pull request mid-flight) and
 * is not yet served.
 *
 * The tags are listed once, rather than asked about one entry at a time.
 */
export function taggedEntries(repoRoot: string, ledger: Ledger): RecordedRelease[] {
  const tags = new Set(listTags(repoRoot))
  const found = recordedTags(ledger).filter((tag) => tags.has(tag))
  return found
    .flatMap((tag) => recordedAt(ledger, tag))
    .sort((a, b) => compareReleases(a.release, b.release))
}

function main(): void {
  const command = process.argv[2] ?? 'check'

  if (command === 'check') {
    const baseRef = process.env.BASE_REF
    if (baseRef === undefined || baseRef === '') {
      // Still parse the head ledger: a malformed file must not pass for want of a base.
      readLedger(REPO_ROOT)
      console.log('BASE_REF not set, skipping the append-only comparison.')
      return
    }
    const failures = new Failures()
    assertAppendOnly(ledgerAtRef(REPO_ROOT, baseRef), readLedger(REPO_ROOT), failures)
    failures.report(`${LEDGER_FILE} is append-only against ${baseRef}.`)
    return
  }

  if (command === 'has-tagged') {
    // Exit status only, for a Taskfile `if:`: 0 when some entry is tagged.
    process.exit(taggedEntries(REPO_ROOT, readLedger(REPO_ROOT)).length > 0 ? 0 : 1)
  }

  console.error(`Unknown command "${command}". Expected check or has-tagged.`)
  process.exit(1)
}

if (import.meta.main) main()
