/**
 * Assemble the publication tree deployed to https://specifications.musher.dev.
 *
 * Two URL shapes per family:
 *
 *   /<family>/v2/<family>.schema.json        moving alias within the major
 *   /<family>/v2.0.0/<family>.schema.json    immutable, published once
 *
 * and the same two for each of its interface schemas, core's included, under the
 * name its `$id` gives it: `/agent/v2/agent-context` and
 * `/agent/v2.5.0/agent-context`. The registries are not served (docs/adr/0043 §9).
 *
 * A pack's own bytes are at `/releases/v<X.Y.Z>/<name>/` instead, in the same two
 * shapes, and an alias serves the newest release of either kind in which its
 * family is at that major (docs/adr/0091 §7).
 *
 * **Pinned paths are served from verified immutable release assets, never
 * from the working tree and never rebuilt.** Releases are enumerated from
 * `published.json`, and each pinned bundle is read only from what
 * `task site:fetch` verified against its GitHub release and the ledger's
 * `bundleSha256` (docs/adr/0023 §7). A pinned URL neither moves when `main`
 * moves nor disappears when a newer version ships. A released major's alias is
 * its newest pinned bundle with `$id` restamped; the working tree feeds the
 * alias only until the major has its first release. An interface schema is served
 * as released at both, since its `$id` already names the alias, and is served
 * only once released.
 *
 * The origin is Cloudflare Pages, so the cache contract is stated here rather
 * than in an edge rule this repository cannot see. `_headers` is generated from
 * the same enumeration that writes the tree (there is no second list of paths
 * to keep in step), and its rules are deliberately non-overlapping, because
 * Pages merges every matching rule and comma-joins duplicate header names
 * rather than letting the more specific one win. `assertNoOverlap` holds that
 * property over the paths actually written, not over the paths someone
 * remembered. See docs/adr/0012.
 *
 * The guarantee that the bytes themselves never change is checked offline by
 * `task check:published` and online by `task site:fetch`.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { isShallow, listTreeFiles, readBlobAtRef, readTreeAtRef } from '../lib/git.ts'
import {
  CATALOG_NAME,
  canonicalJson,
  discoverFamilies,
  exampleFiles,
  familyPaths,
  hasPart,
  inRepo,
  interfaceName,
  interfaceUrl,
  isExampleFile,
  type Json,
  RELEASE_CACHE_DIR,
  REPO_ROOT,
  REPO_URL,
  relativeToRepo,
  releaseDirPaths,
  requireFileAtRef,
  requireTreeAtRef,
  SITE_DIR,
} from '../lib/layout.ts'
import { escapeHtml, link, page, siteUrl } from '../render/html.ts'
import { type ProseContext, readOutline, renderProse } from '../render/prose.ts'
import { buildReference, renderReference } from '../render/reference.ts'
import { familyBundle } from '../schema/bundle.ts'
import { buildCatalog } from './catalog.ts'
import {
  allowPendingFromEnv,
  readCachedBundle,
  readCachedInterface,
  readPendingReleases,
} from './fetch.ts'
import { type InterfaceSchema, releasedInterfaces } from './interfaces.ts'
import {
  LEDGER_FILE,
  type LedgerEntry,
  packsOf,
  type RecordedRelease,
  readLedger,
  serializeLedger,
  taggedEntries,
} from './ledger.ts'
import { blobUrl, RESERVED_PATH, repoTarget, specPagePath, staysAsWritten } from './prose-links.ts'
import {
  aliasUrl,
  discoverReleases,
  isPacked,
  parsePackTag,
  pinnedPath,
  pinnedUrl,
  RELEASES_PATH,
  type Release,
  sha256,
  stampId,
} from './releases.ts'
import { unrecordedVersion } from './verify.ts'

export interface SiteOptions {
  readonly repoRoot: string
  readonly siteDir: string
  /** Where `site:fetch` cached verified release assets. Defaults to the repository's. */
  readonly cacheDir?: string
  /**
   * The draft window: leave out every release `site:fetch` recorded as pending.
   * Defaults to `ALLOW_PENDING_RELEASES=1`. Without it, a release with no
   * verified asset fails the build.
   */
  readonly allowPending?: boolean
}

export interface SiteResult {
  readonly pinned: number
  readonly aliases: number
  /** Interface schemas served at their `$id`. */
  readonly interfaces: number
  readonly pages: number
  readonly reference: number
  readonly rules: number
}

/** One `_headers` block: a path pattern, and the headers it sets on a match. */
export interface HeaderRule {
  /** A Cloudflare Pages source pattern. At most one splat, per their limit. */
  readonly source: string
  readonly headers: readonly string[]
}

const HEADERS_FILE = '_headers'
const NOT_FOUND_FILE = '404.html'
export const SITEMAP_FILE = 'sitemap.xml'
export const ROBOTS_FILE = 'robots.txt'
export const LLMS_FILE = 'llms.txt'

/**
 * Cloudflare Pages accepts at most 100 rules. Fail at a budget below that: a
 * file over the ceiling is rejected wholesale, and a deploy that silently
 * served every pinned path with the wrong cache policy would look like success.
 */
const MAX_HEADER_RULES = 100
const HEADER_RULE_BUDGET = 90
/** Cloudflare Pages' per-line limit, spacing and header name included. */
const MAX_HEADER_LINE = 2000

/** A pinned path is published once and never changes. Cache it for a year. */
const IMMUTABLE = 'Cache-Control: public, max-age=31536000, immutable'
/** An alias moves on release, and an inventory grows. Revalidate quickly. */
const REVALIDATE = 'Cache-Control: public, max-age=300, must-revalidate'

/** What json-schema.org serves for the same kind of document. */
const SCHEMA_TYPE = 'Content-Type: application/schema+json; charset=utf-8'

/**
 * Rules keyed on a path *shape* rather than on one published path.
 *
 * `/*` restates two headers Cloudflare Pages already sends by default. They are
 * pinned rather than inherited because README instructs editors and
 * browser-based validators to fetch these URLs cross-origin: that is a
 * guarantee this repository makes, and a guarantee resting on a vendor default
 * is one that can be withdrawn without a commit here.
 *
 * The three overlap freely with everything below, and with each other, because
 * no rule sets a header name another rule also sets, which is the only
 * property that matters when every match is merged.
 */
const SHAPE_RULES: readonly HeaderRule[] = [
  {
    source: '/*',
    headers: ['Access-Control-Allow-Origin: *', 'X-Content-Type-Options: nosniff'],
  },
  { source: '/*.schema.json', headers: [SCHEMA_TYPE] },
  {
    // Otherwise served as a download rather than shown.
    source: '/*.sha256',
    headers: ['Content-Type: text/plain; charset=utf-8'],
  },
]

function write(path: string, contents: string | Buffer): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents, 'utf8')
}

/** `sha256sum` output format, so `sha256sum -c` verifies a download unchanged. */
function checksumFile(hash: string, fileName: string): string {
  return `${hash}  ${fileName}\n`
}

/**
 * One rendered reference: a family at a version, and the bytes it describes.
 *
 * The bytes come from the ref the alias serves, never from the working tree,
 * so a released family's page describes its release. That bug is invisible
 * today: with no tags, a working-tree reference would pass every check and
 * start lying on the first release.
 *
 * A family that ships no schema (core) is a prose-only target: `bundle` and
 * `schemaPath` are null, and it renders a specification page and nothing else.
 */
interface ReferenceTarget {
  /** Exact dependency releases of the release being described. */
  readonly requires?: Readonly<Record<string, string>>
  readonly family: string
  readonly major: string
  /** `v1` for the moving alias, `v1.2.0` for an exact release. */
  readonly version: string
  /** How a page names the version: a pack's says nothing about the family's major. */
  readonly label: string
  /** Where the version is served, and its pages below `/reference/`: `component/v1`. */
  readonly path: string
  /** Null for a schema-less family. */
  readonly bundle: string | null
  readonly spec: string | null
  /** The family's validated example documents, at the same ref. */
  readonly examples: readonly ExampleDoc[]
  readonly ref: string
  /** The family's directory at `ref`: the ledger's `path` for a release. */
  readonly dir: string
  /** Null for a schema-less family: it has no schema URL to link. */
  readonly schemaPath: string | null
}

