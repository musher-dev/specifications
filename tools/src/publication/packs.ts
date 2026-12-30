/**
 * What a pack says of itself, read out of git at one ref (docs/adr/0091 §3).
 *
 * `record.ts` writes it for `HEAD`, `verify.ts` reads it again at the pack's tag,
 * and `stage.ts` archives what it was read from, so the three cannot differ on
 * what a released file is or on when one changed.
 *
 * `assertFollows` holds the rules between a pack and what was released before it
 * (docs/adr/0091 §1, §2). They need the ledger alone.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { posix } from 'node:path'
import { parseBindings } from '../lib/bindings.ts'
import { readTreeAtRef, treeId } from '../lib/git.ts'
import {
  CORE_FAMILY,
  canonicalJson,
  conformanceFormatFile,
  declaredMajor,
  type Failures,
  type FamilyPart,
  hasPart,
  type Json,
  LayoutError,
  LEDGER_FILE,
  manifestFamily,
  releaseDirPaths,
  SPECIFICATIONS_ROOT,
  specFamily,
} from '../lib/layout.ts'
import { packedBundle } from '../schema/bundle.ts'
import { gitReader } from '../schema/sources.ts'
import {
  type Ledger,
  type Pack,
  type PackedSpecification,
  packsOf,
  recordedTags,
} from './ledger.ts'
import { releasedText } from './prose-links.ts'
import {
  assetNames,
  compareVersions,
  isCore,
  packTag,
  parsePackTag,
  parseReleaseTag,
  sha256,
} from './releases.ts'

/** One specification as a ref holds it. */
export interface HeldSpecification {
  readonly name: string
  readonly path: string
  readonly tree: string
  /** The major version its `spec.md` declares. */
  readonly major: string
  /** Every file in its directory, by repo-relative path. */
  readonly files: ReadonlyMap<string, Buffer>
}

/** Every specification a ref holds, by name. */
export type HeldSpecifications = ReadonlyMap<string, HeldSpecification>

/** A pack already recorded, with what its tag holds. */
export interface EarlierPack {
  readonly pack: Pack
  readonly held: HeldSpecifications
}

/** Read every specification a ref holds, core first, from one listing of its tree. */
export function specificationsAt(repoRoot: string, ref: string): HeldSpecifications {
  const files = [...readTreeAtRef(repoRoot, ref, SPECIFICATIONS_ROOT)]
  const held = new Map<string, HeldSpecification>()
  for (const [file, bytes] of files) {
    const name = specFamily(file)
    if (name === null) continue
    const path = posix.dirname(file)
    const major = declaredMajor(bytes.toString('utf8'))
    const tree = treeId(repoRoot, ref, path)
    if (major === null || tree === null)
      throw new LayoutError(`${ref}: the title of ${file} declares no major version`)
    const other = held.get(name)
    if (other !== undefined)
      throw new LayoutError(`${ref}: ${name} is in both ${other.path} and ${path}. Keep one.`)
    const own = new Map(files.filter(([inside]) => inside.startsWith(`${path}/`)))
    held.set(name, { name, path, tree, major, files: own })
  }
  return held
}

/** One file a pack releases of a specification. */
export interface ReleasedFile {
  /** Where the ref holds it, repo-relative. */
  readonly source: string
  /** Where the archive holds it, below the specification's own directory there. */
  readonly member: string
  readonly bytes: Buffer
}

/** Where a specification keeps each part a release can carry. */
function partPaths(path: string): [FamilyPart, string][] {
  const dir = releaseDirPaths(path)
  return [
    ['spec', dir.spec],
    ['schema', dir.src],
    ['examples', dir.examples],
    ['conformance', dir.conformance],
    ['registry', dir.registry],
    ['interfaces', dir.interfaces],
    ['protocols', dir.protocols],
  ]
}

const isUnder = (path: string) => (file: string) => file === path || file.startsWith(`${path}/`)

/**
 * The files the pack `version` releases of a specification, as a reader receives
 * them: the links of its prose are written out for that pack, and the authored
 * schema stands where the bundle built from it goes. Anything else in the
 * directory, its `README.md` above all, is in no release. `names` are the
 * specifications of the pack, which the prose may link.
 */
export function releasedFiles(
  { name, path, files }: HeldSpecification,
  version: string,
  names: Iterable<string>,
): ReleasedFile[] {
  const tag = packTag(version)
  const versions = Object.fromEntries([...names].map((each) => [each, version]))
  return partPaths(path).flatMap(([part, at]) =>
    [...files]
      .filter(([file]) => isUnder(at)(file))
      .map(([source, bytes]) => {
        if (part === 'schema')
          return { source, member: assetNames({ tag, family: name, version }).bundle, bytes }
        const member = source.slice(path.length + 1)
        if (part !== 'spec') return { source, member, bytes }
        const text = releasedText(bytes.toString('utf8'), { file: source, tag, versions })
        return { source, member, bytes: Buffer.from(text) }
      }),
  )
}

