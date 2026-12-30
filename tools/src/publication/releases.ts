/**
 * What a release is called, where it is served, and the identity it carries.
 *
 * A release is a tag, and nothing else is: `<family>/v<MAJOR>.<MINOR>.<PATCH>` for
 * one family, or `v<MAJOR>.<MINOR>.<PATCH>` for a pack of every specification
 * (docs/adr/0091 §1). Its bytes are the immutable GitHub release asset attached
 * to that tag, which `published.json` pins by hash (docs/adr/0023); this module
 * holds only the naming both sides agree on.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { isEmptyRepository, listTags } from '../lib/git.ts'
import {
  bundleUrl,
  CORE_FAMILY,
  canonicalJson,
  inRepo,
  interfaceName,
  isObject,
  type Json,
  RELEASE_PLEASE_MANIFEST_FILE,
  readJson,
  SCHEMA_ORIGIN,
  SPECIFICATIONS_ROOT,
} from '../lib/layout.ts'

/**
 * release-please's manifest: package directory to the version it last released
 * or, on a release pull request, is about to. `0.0.0` means never released.
 */
export function readManifest(repoRoot: string): { readonly [dir: string]: string } {
  const path = inRepo(repoRoot, RELEASE_PLEASE_MANIFEST_FILE)
  if (!existsSync(path)) return {}
  const doc = readJson(path)
  if (!isObject(doc)) throw new Error(`${RELEASE_PLEASE_MANIFEST_FILE}: expected an object`)
  const out: { [dir: string]: string } = {}
  for (const [key, value] of Object.entries(doc)) {
    if (typeof value !== 'string') {
      throw new Error(`${RELEASE_PLEASE_MANIFEST_FILE}: ${key} must map to a version string`)
    }
    out[key] = value
  }
  return out
}

/** The placeholder a manifest carries for a package that has never released. */
export const UNRELEASED_VERSION = '0.0.0'

/**
 * The version the manifest says one family major has released, or null when
 * that major has never released: its key is absent, reads `0.0.0`, or reads a
 * version of another major. The last is a package moved to a new major
 * directory before its first release there, whose manifest still carries the
 * previous major's version (docs/publication.md#retired-majors); a release of
 * one major never satisfies a dependency on another.
 */
export function releasedManifestVersion(
  manifest: { readonly [dir: string]: string },
  key: string,
  major: string,
): string | null {
  const version = manifest[key]
  if (version === undefined || version === UNRELEASED_VERSION) return null
  return `v${version.split('.')[0]}` === major ? version : null
}

/**
 * The version of the pack the manifest names, or null while it names a version
 * for each specification instead. The key says which of the two a repository
 * releases, and nothing else does. `0.0.0` is a pack that has never released.
 */
export function packManifestVersion(manifest: { readonly [dir: string]: string }): string | null {
  return manifest[SPECIFICATIONS_ROOT] ?? null
}

/** The tag of one family's release: `<family>/v<MAJOR>.<MINOR>.<PATCH>` and nothing else. */
const RELEASE_TAG = /^(?<family>[a-z][a-z0-9-]*)\/v(?<version>\d+\.\d+\.\d+)$/
/** The tag of a pack: `v<MAJOR>.<MINOR>.<PATCH>` and nothing else. */
const PACK_TAG = /^v(?<version>\d+\.\d+\.\d+)$/
const VERSION = /^\d+\.\d+\.\d+$/

/** One specification as one tag published it. */
export interface Release {
  /** The tag verbatim, e.g. `component/v2.0.0`, or `v2.20.0` for a pack. */
  readonly tag: string
  /** `core`, or a family. */
  readonly family: string
  /** The specification's own major, e.g. `v2`. The version of a pack does not say it. */
  readonly major: string
  /** Exact version without the `v`, e.g. `1.2.0`: the pack's, for one. */
  readonly version: string
}