interface ExampleDoc {
  readonly name: string
  readonly body: string
}

interface PublishedVersion {
  readonly version: string
  readonly tag: string
  /** The family's own major, recorded for a pack, whose version does not say it. */
  readonly major?: string
  readonly url: string
  readonly sha256: string
}

/**
 * A schema-less family's major version: the ref its `/reference/<family>/<major>/spec/`
 * page reads, with no schema URL beside it.
 */
interface ProseLine {
  readonly family: string
  readonly major: string
  /** The newest tag in the major, or `main` while the major has no tag. */
  readonly ref: string
  readonly dir: string
}

/** A schema-less family's release: a tag, its prose, and any interface schemas. */
interface ProseRelease {
  readonly version: string
  readonly tag: string
  /** As in `PublishedVersion`. */
  readonly major?: string
}

/** An interface schema at its `$id`, and the newest release that published it. */
interface InterfaceAlias {
  readonly family: string
  readonly major: string
  readonly tag: string
  readonly schema: InterfaceSchema
  /** The verified bytes the address serves. */
  readonly bytes: Buffer
}

/** A major-version alias, and the ref whose prose it currently corresponds to. */
interface Alias {
  readonly family: string
  readonly major: string
  readonly path: string
  /** The tag the alias serves, or `main` while the major has no tag. */
  readonly ref: string
  readonly dir: string
}

/**
 * Cloudflare Pages' source matching, reduced to what this file emits: a literal
 * path, or a pattern with one greedy splat.
 */
export function matchesSource(source: string, path: string): boolean {
  const splat = source.indexOf('*')
  if (splat === -1) return source === path
  const head = source.slice(0, splat)
  const tail = source.slice(splat + 1)
  return path.length >= head.length + tail.length && path.startsWith(head) && path.endsWith(tail)
}

/** The one immutable rule a release's own address falls under. */
function pinnedSource(release: Release): string {
  return isPacked(release) ? `/${RELEASES_PATH}/*` : `/${release.family}/${release.major}.*`
}

function headerName(header: string): string {
  return header.slice(0, header.indexOf(':'))
}

/**
 * Fail if two rules that both match a published path set the same header.
 *
 * Pages has no notion of specificity: it applies every matching rule and joins
 * duplicate names with a comma, so a broad pinned-path rule plus a per-alias
 * override does not override anything; it emits
 * `Cache-Control: public, max-age=31536000, immutable, public, max-age=300,
 * must-revalidate` and the alias is cached for a year. This is checked against
 * the paths actually written, so a new artifact cannot quietly acquire a second
 * opinion about how long it may be cached.
 */
function assertNoOverlap(rules: readonly HeaderRule[], paths: readonly string[]): void {
  for (const path of paths) {
    const claimed = new Map<string, string>()
    for (const rule of rules) {
      if (!matchesSource(rule.source, path)) continue
      for (const header of rule.headers) {
        const name = headerName(header)
        const previous = claimed.get(name)
        if (previous !== undefined) {
          throw new Error(
            `${HEADERS_FILE}: ${path} matches both '${previous}' and '${rule.source}', and ` +
              `both set ${name}. Cloudflare Pages merges matching rules and comma-joins ` +
              'duplicate header names, so the result would be neither value.',
          )
        }
        claimed.set(name, rule.source)
      }
    }
  }
}

/** Serialize the rules, enforcing Cloudflare's two structural limits. */
export function renderHeaders(rules: readonly HeaderRule[]): string {
  if (rules.length > HEADER_RULE_BUDGET) {
    throw new Error(
      `${HEADERS_FILE} would carry ${rules.length} rules; the budget is ${HEADER_RULE_BUDGET} ` +
        `and Cloudflare Pages rejects a file over ${MAX_HEADER_RULES}. Collapse a path shape ` +
        'into a directory rule rather than raising the budget to the ceiling.',
    )
  }

  const lines: string[] = []
  for (const rule of rules) {
    if (lines.length > 0) lines.push('')
    lines.push(rule.source)
    for (const header of rule.headers) lines.push(`  ${header}`)
  }

  for (const line of lines) {
    if (line.length > MAX_HEADER_LINE) {
      throw new Error(
        `${HEADERS_FILE}: a line exceeds Cloudflare's ${MAX_HEADER_LINE}-character limit: ` +
          `${line.slice(0, 80)}…`,
      )
    }
  }

  return `${lines.join('\n')}\n`
}