/**
 * Whether a pack carries a repo-relative file of `specifications/`, as it is or
 * built into a bundle. A `README.md` that introduces a specification is not in one,
 * nor is anything else outside the parts above.
 */
export function isReleasedFile(file: string, repoRoot: string): boolean {
  if (file === conformanceFormatFile(repoRoot)) return true
  for (let dir = posix.dirname(file); dir !== '.'; dir = posix.dirname(dir)) {
    if (manifestFamily(dir) !== null) return partPaths(dir).some(([, at]) => isUnder(at)(file))
  }
  return false
}

/** Whether two lists of released files are the same to a reader, wherever each was kept. */
function sameFiles(a: readonly ReleasedFile[], b: readonly ReleasedFile[]): boolean {
  // Sorted pairs, not a map: the modules of one schema all stand at its bundle.
  const [one, other] = [a, b].map((files) =>
    files.map(({ member, bytes }) => `${sha256(bytes)}  ${member}`).sort(),
  )
  return JSON.stringify(one) === JSON.stringify(other)
}

/** Build the bundle of every family at `ref`, by name, as the pack `version` publishes it. */
export function packBundles(
  repoRoot: string,
  ref: string,
  version: string,
  held: HeldSpecifications,
): Map<string, string> {
  const reader = gitReader(repoRoot, ref)
  const bundles = new Map<string, string>()
  for (const { name, major } of held.values()) {
    if (isCore(name)) continue
    const bundle = packedBundle({ name, major, repoRoot }, version, { reader })
    if (bundle !== null) bundles.set(name, bundle)
  }
  return bundles
}

/** The digests of `packBundles`, as `describePack` takes them. */
export function digestsOf(bundles: ReadonlyMap<string, string>): (name: string) => string | null {
  return (name) => {
    const bundle = bundles.get(name)
    return bundle === undefined ? null : sha256(bundle)
  }
}

/** The specifications a family's §2 applies, each with its major. */
function appliedBy({ name, path, files }: HeldSpecification): PackedSpecification['applies'] {
  const { spec } = releaseDirPaths(path)
  const bindings = parseBindings(files.get(spec)?.toString('utf8') ?? '')
  if (bindings === null) throw new Error(`${name}: ${spec} §2 declares no normative dependencies`)
  const applied = Object.fromEntries(
    bindings.dependencies.map(({ family, line }) => [family, line]),
  )
  if (applied.core === undefined) throw new Error(`${name}: ${spec} §2 cites no core major version`)
  return { ...applied, core: applied.core }
}

/** Refuse a specification that lacks a part every release of it carries, or core with a schema. */
function assertParts(
  { name, major, path, files }: HeldSpecification,
  version: string,
  failures: Failures,
): void {
  const { schemas } = releaseDirPaths(path)
  const holds = (at: string) => [...files.keys()].some(isUnder(at))
  if (isCore(name) && holds(schemas))
    failures.add(`${packTag(version)}: core publishes no schema, but ${schemas} exists`)
  for (const [part, at] of partPaths(path)) {
    if (hasPart(name, major, part, version) && !holds(at))
      failures.add(
        `${packTag(version)}: ${at} is empty or absent, and every release of ${name} carries it`,
      )
  }
}

/**
 * The entry of the pack `version`, from what a ref holds and the pack before it.
 *
 * `changedIn` is this pack for a specification with a released file that differs
 * from the pack before, and that pack's own value otherwise. The files are
 * compared, not the trees, which hold the `README.md` too and say nothing of a
 * family that moved.
 */
export function describePack(
  held: HeldSpecifications,
  version: string,
  last: EarlierPack | undefined,
  digest: (name: string) => string | null,
  failures: Failures,
): Pack {
  const files = (one: HeldSpecification) => releasedFiles(one, version, held.keys())
  const pack: { [name: string]: PackedSpecification } = {}
  for (const one of held.values()) {
    const { name, path, tree, major } = one
    assertParts(one, version, failures)
    try {
      const before = last?.held.get(name)
      const same = before !== undefined && sameFiles(files(one), files(before))
      pack[name] = {
        path,
        tree,
        major,
        bundleSha256: digest(name),
        changedIn: (same ? last?.pack[name]?.changedIn : undefined) ?? version,
        ...(isCore(name) ? {} : { applies: appliedBy(one) }),
      } as PackedSpecification
    } catch (error) {
      failures.add(`${packTag(version)}: ${(error as Error).message}`)
    }
  }
  return pack
}