export function sha256(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/** Whether a string is an exact `X.Y.Z` version. */
export function isVersion(value: string): boolean {
  return VERSION.test(value)
}

/**
 * Parse a family's tag into its release, or null when it is not one. A pack's tag
 * is not: what it holds, and at which majors, only the ledger says.
 */
export function parseReleaseTag(tag: string): Release | null {
  const match = RELEASE_TAG.exec(tag)
  const family = match?.groups?.family
  const version = match?.groups?.version
  if (family === undefined || version === undefined) return null
  return { tag, family, major: `v${version.split('.')[0]}`, version }
}

/** The tag a family version is released under. */
export function releaseTag(family: string, version: string): string {
  return `${family}/v${version}`
}

/** The version a pack's tag names, or null when it is not one. */
export function parsePackTag(tag: string): string | null {
  return PACK_TAG.exec(tag)?.groups?.version ?? null
}

/** The tag a pack is released under. */
export function packTag(version: string): string {
  return `v${version}`
}

/** Whether a tag is a release's, of one family or of a pack. */
export function isReleaseTag(tag: string): boolean {
  return parseReleaseTag(tag) !== null || parsePackTag(tag) !== null
}

/** Whether a tag published a specification in a pack rather than on its own. */
export function isPacked(release: Pick<Release, 'tag'>): boolean {
  return parsePackTag(release.tag) !== null
}

/** Whether a family is the schema-less base family (docs/adr/0022). */
export function isCore(family: string): boolean {
  return family === CORE_FAMILY
}

/** Numeric `X.Y.Z` ordering. */
export function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(Number)
  const right = b.split('.').map(Number)
  for (let i = 0; i < 3; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/** Family name, then version: the order every report and page lists releases in. */
export function compareReleases(a: Release, b: Release): number {
  return a.family.localeCompare(b.family) || compareVersions(a.version, b.version)
}

/**
 * Every family's release tag in the repository, oldest first within each family.
 *
 * Deliberately not routed through `discoverFamilies()`. A family retired from
 * the working tree still has tags, and a tag with no ledger entry is a failure
 * whether or not the family is still authored.
 */
export function discoverReleases(repoRoot: string): Release[] {
  if (isEmptyRepository(repoRoot)) return []
  const releases: Release[] = []
  for (const tag of listTags(repoRoot)) {
    const release = parseReleaseTag(tag)
    if (release !== null) releases.push(release)
  }
  return releases.sort(compareReleases)
}

/** Every pack's tag in the repository. */
export function discoverPacks(repoRoot: string): string[] {
  if (isEmptyRepository(repoRoot)) return []
  return listTags(repoRoot).filter((tag) => parsePackTag(tag) !== null)
}

/** The site's top-level path for packs, and so one a family may not be named after. */
export const RELEASES_PATH = 'releases'

/** What the address and the assets of a release are named from. */
export type ReleaseName = Pick<Release, 'tag' | 'family' | 'version'>

/**
 * The path one release of a specification has on the site for good, with no slash
 * at either end. A pack's version comes after a word that says it is a release,
 * because `/agent/v3.1.0/` would read as a version of agent (docs/adr/0091 §7).
 */
export function pinnedPath(release: ReleaseName): string {
  const { family, version } = release
  return isPacked(release) ? `${RELEASES_PATH}/v${version}/${family}` : `${family}/v${version}`
}

/** The URL a release's bundle is served from, and its own canonical `$id`. */
export function pinnedUrl(release: ReleaseName): string {
  return `${SCHEMA_ORIGIN}/${pinnedPath(release)}/${assetNames(release).bundle}`
}

/** The URL a release's own copy of an interface schema is served from. */
export function pinnedInterfaceUrl(release: ReleaseName, file: string): string {
  return `${SCHEMA_ORIGIN}/${pinnedPath(release)}/${interfaceName(file)}`
}

/** The moving major-version alias URL. */
export function aliasUrl(family: string, major: string): string {
  return bundleUrl(family, major)
}

/**
 * The asset names a release carries, by convention rather than by record. A pack
 * has a bundle for each family, and one archive (docs/adr/0091 §6).
 */
export function assetNames(release: ReleaseName): {
  readonly bundle: string
  readonly archive: string
} {
  return {
    bundle: `${release.family}.schema.json`,
    archive: `${isPacked(release) ? 'specifications-pack' : release.family}-v${release.version}.tar.gz`,
  }
}

/** The file that lists every other asset of a release, in `sha256sum` format. */
export const CHECKSUMS_FILE = 'SHA256SUMS'

/**
 * Every asset one tag attaches but its `SHA256SUMS`, from what the ledger records
 * under it: each bundle, and then the one archive.
 */
export function releaseAssets(
  recorded: readonly {
    readonly release: ReleaseName
    readonly entry: { readonly bundleSha256: string | null }
  }[],
): string[] {
  const bundles = recorded.filter(({ entry }) => entry.bundleSha256 !== null)
  return [
    ...bundles.map(({ release }) => assetNames(release).bundle),
    ...recorded.slice(0, 1).map(({ release }) => assetNames(release).archive),
  ]
}

/**
 * The same bundle under another identity.
 *
 * A pinned bundle is canonical; the alias a released major serves is its bytes
 * with `$id` restamped (docs/adr/0023 §7). Canonical JSON in, canonical JSON
 * out, so restamping an alias build with its pinned URL gives the pinned build
 * byte for byte, and the reverse.
 */
export function stampId(bytes: Buffer | string, url: string): string {
  const text = typeof bytes === 'string' ? bytes : bytes.toString('utf8')
  const doc = JSON.parse(text) as Json
  if (!isObject(doc)) throw new Error(`cannot stamp ${url}: bundle root must be an object`)
  return canonicalJson({ ...doc, $id: url })
}