export function assembleSite(options: SiteOptions): SiteResult {
  const { repoRoot, siteDir } = options

  const ledger = readLedger(repoRoot)
  const cacheDir = options.cacheDir ?? inRepo(repoRoot, RELEASE_CACHE_DIR)

  if (
    Object.keys(ledger.releases).length > 0 &&
    discoverReleases(repoRoot).length === 0 &&
    isShallow(repoRoot)
  ) {
    throw new Error(
      `${LEDGER_FILE} records released versions but no tags are present and this is a ` +
        'shallow clone. Run `git fetch --tags --unshallow`; deploying from here would ' +
        'unpublish every pinned version.',
    )
  }

  // `/reference/` is the generated reference's namespace, `/releases/` is the
  // packs' in it and at the root, and `discoverFamilies` accepts any
  // lowercase-kebab directory name. A family called `reference` would publish
  // into it and its pinned `/reference/v1.0.0/*` immutable rule would collide
  // with the namespace on Cache-Control. Refuse by name, so the failure says
  // what is wrong rather than reporting an overlapping splat.
  for (const name of [
    ...discoverFamilies(repoRoot).map((family) => family.name),
    ...Object.keys(ledger.releases).map((tag) => tag.split('/')[0] as string),
    ...Object.values(packsOf(ledger)).flatMap((pack) => Object.keys(pack)),
  ]) {
    if (name === RESERVED_PATH || name === RELEASES_PATH) {
      const owner = name === RESERVED_PATH ? 'the generated reference already owns' : 'packs own'
      throw new Error(
        `A family named ${name} would publish under /${name}/, which ${owner}. A family cannot ` +
          'be named after a reserved top-level path. See docs/adr/0017 and docs/adr/0091.',
      )
    }
  }

  rmSync(siteDir, { recursive: true, force: true })
  mkdirSync(siteDir, { recursive: true })

  /** Every path served, in URL form. `_headers` is checked against exactly this. */
  const served: string[] = []
  /** Cache-Control rules, one per published path or per pinned release. */
  const cacheRules: HeaderRule[] = []
  const pinnedSources = new Set<string>()

  const emit = (path: string, contents: string | Buffer): void => {
    write(join(siteDir, ...path.split('/')), contents)
    served.push(`/${path}`)
  }

  // ---------------------------------------------------------------------------
  // Pinned paths, from verified release assets only. Enumerated from the ledger,
  // so a family retired from the working tree keeps serving what it published.
  // ---------------------------------------------------------------------------
  const allowPending = options.allowPending ?? allowPendingFromEnv()
  const pendingReleases = allowPending ? readPendingReleases(cacheDir) : new Set<string>()
  const releases = taggedEntries(repoRoot, ledger).filter(({ release }) => {
    if (!pendingReleases.has(release.tag)) return true
    console.log(
      `  ! ${release.tag}: its GitHub release is not yet published, so it is not served in this build ` +
        '(ALLOW_PENDING_RELEASES=1)',
    )
    return false
  })
  const newestByMajor = new Map<string, { recorded: RecordedRelease; pinned: Buffer }>()
  const versionsByFamily = new Map<string, PublishedVersion[]>()
  const references: ReferenceTarget[] = []
  let pinned = 0

  // A schema-less family (core) publishes no document schema: no bundle at a
  // pinned path and no alias of one. Its releases are tracked apart from the
  // schema families' so neither can reach it by accident.
  const newestProseByMajor = new Map<string, RecordedRelease>()
  const proseReleasesByFamily = new Map<string, ProseRelease[]>()
  const proseLines: ProseLine[] = []

  const unverified = (tag: string): Error =>
    new Error(
      `${tag}: no verified release asset in ${relativeToRepo(cacheDir)}. Run ` +
        '`task site:fetch`. A pinned path is served only from bytes verified against its ' +
        `immutable GitHub release and ${LEDGER_FILE}.`,
    )

  /**
   * `spec.md` as it stood at a ref. On `main`, null where the working tree
   * carries none. Every other ref is a released tag, where a missing file means
   * the layout moved and throws rather than publishing a page with no prose.
   */
  const specAt = (family: string, major: string, ref: string, dir: string): string | null => {
    if (ref === 'main') {
      const local = discoverFamilies(repoRoot).find((f) => f.name === family && f.major === major)
      return local !== undefined && existsSync(local.specPath)
        ? readFileSync(local.specPath, 'utf8')
        : null
    }
    // At a tag, under the ledger's `path`, where the release lived then.
    const path = releaseDirPaths(dir).spec
    if (hasPart(family, major, 'spec')) {
      return requireFileAtRef(repoRoot, ref, path, `${family}/${major} spec.md`).toString('utf8')
    }
    return readBlobAtRef(repoRoot, ref, path)?.toString('utf8') ?? null
  }

  /**
   * The example documents as they stood at a ref.
   *
   * `check:examples` validates every one of these against its family's bundle,
   * and its docblock has always said they are "copied verbatim into the
   * documentation site". Until now nothing copied them, so the claim rested on
   * an intention. Reading them at the same ref as the schema is what keeps it
   * true for a released version as well as for `main`.
   */
  const examplesAt = (family: string, major: string, ref: string, dir: string): ExampleDoc[] => {
    if (ref === 'main') {
      const local = discoverFamilies(repoRoot).find((f) => f.name === family && f.major === major)
      if (local === undefined) return []
      return exampleFiles(local).map((path) => ({
        name: basename(path),
        body: readFileSync(path, 'utf8'),
      }))
    }
    const examples = releaseDirPaths(dir).examples
    const files = hasPart(family, major, 'examples')
      ? requireTreeAtRef(repoRoot, ref, examples, `${family}/${major} examples`)
      : listTreeFiles(repoRoot, ref, examples)
    const snapshot =
      files.length === 0 ? new Map<string, Buffer>() : readTreeAtRef(repoRoot, ref, examples)
    return files
      .filter(isExampleFile)
      .sort()
      .map((path) => {
        const blob = snapshot.get(path)
        return {
          name: path.slice(examples.length + 1),
          body: blob === undefined ? '' : blob.toString('utf8'),
        }
      })
      .filter((example) => example.body !== '')
  }

  for (const recorded of releases) {
    const { release, entry } = recorded
    const dir = pinnedPath(release)
    const label = isPacked(release)
      ? `${release.major} (release ${release.version})`
      : `v${release.version}`
    const major = isPacked(release) ? { major: release.major } : {}
    if (entry.bundleSha256 === null) {
      references.push({
        family: release.family,
        major: release.major,
        version: `v${release.version}`,
        label,
        path: dir,
        bundle: null,
        spec: specAt(release.family, release.major, release.tag, entry.path),
        examples: [],
        requires: entry.requires,
        ref: release.tag,
        dir: entry.path,
        schemaPath: null,
      })
      newestProseByMajor.set(`${release.family}/${release.major}`, recorded)
      proseReleasesByFamily.set(release.family, [
        ...(proseReleasesByFamily.get(release.family) ?? []),
        { version: release.version, tag: release.tag, ...major },
      ])
      console.log(`  ✓ ${specPagePath(dir)} (prose only)`)
      continue
    }

    const pinnedBytes = readCachedBundle(cacheDir, release, entry.bundleSha256)
    if (pinnedBytes === null) throw unverified(release.tag)
    const fileName = `${release.family}.schema.json`

    emit(`${dir}/${fileName}`, pinnedBytes)
    // Computed from the verified bytes, not copied from the ledger.
    emit(`${dir}/${fileName}.sha256`, checksumFile(sha256(pinnedBytes), fileName))
    // One rule for the major, not one per release, so a release never costs a
    // rule. `v2.*` holds every exact version of the major and its sidecar, and
    // never the alias: `/<family>/v2/` has a slash where the pattern has a dot.
    // An unreleased version matches too, but Pages serves every 404 `no-store`.
    // Nothing but packs is under `/releases/`, so one rule holds them all.
    pinnedSources.add(pinnedSource(release))
    console.log(`  ✓ /${dir}/${fileName} (immutable)`)
    pinned += 1

    references.push({
      family: release.family,
      major: release.major,
      version: `v${release.version}`,
      label,
      path: dir,
      // The verified bytes this path serves; prose and examples at the tag.
      bundle: pinnedBytes.toString('utf8'),
      spec: specAt(release.family, release.major, release.tag, entry.path),
      examples: examplesAt(release.family, release.major, release.tag, entry.path),
      requires: entry.requires,
      ref: release.tag,
      dir: entry.path,
      schemaPath: `/${dir}/${fileName}`,
    })

    // `releases` is sorted oldest-first, so the last write per major wins.
    newestByMajor.set(`${release.family}/${release.major}`, { recorded, pinned: pinnedBytes })
    versionsByFamily.set(release.family, [
      ...(versionsByFamily.get(release.family) ?? []),
      {
        version: release.version,
        tag: release.tag,
        ...major,
        url: pinnedUrl(release),
        sha256: entry.bundleSha256,
      },
    ])
  }

  // ---------------------------------------------------------------------------
  // Interface schemas, each from its own family's archive. An `$id` serves the
  // newest release that published it, so it resolves for as long as any does.
  // ---------------------------------------------------------------------------
  /** By `pinnedPath`: the specifications of a pack share its tag. */
  const interfacesByPath = new Map<string, readonly InterfaceSchema[]>()
  const interfaceAliases = new Map<string, InterfaceAlias>()
  /** Content-Type rules: an address with no extension has no type of its own. */
  const typeRules = new Map<string, HeaderRule>()

  for (const recorded of releases) {
    const { release } = recorded
    const { tag, family, major } = release
    const schemas = releasedInterfaces(repoRoot, recorded)
    if (schemas.length === 0) continue
    interfacesByPath.set(pinnedPath(release), schemas)
    pinnedSources.add(pinnedSource(release))
    for (const schema of schemas) {
      const bytes = readCachedInterface(cacheDir, release, schema)
      if (bytes === null) throw unverified(tag)
      const path = servedPath(schema.url)
      emit(path, bytes)
      emit(`${path}.sha256`, checksumFile(sha256(bytes), basename(path)))
      interfaceAliases.set(schema.id, { family, major, tag, schema, bytes })
      if (!isPacked(release)) continue
      // One rule for the name in every pack, as the alias has one below.
      const source = `/${RELEASES_PATH}/*/${family}/${interfaceName(schema.file)}`
      typeRules.set(source, { source, headers: [SCHEMA_TYPE] })
    }
    console.log(`  ✓ /${pinnedPath(release)}/ (${schemas.length} interface schema(s), immutable)`)
  }

  for (const [id, { family, major, tag, schema, bytes }] of interfaceAliases) {
    const path = servedPath(id)
    emit(path, bytes)
    cacheRules.push({ source: `/${path}`, headers: [REVALIDATE] })
    // One rule for the `$id` and for each release the family made by itself. It stops at the
    // name, so a checksum beside it keeps the type of a checksum.
    const source = `/${servedPath(interfaceUrl(family, `${major}*`, schema.file))}`
    typeRules.set(source, { source, headers: [SCHEMA_TYPE] })
    console.log(`  ✓ /${path} (interface schema → ${tag})`)
  }

  // ---------------------------------------------------------------------------
  // Aliases. A major that has released serves its newest release; one that has
  // not serves the working tree, which is what this repository publishes before
  // its first tag, so nothing regresses pre-release, and the alias stops
  // tracking `main` automatically the moment a family is tagged.
  // ---------------------------------------------------------------------------
  const aliases: Alias[] = []

  const requiresAt = (family: string, ref: string): LedgerEntry['requires'] =>
    releases.find(({ release }) => release.tag === ref && release.family === family)?.entry.requires

  const writeAlias = (
    family: string,
    major: string,
    contents: string,
    ref: string,
    origin: string,
    dir: string,
  ): void => {
    const path = `${family}/${major}/${family}.schema.json`
    emit(path, contents)
    cacheRules.push({ source: `/${path}`, headers: [REVALIDATE] })
    aliases.push({ family, major, path: `/${path}`, ref, dir })
    references.push({
      family,
      major,
      version: major,
      label: major,
      path: `${family}/${major}`,
      requires: requiresAt(family, ref),
      bundle: contents,
      spec: specAt(family, major, ref, dir),
      examples: examplesAt(family, major, ref, dir),
      ref,
      dir,
      schemaPath: `/${path}`,
    })
    console.log(`  ✓ /${path} (alias → ${origin})`)
  }

  for (const [key, { recorded, pinned: bytes }] of newestByMajor) {
    const [family, major] = key.split('/') as [string, string]
    // The newest verified pinned bundle under the alias identity: the same
    // bytes but for `$id`, so the alias cannot describe anything unreleased.
    const { release, entry } = recorded
    writeAlias(
      family,
      major,
      stampId(bytes, aliasUrl(family, major)),
      release.tag,
      release.tag,
      entry.path,
    )
  }

  const writeProseLine = (
    family: string,
    major: string,
    ref: string,
    origin: string,
    dir: string,
  ): void => {
    const spec = specAt(family, major, ref, dir)
    if (spec === null) {
      console.log(`  · ${family}/${major}: no spec.md, skipped`)
      return
    }
    proseLines.push({ family, major, ref, dir })
    references.push({
      family,
      major,
      version: major,
      label: major,
      path: `${family}/${major}`,
      requires: requiresAt(family, ref),
      bundle: null,
      spec,
      examples: [],
      ref,
      dir,
      schemaPath: null,
    })
    console.log(`  ✓ /${RESERVED_PATH}/${family}/${major}/spec/ (prose only → ${origin})`)
  }

  for (const [key, { release, entry }] of newestProseByMajor) {
    const [family, major] = key.split('/') as [string, string]
    writeProseLine(family, major, release.tag, release.tag, entry.path)
  }

  for (const family of discoverFamilies(repoRoot)) {
    const workingDir = familyPaths(family.name, family.major).dir
    if (!hasPart(family.name, family.major, 'schema')) {
      if (newestProseByMajor.has(`${family.name}/${family.major}`)) continue
      writeProseLine(family.name, family.major, 'main', 'working tree', workingDir)
      continue
    }
    if (newestByMajor.has(`${family.name}/${family.major}`)) continue
    // Built in memory from the working tree's sources: nothing needs to have
    // run `task bundle` first, and no tracked bundle exists to read.
    const bundle = familyBundle(family)
    if (bundle === null) {
      console.log(`  · ${family.name}/${family.major}: no schema modules authored, skipped`)
      continue
    }
    writeAlias(family.name, family.major, bundle, 'main', 'working tree', workingDir)
  }

  // ---------------------------------------------------------------------------
  // Inventories.
  // ---------------------------------------------------------------------------
  const inventoried = new Set<string>()
  for (const [family, versions] of [...versionsByFamily, ...proseReleasesByFamily]) {
    const interfacesOf = ({ tag, version }: ProseRelease) =>
      interfacesByPath.get(pinnedPath({ tag, family, version }))
    // Core has something to inventory only once a release carries an interface schema.
    if (!versionsByFamily.has(family) && !versions.some(interfacesOf)) continue
    emit(
      `${family}/versions.json`,
      canonicalJson({
        family,
        latest: versions.at(-1)?.version ?? null,
        versions: versions.map((version) => {
          const interfaces = interfacesOf(version)
          if (interfaces === undefined) return { ...version }
          return {
            ...version,
            interfaces: interfaces.map(({ id, url, sha256 }) => ({ id, url, sha256 })),
          }
        }),
      }),
    )
    inventoried.add(family)
    cacheRules.push({ source: `/${family}/versions.json`, headers: [REVALIDATE] })
    console.log(`  ✓ /${family}/versions.json (${versions.length} version(s))`)
  }

  // The ledger is published so a consumer can verify a vendored copy offline
  // without a checkout.
  emit(LEDGER_FILE, serializeLedger(ledger))
  cacheRules.push({ source: `/${LEDGER_FILE}`, headers: [REVALIDATE] })

  // Each family's entry is deliberately tag-independent: it names the alias URL,
  // which is the same on a checkout that carries no tags at all. An interface
  // schema is listed because this build serves it.
  const servedInterfaces = [...interfaceAliases.values()]
  emit(CATALOG_NAME, canonicalJson(buildCatalog(repoRoot, servedInterfaces)))
  cacheRules.push({ source: `/${CATALOG_NAME}`, headers: [REVALIDATE] })
  console.log(`  ✓ /${CATALOG_NAME}`)

  // ---------------------------------------------------------------------------
  // The human entry point. Generated rather than committed for the reason
  // `docs/traceability.md` is: a page someone has to remember to update is a
  // page that is wrong. The registry index stays thin; the reference below it
  // carries the field-level detail, and nothing either emits is normative.
  // See docs/adr/0017.
  // ---------------------------------------------------------------------------
  const proseFamilies = new Set([
    ...proseLines.map((line) => line.family),
    ...proseReleasesByFamily.keys(),
  ])
  const families = [
    ...new Set([...aliases.map((a) => a.family), ...versionsByFamily.keys(), ...proseFamilies]),
  ]
    .sort()
    .sort((a, b) => familyOrder(a) - familyOrder(b))
  let pages = 0

  emit(
    'index.html',
    renderIndex(
      families,
      aliases,
      versionsByFamily,
      proseLines,
      proseReleasesByFamily,
      references,
      inventoried,
    ),
  )
  pages += 1
  for (const family of families) {
    const interfaces = servedInterfaces.filter((served) => served.family === family)
    if (proseFamilies.has(family)) {
      emit(
        `${family}/index.html`,
        renderProseFamilyIndex(
          family,
          proseLines.filter((line) => line.family === family),
          proseReleasesByFamily.get(family) ?? [],
          interfaces,
          inventoried.has(family),
        ),
      )
      pages += 1
      continue
    }
    emit(
      `${family}/index.html`,
      renderFamilyIndex(
        family,
        aliases.filter((a) => a.family === family),
        versionsByFamily.get(family) ?? [],
        references,
        interfaces,
      ),
    )
    pages += 1
  }
  emit(NOT_FOUND_FILE, renderNotFound())
  pages += 1
  console.log(`  ✓ ${pages} page(s)`)

  // ---------------------------------------------------------------------------
  // The generated reference. A separate top-level namespace rather than a page
  // inside `/<family>/v<X.Y.Z>/`, because that directory is immutable for a
  // year: a rendering must stay fixable, while the bytes it describes must not.
  // Takes no `_headers` rule, exactly as the index pages do not.
  // ---------------------------------------------------------------------------
  const workingMajors = new Map(discoverFamilies(repoRoot).map((f) => [f.name, f.major]))
  const rendered = [...references].sort((a, b) =>
    `${a.family}/${a.version}`.localeCompare(`${b.family}/${b.version}`),
  )
  for (const target of rendered) {
    const base = `${RESERVED_PATH}/${target.path}`
    const prosePath = target.spec === null ? null : specPagePath(target.path)
    const context: ProseContext | null =
      target.spec === null
        ? null
        : {
            base: `/${base}/spec/`,
            outline: readOutline(target.spec),
            resolveLink: linkResolver(target, rendered, workingMajors),
          }

    if (target.bundle === null || target.schemaPath === null) {
      // Prose only: no field reference, no examples, no schema to link.
      if (target.spec === null || context === null) continue
      emit(
        `${base}/spec/index.html`,
        page(
          `${target.family} ${target.label} specification`,
          [
            `<p class="muted">${link(`/${RESERVED_PATH}/`, 'Reference')} / ${escapeHtml(target.family)} ` +
              `/ ${escapeHtml(target.label)}</p>`,
            renderProse(target.spec, context, `${target.family}/${target.major}/spec.md`),
            `<footer>${link(proseUrl(target.dir, target.ref), 'Source')}</footer>`,
          ].join('\n'),
          {
            path: `/${base}/spec/`,
            description: specDescription(target.family, target.label),
          },
        ),
      )
      continue
    }
    const schemaPath = target.schemaPath

    if (target.spec !== null) {
      emit(
        `${base}/spec/index.html`,
        page(
          `${target.family} ${target.label} specification`,
          [
            `<p class="muted">${link(`/${base}/`, 'Reference')} / ${escapeHtml(target.family)} ` +
              `/ ${escapeHtml(target.label)}</p>`,
            renderProse(target.spec, context, `${target.family}/${target.major}/spec.md`),
            `<footer>${link(`/${base}/`, 'Field reference')} · ` +
              `${link(schemaPath, 'JSON Schema')} · ` +
              `${link(proseUrl(target.dir, target.ref), 'Source')}</footer>`,
          ].join('\n'),
          {
            path: `/${base}/spec/`,
            description: specDescription(target.family, target.label),
          },
        ),
      )
    }

    const examplesPath = target.examples.length === 0 ? null : `/${base}/examples/`
    if (examplesPath !== null) {
      emit(`${base}/examples/index.html`, renderExamples(target, base, schemaPath))
    }

    const model = buildReference(JSON.parse(target.bundle) as Json, target.family, target.label)
    emit(
      `${base}/index.html`,
      page(
        `${model.title} (${target.label})`,
        renderReference(model, {
          schemaPath,
          prosePath,
          examplesPath,
          sourceUrl: proseUrl(target.dir, target.ref),
          links: context,
        }),
        {
          path: `/${base}/`,
          description:
            `A field-by-field reference for the ${target.family} ${target.label} JSON Schema, ` +
            'generated from the bundle it describes.',
        },
      ),
    )
    for (const notice of model.notes) console.log(`  · ${target.family}: ${notice}`)
  }
  emit(`${RESERVED_PATH}/index.html`, renderReferenceIndex(rendered))
  console.log(`  ✓ /${RESERVED_PATH}/ (${rendered.length} reference(s))`)

  // ---------------------------------------------------------------------------
  // Discovery: robots.txt, the sitemap and llms.txt. The sitemap is derived
  // from `served`, so a page cannot be emitted without being listed. The
  // not-found page is not a page anyone should land on, so it is left out.
  // Like the pages, these take no `_headers` rule: Pages already types `.txt`
  // and `.xml` and serves them `max-age=0, must-revalidate`.
  // ---------------------------------------------------------------------------
  const indexable = served
    .filter((path) => path.endsWith('.html') && path !== `/${NOT_FOUND_FILE}`)
    .map(pageUrlPath)
    .sort()
  emit(SITEMAP_FILE, renderSitemap(indexable))
  emit(ROBOTS_FILE, renderRobots())
  emit(LLMS_FILE, renderLlms(families, aliases, rendered))
  console.log(`  ✓ /${SITEMAP_FILE} (${indexable.length} page(s)), /${ROBOTS_FILE}, /${LLMS_FILE}`)

  // The pages take no rule of their own. Cloudflare Pages already serves an
  // uncontested asset as `public, max-age=0, must-revalidate`, which is what an
  // index wants; and a rule would have to guess whether the request path is
  // `/component/` or `/component/index.html`, since Pages redirects between the
  // two. Adding one would buy nothing and could miss.

  // ---------------------------------------------------------------------------
  // The cache contract.
  // ---------------------------------------------------------------------------
  for (const source of pinnedSources) cacheRules.push({ source, headers: [IMMUTABLE] })
  const bySource = (a: HeaderRule, b: HeaderRule) => a.source.localeCompare(b.source)
  const rules = [
    ...SHAPE_RULES,
    ...[...typeRules.values()].sort(bySource),
    ...cacheRules.sort(bySource),
  ]
  assertNoOverlap(rules, served)
  write(join(siteDir, HEADERS_FILE), renderHeaders(rules))
  console.log(`  ✓ /${HEADERS_FILE} (${rules.length} rule(s))`)

  const unrecorded = unrecordedVersion(repoRoot)
  if (unrecorded !== null)
    console.log(`  · the pack ${unrecorded} is proposed, and neither tagged nor recorded`)

  return {
    pinned,
    aliases: aliases.length,
    interfaces: interfaceAliases.size,
    pages,
    reference: rendered.length,
    rules: rules.length,
  }
}