/** Where a recorded pack is not what `describePack` finds, one line for each field. */
export function packDifferences(recorded: Pack, found: Pack, ref: string): string[] {
  const names = [...new Set([...Object.keys(recorded), ...Object.keys(found)])].sort()
  return names.flatMap((name) => {
    const [was, is] = [recorded[name], found[name]]
    if (was === undefined) return [`${ref} holds ${name}, which ${LEDGER_FILE} does not record`]
    if (is === undefined) return [`${LEDGER_FILE} records ${name}, which ${ref} does not hold`]
    return (['path', 'tree', 'major', 'bundleSha256', 'applies', 'changedIn'] as const).flatMap(
      (field) => {
        const [before, now] = [was[field], is[field]].map((value) =>
          canonicalJson((value ?? null) as Json).trim(),
        )
        return before === now
          ? []
          : [`${name} has ${field} ${now} at ${ref}, but ${LEDGER_FILE} records ${before}`]
      },
    )
  })
}

const newer = (a: string, b: string): string =>
  compareVersions(tagVersion(a), tagVersion(b)) > 0 ? a : b

/** The version a recorded tag names, a family's or a pack's. */
function tagVersion(tag: string): string {
  return parsePackTag(tag) ?? parseReleaseTag(tag)?.version ?? ''
}

/** The newest pack a ledger records, with what its tag holds. */
export function earlierPack(repoRoot: string, ledger: Ledger): EarlierPack | undefined {
  const tag = newestPack(ledger)
  const pack = tag === undefined ? undefined : packsOf(ledger)[tag]
  if (tag === undefined || pack === undefined) return undefined
  return { pack, held: specificationsAt(repoRoot, tag) }
}

/** The tag of the newest pack a ledger records. */
function newestPack(ledger: Ledger): string | undefined {
  const tags = Object.keys(packsOf(ledger))
  return tags.length === 0 ? undefined : tags.reduce(newer)
}

/** The major each specification was last released at: in the last pack, or by itself before one. */
function lastMajors(ledger: Ledger): Map<string, string> {
  const last = newestPack(ledger)
  if (last !== undefined)
    return new Map(
      Object.entries(packsOf(ledger)[last] ?? {}).map(([name, { major }]) => [name, major]),
    )
  const newest = new Map<string, string>()
  for (const tag of Object.keys(ledger.releases)) {
    const family = parseReleaseTag(tag)?.family
    if (family !== undefined) newest.set(family, newer(tag, newest.get(family) ?? tag))
  }
  return new Map([...newest].map(([name, tag]) => [name, parseReleaseTag(tag)?.major ?? '']))
}

const majorOf = (major: string): number => Number(major.slice(1))

/**
 * Hold a pack to what was released before it, which is all `before` records:
 *
 *   - its version is above every other one, of a pack or of a single family;
 *   - it holds every specification released before;
 *   - its major rises exactly when that of a specification in it does;
 *   - the first pack raises none, because that is a release of its own;
 *   - a new major of core brings the next major of every family with it.
 *
 * A family that was never released before is new, at whatever major it starts.
 */
export function assertFollows(
  before: Ledger,
  version: string,
  pack: Pack,
  failures: Failures,
): void {
  const tag = packTag(version)
  const tags = recordedTags(before)
  if (tags.length === 0) return
  const newest = tags.reduce(newer)
  if (compareVersions(version, tagVersion(newest)) <= 0) {
    failures.add(
      `${tag}: must be above every version released before it, and ${newest} is not below`,
    )
    return
  }

  const last = newestPack(before)
  const majors = [...lastMajors(before)].flatMap(([name, was]) => {
    const now = pack[name]?.major
    if (now !== undefined) return [{ name, was, now, rose: majorOf(now) - majorOf(was) }]
    failures.add(`${tag}: ${name} was released before, and is not in this pack`)
    return []
  })
  const changed = majors.filter(({ rose }) => (last === undefined ? rose !== 0 : rose < 0))
  for (const { name, was, now } of changed) {
    failures.add(
      last === undefined
        ? `${tag}: the first pack holds each specification at the major it was last released ` +
            `at, and ${name} goes from ${was} to ${now}`
        : `${tag}: ${name} goes back from ${was} to ${now}`,
    )
  }
  if (changed.length > 0) return

  const risen = majors.filter(({ rose }) => rose > 0).map(({ name }) => name)
  const packRose = version.split('.')[0] !== tagVersion(newest).split('.')[0]
  if (packRose && risen.length === 0) {
    failures.add(`${tag}: its major rises from ${newest}, and that of no specification in it does`)
  }
  if (!packRose && risen.length > 0) {
    failures.add(
      `${tag}: ${risen.join(', ')} is at a new major, so the major of the pack must rise too. ` +
        'Mark the commit that brings it breaking, so that release-please proposes one.',
    )
  }
  const behind = majors.filter(({ rose }) => rose === 0).map(({ name }) => name)
  if (risen.includes(CORE_FAMILY) && behind.length > 0) {
    failures.add(
      `${tag}: core is at a new major, which every family applies, and ${behind.join(', ')} is not`,
    )
  }
}