// =============================================================================
// Pages
// =============================================================================

/**
 * Rewrite a relative link out of `spec.md` into one this origin can serve.
 *
 * Three shapes, and a fourth that fails the build. Another family's prose
 * becomes a link into its own rendered page at the version this release was
 * built against, which is the same pack's in a pack, so a reader following a
 * cross-family citation stays on the site. Everything else inside
 * the repository becomes a blob URL at the ref being described, so it resolves
 * to what this page describes rather than to `main`. A target that matches
 * neither throws: `check:links` exists because a citation that still looks like
 * a link and goes nowhere is worse than none, and generated output earns the
 * same rule.
 */
function linkResolver(
  target: ReferenceTarget,
  rendered: readonly ReferenceTarget[],
  /** The major version each family of the working tree is at. */
  workingMajors: ReadonlyMap<string, string>,
): (href: string) => string {
  const { spec } = releaseDirPaths(target.dir)
  return (href: string): string => {
    if (staysAsWritten(href)) return href
    const link = repoTarget(spec, href)

    if (link.family !== null) {
      const { family } = link
      const required = target.requires?.[family]
      // A pack holds more than a family requires, each at the pack's own version.
      const pinned = required ?? parsePackTag(target.ref)
      const peer =
        pinned !== null
          ? rendered.find((r) => r.family === family && r.version === `v${pinned}`)
          : target.ref === 'main'
            ? rendered.find((r) => r.family === family && r.version === workingMajors.get(family))
            : rendered.find((r) => r.family === family && r.ref === target.ref)
      if (required !== undefined && peer?.spec == null)
        throw new Error(
          `${target.ref}: missing reference for pinned dependency ${family}/v${required}`,
        )
      if (peer !== undefined) return `${specPagePath(peer.path)}${link.suffix}`
    }

    return blobUrl(target.ref, link)
  }
}

/**
 * A family's example documents, verbatim.
 *
 * Verbatim is the point: `check:examples` validates exactly these bytes against
 * the bundle on the same commit, so what a reader copies is what CI proved
 * valid. Reformatting them here would publish something nothing had checked.
 */
function renderExamples(target: ReferenceTarget, base: string, schemaPath: string): string {
  const blocks = target.examples.map((example) =>
    [
      `<h2 id="${escapeHtml(example.name)}">${escapeHtml(example.name)}</h2>`,
      `<pre><code>${escapeHtml(example.body)}</code></pre>`,
    ].join('\n'),
  )

  return page(
    `${target.family} ${target.label} examples`,
    [
      `<p class="muted">${link(`/${base}/`, 'Reference')} / ${escapeHtml(target.family)} ` +
        `/ ${escapeHtml(target.label)}</p>`,
      `<h1>${escapeHtml(target.family)} examples</h1>`,
      '<p class="lead">Every example below is validated against the schema on this page ' +
        'in CI, so an example that does not validate fails the build rather than shipping.</p>',
      `<nav class="toc">${target.examples
        .map((e) => `<a href="#${encodeURIComponent(e.name)}">${escapeHtml(e.name)}</a>`)
        .join('')}</nav>`,
      ...blocks,
      `<footer>${[link(`/${base}/`, 'Field reference'), link(schemaPath, 'JSON Schema')].join(
        ' · ',
      )}</footer>`,
    ].join('\n'),
    {
      path: `/${base}/examples/`,
      description:
        `Example ${target.family} ${target.label} documents, each validated against ` +
        'its JSON Schema in CI.',
    },
  )
}

/** The reference's own index: every family and version rendered. */
function renderReferenceIndex(rendered: readonly ReferenceTarget[]): string {
  const rows = rendered
    .map((target) => {
      // A prose-only target has no field reference page to name it; its row
      // points at the specification instead.
      const base = `/${RESERVED_PATH}/${target.path}/`
      const home = target.schemaPath === null ? specPagePath(target.path) : base
      return (
        `<tr><td>${link(home, target.family)}</td>` +
        `<td><code>${escapeHtml(target.label)}</code></td>` +
        `<td>${target.spec === null ? '<span class="muted">—</span>' : link(specPagePath(target.path), 'specification')}</td>` +
        `<td>${target.examples.length === 0 ? '<span class="muted">—</span>' : link(`${base}examples/`, `${target.examples.length}`)}</td>` +
        `<td>${target.schemaPath === null ? '<span class="muted">—</span>' : link(target.schemaPath, 'schema')}</td></tr>`
      )
    })
    .join('')

  return page(
    'Musher schema reference',
    [
      `<p class="muted">${link('/', 'Specifications')} / reference</p>`,
      '<h1>Musher schema reference</h1>',
      '<p class="lead">A field-by-field reference for each document family, generated from the ' +
        "schema bundle it describes, beside that family's specification.</p>",
      '<table><thead><tr><th>Family</th><th>Version</th><th>Specification</th>' +
        '<th>Examples</th><th>Schema</th></tr></thead><tbody>' +
        rows +
        '</tbody></table>',
      '<p class="muted">Generated from the bytes each version serves, and informative. The ' +
        'specification and the schema bundle are what govern.</p>',
      `<footer>${link('/', 'Index')}</footer>`,
    ].join('\n'),
    {
      path: `/${RESERVED_PATH}/`,
      description:
        'A field-by-field reference for each Musher document family, generated from its ' +
        'schema bundle, beside its specification.',
    },
  )
}

/** The description of a rendered specification page. */
function specDescription(family: string, version: string): string {
  return `The ${family} ${version} specification: the rules a Musher ${family} document follows.`
}

/** A `spec.md` on GitHub, at the ref the reader is actually looking at, under that ref's directory. */
function proseUrl(dir: string, ref: string): string {
  return `${REPO_URL}/blob/${ref}/${releaseDirPaths(dir).spec}`
}

const FAMILY_PURPOSE: Readonly<Record<string, string>> = {
  component: 'Define a reusable workload and its configuration contract.',
  blueprint: 'Compose components into an application with explicit bindings.',
  listing: 'Describe a component or blueprint for the catalog.',
  agent: 'Describe an agent: who it is, where it is reached and what it should be given.',
  desk: 'Describe a desk: an area of work agents staff, its charter, work and access.',
  project: 'Mark a directory as a Musher project, and name it.',
  'computer-template': 'Say what a computer an agent works on is built from.',
  model: 'Describe an AI model: what it can do, its limits, its terms and how to run it.',
  core: 'Shared rules for document authors and specification implementers.',
}

function familyPurpose(family: string): string {
  return FAMILY_PURPOSE[family] ?? 'Read this document specification.'
}

/** What this host is, in one sentence: the index's description and `llms.txt`'s summary. */
const SITE_SUMMARY =
  'The Musher document specifications and their JSON Schema 2020-12 bundles, with a ' +
  'field-by-field reference and validated examples for each document family.'

/** The path a published URL is served at, as `emit` takes it: no leading slash. */
function servedPath(url: string): string {
  return new URL(url).pathname.slice(1)
}

/** A served HTML path in the form a reader requests it: `/x/index.html` is `/x/`. */
function pageUrlPath(served: string): string {
  return served.endsWith('/index.html') ? served.slice(0, -'index.html'.length) : served
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Every indexable page, absolute. No `<lastmod>`: a page is regenerated on
 * every deploy from refs whose dates say nothing about when its content last
 * changed, and a date that is not true teaches a crawler to ignore the field.
 */
export function renderSitemap(paths: readonly string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...paths.map((path) => `  <url><loc>${escapeXml(siteUrl(path))}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n')
}

function renderRobots(): string {
  return ['User-agent: *', 'Allow: /', '', `Sitemap: ${siteUrl(`/${SITEMAP_FILE}`)}`, ''].join('\n')
}

/**
 * `llms.txt`, in the format https://llmstxt.org/ proposes: an H1, a blockquote
 * summary, and sections of links. It lists the moving line of each family (its specification, its
 * field reference and its alias schema) rather than every pinned release,
 * which `versions.json` already inventories.
 */
function renderLlms(
  families: readonly string[],
  aliases: readonly Alias[],
  rendered: readonly ReferenceTarget[],
): string {
  const moving = rendered.filter((target) => target.version === target.major)
  const specs = families.flatMap((family) =>
    moving
      .filter((target) => target.family === family && target.spec !== null)
      .map(
        (target) =>
          `- [${target.family} ${target.version} specification](${siteUrl(`/${RESERVED_PATH}/${target.family}/${target.version}/spec/`)}): ${familyPurpose(target.family)}`,
      ),
  )
  const references = families.flatMap((family) =>
    moving
      .filter((target) => target.family === family && target.schemaPath !== null)
      .map(
        (target) =>
          `- [${target.family} ${target.version} field reference](${siteUrl(`/${RESERVED_PATH}/${target.family}/${target.version}/`)}): every field of the schema, beside the specification`,
      ),
  )
  const schemas = families.flatMap((family) =>
    aliases
      .filter((alias) => alias.family === family)
      .map(
        (alias) =>
          `- [${alias.family} ${alias.major} JSON Schema](${siteUrl(alias.path)}): JSON Schema 2020-12 bundle; moves within the major, so pin an exact version in automation`,
      ),
  )
  const section = (heading: string, lines: readonly string[]): string[] =>
    lines.length === 0 ? [] : [`## ${heading}`, '', ...lines, '']
  return [
    '# Musher specifications',
    '',
    `> ${SITE_SUMMARY}`,
    '',
    'The specification prose is normative; the field reference and examples are informative. ' +
      'Every exact-version schema URL is immutable.',
    '',
    ...section('Specifications', specs),
    ...section('Field reference', references),
    ...section('JSON Schemas', schemas),
    ...section('Optional', [
      `- [Schema catalog](${siteUrl(`/${CATALOG_NAME}`)}): editor discovery catalog naming each family's schema URL`,
      `- [Publication ledger](${siteUrl(`/${LEDGER_FILE}`)}): every released version and its SHA-256`,
      `- [Source repository](${REPO_URL}): the normative Markdown, schema sources and conformance suite`,
    ]),
  ].join('\n')
}

function familyOrder(family: string): number {
  const order = [
    'component',
    'blueprint',
    'listing',
    'agent',
    'desk',
    'project',
    'computer-template',
    'model',
    'core',
  ]
  const index = order.indexOf(family)
  return index === -1 ? order.length : index
}

function renderIndex(
  families: readonly string[],
  aliases: readonly Alias[],
  versionsByFamily: ReadonlyMap<string, readonly PublishedVersion[]>,
  proseLines: readonly ProseLine[],
  proseReleasesByFamily: ReadonlyMap<string, readonly ProseRelease[]>,
  references: readonly ReferenceTarget[],
  /** The families with a `versions.json`. */
  inventoried: ReadonlySet<string>,
): string {
  const muted = '<span class="muted">—</span>'
  const rows = families.map((family) => {
    const lines = proseLines.filter((line) => line.family === family)
    const proseReleases = proseReleasesByFamily.get(family)
    if (lines.length > 0 || proseReleases !== undefined) {
      // A schema-less family: no alias of a document schema.
      const line = newestMajor(lines)
      const latest = proseReleases?.[proseReleases.length - 1]
      return [
        '<tr>',
        `<td>${link(`/${family}/`, family)}</td>`,
        `<td>${muted}</td>`,
        `<td>${latest === undefined ? '<span class="muted">unreleased</span>' : escapeHtml(latest.version)}</td>`,
        `<td>${inventoried.has(family) ? link(`/${family}/versions.json`, 'versions.json') : muted}</td>`,
        `<td>${line === undefined ? muted : link(proseUrl(line.dir, line.ref), 'spec.md')}</td>`,
        `<td>${line === undefined ? muted : link(`/${RESERVED_PATH}/${family}/${line.major}/spec/`, 'specification')}</td>`,
        '</tr>',
      ].join('')
    }
    // The newest major, not the first: `aliases` arrives in release order, so
    // once a family has both v1 and v2 the first entry is the older one.
    const alias = newestMajor(aliases.filter((a) => a.family === family))
    const versions = versionsByFamily.get(family) ?? []
    const latest = versions[versions.length - 1]
    return [
      '<tr>',
      `<td>${link(`/${family}/`, family)}</td>`,
      `<td>${alias === undefined ? '<span class="muted">—</span>' : `<code>${link(alias.path, alias.path)}</code>`}</td>`,
      `<td>${latest === undefined ? '<span class="muted">unreleased</span>' : escapeHtml(latest.version)}</td>`,
      `<td>${versions.length === 0 ? '<span class="muted">—</span>' : link(`/${family}/versions.json`, 'versions.json')}</td>`,
      `<td>${alias === undefined ? '<span class="muted">—</span>' : link(proseUrl(alias.dir, alias.ref), 'spec.md')}</td>`,
      `<td>${alias === undefined ? '<span class="muted">—</span>' : link(`/${RESERVED_PATH}/${family}/${alias.major}/`, 'reference')}</td>`,
      '</tr>',
    ].join('')
  })

  return page(
    'Musher specifications',
    [
      '<h1>Musher specifications</h1>',
      '<p class="lead">The Musher document specifications and their JSON Schema 2020-12 bundles.',
      'This host serves the schemas and the rendered specifications; the normative Markdown,',
      'the conformance suite and the publication ledger live in',
      `${link(REPO_URL, 'musher-dev/specifications')}.</p>`,
      ...families.map((family) => {
        const alias = newestMajor(aliases.filter((a) => a.family === family))
        const line = newestMajor(proseLines.filter((l) => l.family === family))
        const major = alias?.major ?? line?.major
        const examples = references.find((r) => r.family === family && r.version === major)
          ?.examples.length
        const version =
          versionsByFamily.get(family)?.at(-1)?.version ??
          proseReleasesByFamily.get(family)?.at(-1)?.version
        return (
          `<section><h2>${link(`/${family}/`, family)}</h2>` +
          `<p>${escapeHtml(FAMILY_PURPOSE[family] ?? 'Read this document specification.')}</p>` +
          `<p class="muted">Document format: ${escapeHtml(major ?? 'historical')} · ${version ? `Latest release: ${escapeHtml(version)}` : 'Status: pre-stable / unreleased'}</p>` +
          (major === undefined
            ? ''
            : `<p>${link(`/reference/${family}/${major}/${alias ? '' : 'spec/'}`, alias ? 'Read field reference' : 'Read specification')}${examples ? ` · ${link(`/reference/${family}/${major}/examples/`, 'View examples')}` : ''}${alias ? ` · ${link(alias.path, 'JSON Schema')}` : ''} · ${link(`/${family}/`, 'Versions and downloads')}</p>`) +
          '</section>'
        )
      }),
      `<p>${link(`${REPO_URL}/blob/main/docs/using-schemas.md`, 'Set up your editor')}</p>`,
      '<h2>Versions and downloads</h2>',
      '<table>',
      '<thead><tr><th>Family</th><th>Current schema URL</th><th>Latest release</th><th>Downloads</th>',
      '<th>Specification source</th><th>Reference</th></tr></thead>',
      `<tbody>${rows.join('')}</tbody>`,
      '</table>',
      '<p>An alias moves within its major version as backward-compatible additions ship.',
      'Automation must pin an exact version instead. Those paths are served from verified',
      'immutable release assets, carry an <code>$id</code> naming that exact URL, and never change.</p>',
      `<p>The ${link(`/${RESERVED_PATH}/`, 'reference')} explains each family field by field, ` +
        'beside its specification. It is generated from the bytes each version serves, and is ' +
        'informative; the specification and the bundle are what govern.</p>',
      `<footer>${[
        link('/catalog.json', 'catalog.json'),
        link('/published.json', 'published.json'),
        link(`${REPO_URL}/releases`, 'releases'),
        link(`${REPO_URL}/blob/main/LICENSE`, 'Apache-2.0'),
      ].join(' · ')}</footer>`,
    ].join('\n'),
    { path: '/', description: SITE_SUMMARY },
  )
}

/**
 * The interface schemas a family serves, each at its `$id`. Exact releases are
 * left to `versions.json`: a table of every one of them would bury these.
 */
function renderInterfaces(family: string, interfaces: readonly InterfaceAlias[]): string[] {
  const newest = interfaces.at(-1)
  if (newest === undefined) return []
  const exact = `/${servedPath(newest.schema.url)}`
  return [
    '<h2>Interface schemas</h2>',
    '<p>Schemas of what this specification defines that is not a document someone writes.',
    'Each URL is the schema’s <code>$id</code>.</p>',
    '<table>',
    '<thead><tr><th>Schema</th><th>URL</th><th>Serving</th></tr></thead>',
    `<tbody>${interfaces
      .map(({ schema, tag }) => {
        const path = `/${servedPath(schema.id)}`
        return (
          `<tr><td>${escapeHtml(schema.title)}</td><td><code>${link(path, path)}</code></td>` +
          `<td><code>${escapeHtml(tag)}</code></td></tr>`
        )
      })
      .join('')}</tbody>`,
    '</table>',
    `<p class="muted">Each exact release serves its own, such as <code>${link(exact, exact)}</code>.`,
    `${link(`/${family}/versions.json`, 'versions.json')} lists them all with their SHA-256.</p>`,
  ]
}

function renderFamilyIndex(
  family: string,
  aliases: readonly Alias[],
  versions: readonly PublishedVersion[],
  references: readonly ReferenceTarget[],
  interfaces: readonly InterfaceAlias[],
): string {
  const aliasRows = aliases.map((alias) =>
    [
      '<tr>',
      `<td><code>${link(alias.path, alias.path)}</code></td>`,
      `<td>${escapeHtml(alias.major)}</td>`,
      `<td>${alias.ref === 'main' ? '<span class="muted">unreleased, tracks main</span>' : `<code>${escapeHtml(alias.ref)}</code>`}</td>`,
      `<td>${link(proseUrl(alias.dir, alias.ref), 'spec.md')}</td>`,
      '</tr>',
    ].join(''),
  )

  const versionRows = [...versions].reverse().map((version) => {
    const path = new URL(version.url).pathname
    return [
      '<tr>',
      `<td>${escapeHtml(version.version)}</td>`,
      `<td><code>${link(path, path)}</code></td>`,
      `<td><code>${escapeHtml(version.tag)}</code></td>`,
      `<td class="hash">${escapeHtml(version.sha256)}</td>`,
      '</tr>',
    ].join('')
  })

  const published =
    versions.length === 0
      ? [
          '<p class="muted">Nothing has been released. Until this family is tagged its alias',
          'serves what is committed on <code>main</code>, and no exact-version URL exists.</p>',
        ]
      : [
          '<table>',
          '<thead><tr><th>Version</th><th>URL</th><th>Tag</th><th>SHA-256</th></tr></thead>',
          `<tbody>${versionRows.join('')}</tbody>`,
          '</table>',
          '<p class="muted">Every exact-version URL is immutable and is accompanied by a',
          '<code>.sha256</code> sidecar in <code>sha256sum</code> format.</p>',
        ]

  // A family removed from the working tree keeps serving what it published, so
  // it can reach here with releases and no alias. Saying so beats an empty table.
  const alias =
    aliasRows.length === 0
      ? [
          '<p class="muted">This family is no longer authored here. Its published versions',
          'remain served (nothing is ever unpublished), but no alias tracks it.</p>',
        ]
      : [
          '<table>',
          '<thead><tr><th>URL</th><th>Major</th><th>Serving</th><th>Prose</th></tr></thead>',
          `<tbody>${aliasRows.join('')}</tbody>`,
          '</table>',
        ]

  const newest = [...aliases]
    .map((a) => a.major)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
    .pop()

  return page(
    `${family} schemas`,
    [
      `<p>${link('/', 'Musher specifications')}</p>`,
      `<h1>${escapeHtml(family)}</h1>`,
      `<p class="lead">${escapeHtml(FAMILY_PURPOSE[family] ?? 'Read this document specification.')}</p>`,
      // The newest major, not the first: `aliases` arrives in release order, so
      // once a family has both v1 and v2 the first entry is the older one.
      ...(newest === undefined
        ? []
        : [
            `<p>${link(`/${RESERVED_PATH}/${family}/${newest}/`, 'Read the reference')}` +
              ': every field, beside the specification.</p>',
            ...(references.find((r) => r.family === family && r.version === newest)?.examples.length
              ? [`<p>${link(`/reference/${family}/${newest}/examples/`, 'View examples')}</p>`]
              : []),
          ]),
      `<p>${link(`${REPO_URL}/blob/main/docs/using-schemas.md`, 'Set up your editor')}</p>`,
      '<h2>Current schema URLs</h2>',
      ...alias,
      ...renderInterfaces(family, interfaces),
      '<h2>Versions and downloads</h2>',
      ...published,
      `<footer>${[
        // Written only for a family that has released, so linked only then.
        ...(versions.length === 0 ? [] : [link(`/${family}/versions.json`, 'versions.json')]),
        link('/published.json', 'published.json'),
      ].join(' · ')}</footer>`,
    ].join('\n'),
    {
      path: `/${family}/`,
      description: `${familyPurpose(family)} Schema URLs, released versions and checksums.`,
    },
  )
}

/** The entry with the highest major, which is the one a reader should start from. */
function newestMajor<T extends { readonly major: string }>(items: readonly T[]): T | undefined {
  return [...items].sort((a, b) => Number(a.major.slice(1)) - Number(b.major.slice(1))).pop()
}

/**
 * The family index for a family that ships no schema.
 *
 * It mirrors `renderFamilyIndex` without the parts that describe a document
 * schema's URLs: no alias, no exact-version paths, no checksums. A row links the
 * prose at the release's tag. It lists interface schemas as any family does.
 */
function renderProseFamilyIndex(
  family: string,
  lines: readonly ProseLine[],
  releases: readonly ProseRelease[],
  interfaces: readonly InterfaceAlias[],
  hasInventory: boolean,
): string {
  const lineRows = lines.map((line) =>
    [
      '<tr>',
      `<td>${link(`/${RESERVED_PATH}/${family}/${line.major}/spec/`, line.major)}</td>`,
      `<td>${line.ref === 'main' ? '<span class="muted">unreleased, tracks main</span>' : `<code>${escapeHtml(line.ref)}</code>`}</td>`,
      `<td>${link(proseUrl(line.dir, line.ref), 'spec.md')}</td>`,
      '</tr>',
    ].join(''),
  )

  const releaseRows = [...releases]
    .reverse()
    .map((release) =>
      [
        '<tr>',
        `<td>${link(specPagePath(pinnedPath({ ...release, family })), release.version)}</td>`,
        `<td><code>${escapeHtml(release.tag)}</code></td>`,
        '</tr>',
      ].join(''),
    )

  const newest = newestMajor(lines)

  return page(
    `${family} specification`,
    [
      `<p>${link('/', 'Musher specifications')}</p>`,
      `<h1>${escapeHtml(family)}</h1>`,
      `<p class="lead">${escapeHtml(FAMILY_PURPOSE[family] ?? 'Read this document specification.')}</p>`,
      '<p class="lead">This specification publishes no document schema. Its rules are prose and a',
      'conformance corpus, and every document family built on it expresses them in its own',
      'schema.</p>',
      ...(newest === undefined
        ? []
        : [
            `<p>${link(`/${RESERVED_PATH}/${family}/${newest.major}/spec/`, 'Read the specification')}</p>`,
          ]),
      '<h2>Major versions</h2>',
      ...(lineRows.length === 0
        ? [
            '<p class="muted">This family is no longer authored here. Its released versions',
            'remain listed below.</p>',
          ]
        : [
            '<table>',
            '<thead><tr><th>Major version</th><th>Serving</th><th>Prose</th></tr></thead>',
            `<tbody>${lineRows.join('')}</tbody>`,
            '</table>',
          ]),
      ...renderInterfaces(family, interfaces),
      '<h2>Released versions</h2>',
      ...(releaseRows.length === 0
        ? ['<p class="muted">Nothing has been released.</p>']
        : [
            '<table>',
            '<thead><tr><th>Version</th><th>Tag</th></tr></thead>',
            `<tbody>${releaseRows.join('')}</tbody>`,
            '</table>',
          ]),
      `<footer>${[
        ...(hasInventory ? [link(`/${family}/versions.json`, 'versions.json')] : []),
        link('/published.json', 'published.json'),
      ].join(' · ')}</footer>`,
    ].join('\n'),
    {
      path: `/${family}/`,
      description: `${familyPurpose(family)} Major versions and released versions.`,
    },
  )
}

function renderNotFound(): string {
  return page(
    'Not found',
    [
      '<h1>Not found</h1>',
      '<p>No schema is published at this path.</p>',
      '<p class="muted">This host serves the schema of each family at',
      '<code>/&lt;family&gt;/v2/&lt;family&gt;.schema.json</code>, the moving alias, and at',
      '<code>/releases/v&lt;X.Y.Z&gt;/&lt;family&gt;/&lt;family&gt;.schema.json</code> for an exact release.',
      'A release made before the first pack is at',
      '<code>/&lt;family&gt;/v2.0.0/&lt;family&gt;.schema.json</code>.',
      'An interface schema has the same addresses, ending in its own name instead:',
      '<code>/&lt;family&gt;/v2/&lt;name&gt;</code>.',
      'A version that was never released has no URL; nothing is ever unpublished.</p>',
      `<p class="muted">The generated reference is under ${link(`/${RESERVED_PATH}/`, '/reference/')}.</p>`,
      `<p>${link('/', 'Index')}</p>`,
    ].join('\n'),
    // Served at whatever path missed, so it names no canonical URL.
    { path: null, description: 'No schema is published at this path.' },
  )
}

function main(): void {
  const result = assembleSite({ repoRoot: REPO_ROOT, siteDir: SITE_DIR })
  console.log(
    `\nSite assembled at ${relativeToRepo(SITE_DIR)}: ` +
      `${result.aliases} alias path(s), ${result.pinned} immutable path(s), ` +
      `${result.interfaces} interface schema(s), ` +
      `${result.pages} page(s), ${result.rules} header rule(s).`,
  )
}

if (import.meta.main) main()
