/**
 * Shared helpers for the specification tooling, and the one place a repository
 * path is spelled.
 *
 * Every tool asks this module where a family's prose, schemas, examples, and
 * conformance corpus live, rather than writing `specifications/…` itself. That
 * is what lets the layout change in one commit: a path spelled in twenty places
 * is a path that moves in nineteen of them, and the twentieth reads nothing and
 * reports success. `layout.test.ts` fails the suite on a new literal.
 *
 * NON-NORMATIVE. Nothing in tools/ defines the contract; it only builds and
 * checks the artifacts that do.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listTreeFiles, readBlobAtRef } from './git.ts'

// -----------------------------------------------------------------------------
// Repository-relative paths. POSIX, because git names paths that way at a ref
// and a published link must not carry a platform separator.
// -----------------------------------------------------------------------------

/** Where every family's tree lives. */
export const SPECIFICATIONS_ROOT = 'specifications'
/** Where every family but core lives from docs/adr/0091 §5 on. */
const FAMILIES_DIR = `${SPECIFICATIONS_ROOT}/families`
/**
 * Where the fixture format has been, the newest first: beside the
 * specifications (docs/adr/0091 §5), and in docs/ before that (docs/adr/0024 §5).
 */
const CONFORMANCE_FORMAT_FILES = [`${SPECIFICATIONS_ROOT}/conformance.md`, 'docs/conformance.md']
/**
 * Where a release archive carries the fixture format. Deliberately not the
 * repository path: an adapter reading a vendored release finds it beside the
 * corpus, and that member name outlives any move in this tree (docs/adr/0023 §6).
 */
export const CONFORMANCE_FORMAT_ARCHIVE_PATH = 'conformance/README.md'
/**
 * Where a pack's archive keeps a specification: under the archive's root as it is
 * under `specifications/` (docs/adr/0091 §6).
 */
export function packArchiveDir(name: string): string {
  return name === CORE_FAMILY ? CORE_FAMILY : `families/${name}`
}
/** Where a pack's archive keeps the fixture format, which every corpus in it follows. */
export const PACK_CONFORMANCE_FORMAT_PATH = 'conformance.md'
/**
 * The files the fixture format names inside a corpus: the index at its root,
 * and each case's declared outcome and declared diagnostics.
 */
export const CASE_INDEX_FILE = 'cases.json'
/** A corpus's behavioural cases, all in one file at its root. */
export const BEHAVIOR_FILE = 'behavior.json'
export const CASE_METADATA_FILE = 'metadata.json'
export const CASE_DIAGNOSTICS_FILE = 'diagnostics.json'
/**
 * Component's connection protocol registry (docs/adr/0045): the categories
 * file beside the records in `protocols/`, core's schema for a record under
 * core's `interfaces/`, and the connection-evidence schema under blueprint's
 * `interfaces/`, which `task docs` generates from the registry.
 */
export const PROTOCOL_CATEGORIES_FILE = 'categories.json'
export const PROTOCOL_SCHEMA_FILE = 'registry/protocol.schema.json'
export const CONNECTION_EVIDENCE_SCHEMA_FILE = 'connection-evidence.schema.json'
/** The publication ledger. See docs/adr/0006. */
export const LEDGER_FILE = 'published.json'
export const RELEASE_PLEASE_MANIFEST_FILE = '.github/release-please/manifest.json'
export const RELEASE_PLEASE_CONFIG_FILE = '.github/release-please/config.json'
/** The one list of Conventional Commits types and scopes (COMMIT-01). */
export const COMMIT_RULES_FILE = '.config/commits/committed.toml'
/**
 * The copies of that list `task check:commits` holds to it: Dependabot's
 * commit prefixes, and the lists the contributor guide prints.
 */
export const DEPENDABOT_FILE = '.github/dependabot.yml'
export const CONTRIBUTING_FILE = '.github/CONTRIBUTING.md'
/** The two workflows whose jobs report the required checks. */
export const VALIDATE_WORKFLOW_FILE = '.github/workflows/validate.yml'
export const VALIDATE_PULL_REQUEST_WORKFLOW_FILE = '.github/workflows/validate-pull-request.yml'
export const RELEASE_WORKFLOW_FILE = '.github/workflows/release.yml'
/**
 * Which paths wait for a code owner's review. Branch and tag protection are
 * the organization's rulesets, held in musher-dev/.github-private.
 */
export const CODEOWNERS_FILE = '.github/CODEOWNERS'
/** The generated requirement traceability matrix. */
export const TRACEABILITY_FILE = 'docs/traceability.md'
/** The architecture decision records, one `NNNN-title.md` each. */
export const ADR_DIR = 'docs/adr'
/** The ADR index: a hand-written introduction around a generated table. */
export const ADR_INDEX_FILE = `${ADR_DIR}/README.md`
/**
 * Where every build output lands: bundles and the catalog. Never tracked:
 * `task check:generated` fails if git holds anything under it (docs/adr/0023).
 */
export const DIST_DIR = 'dist'
/** Tool caches, never tracked. */
export const CACHE_DIR = '.cache'
/**
 * Where Claude Code checks out worktrees: nested copies of this repository,
 * gitignored, whose Markdown is not this tree's prose to check.
 */
export const CLAUDE_WORKTREES_DIR = '.claude/worktrees'
/** Verified release assets, one directory per release tag, as `task site:fetch` writes them. */
export const RELEASE_CACHE_DIR = `${CACHE_DIR}/releases`
/** Where `task release:stage` writes the files a release attaches (docs/adr/0023). */
export const RELEASE_STAGE_DIR = `${DIST_DIR}/release`
/**
 * The repository's name, which the release record carries. Its identity is
 * desired state in musher-dev/.github-private (engineering-conventions decision
 * 0050), so it is no longer read from a `.repo/repository.toml`.
 */
export const REPOSITORY_NAME = 'specifications'
/**
 * What this repository publishes, and the interfaces its outputs deliver, as
 * musher-dev/engineering-conventions reads them (EC-0007, EC-0030;
 * docs/adr/0036 §2). `release:stage` reads it at the tag.
 */
export const OUTPUTS_DECLARATION_FILE = '.repo/outputs.toml'
/**
 * Where a kind family's archive carries the conventions' release record, which
 * lists each interface file with its SHA-256 (EC-0031; docs/adr/0037). The name
 * is the conventions', so a consumer's vendoring check finds it.
 */
export const RELEASE_RECORD_ARCHIVE_PATH = 'release.json'
/**
 * Where every archive carries this repository's own record: the tag, commit and
 * dependency closure it was built from (docs/adr/0023 §6, as docs/adr/0037
 * renames it).
 */
export const SPECIFICATION_RECORD_ARCHIVE_PATH = 'specification.json'
/** Carried in every release archive beside the family's own files. */
export const LICENSE_FILE = 'LICENSE'
export const NOTICE_FILE = 'NOTICE'
/** The tooling's sources, which a base commit's own bundler is extracted from. */
export const TOOLS_SOURCE_ROOT = 'tools/src'
/** The bundler's command line, which `task changes` runs at a base commit. */
export const BUNDLER_ENTRY = `${TOOLS_SOURCE_ROOT}/schema/bundle.ts`
/** The catalog's file name, which is also the path the site serves it at. */
export const CATALOG_NAME = 'catalog.json'
/** The generated SchemaStore-compatible catalog, as `task bundle` writes it. */
export const CATALOG_FILE = `${DIST_DIR}/${CATALOG_NAME}`
/**
 * Git path patterns that match build output, for the check that none is tracked:
 * `dist/`, the bundles this repository used to commit beside their sources,
 * and the catalog it used to commit at the root.
 */
export const GENERATED_PATH_PATTERNS: readonly string[] = [
  `${DIST_DIR}/`,
  `:(glob)${SPECIFICATIONS_ROOT}/**/schemas/dist/**`,
  `:(top,literal)${CATALOG_NAME}`,
]

/**
 * Every entry the repository root may hold, which `task check:config` enforces
 * as CFG-09 (docs/adr/0024 §1; docs/adr/0036 §2 and §4 for `.repo` and
 * `AGENTS.md`, which docs/adr/0041 makes the agent brief; docs/adr/0074 §1,
 * which removed `.devcontainer`; `.claude` holds only Claude Code's settings and
 * rules). Visible entries are content a contributor edits or a file a tool or
 * GitHub reads only from the root; dotted entries are the machinery that
 * operates on them. Build output never appears here, because it is gitignored
 * rather than allowed.
 */
export const ROOT_ENTRIES: readonly string[] = [
  '.claude',
  '.config',
  '.gitattributes',
  '.github',
  '.gitignore',
  '.repo',
  'AGENTS.md',
  'README.md',
  'Taskfile.yml',
  LEDGER_FILE,
  LICENSE_FILE,
  NOTICE_FILE,
  'docs',
  SPECIFICATIONS_ROOT,
  'taskfiles',
  'tests',
  'tools',
]

/**
 * The base family: the Musher Document Core Specification (docs/adr/0022).
 *
 * It defines no `kind` and ships no schema, only prose and a parser-phase
 * corpus. Every other family is a *kind* family, which fixes what core leaves
 * to it in its own §2 and publishes a bundle.
 */
export const CORE_FAMILY = 'core'

/** Whether a family is the schema-less base or a document kind built on it. */
export type FamilyRole = 'core' | 'kind'

export function familyRole(name: string): FamilyRole {
  return name === CORE_FAMILY ? 'core' : 'kind'
}

/** Every repository path belonging to one family version, repo-relative. */
export interface FamilyPaths {
  /** `familyDir`: the working tree holds one major, the one `spec.md` declares. */
  readonly dir: string
  readonly spec: string
  /** `schemas/`, which a core family version must not carry. */
  readonly schemas: string
  /** Where the authored schema is: `schemas/` itself, or `schemas/src/` in the layouts before. */
  readonly src: string
  /** The built bundle under `dist/`: build output, outside the family directory and never tracked. */
  readonly bundle: string
  readonly examples: string
  /** The family version's conformance corpus, whether or not it exists. */
  readonly conformance: string
  /**
   * `registry/`: the committed data projections of the family version's
   * registries (requirement IDs, diagnostic codes, and for core its lists and
   * the term records), generated by `task docs` (docs/adr/0043).
   */
  readonly registry: string
  /**
   * `interfaces/`: JSON Schemas for what is not an authored document, such as
   * core's validation result and registry schemas or blueprint's connection
   * evidence (docs/adr/0043, docs/adr/0044, docs/adr/0045).
   */
  readonly interfaces: string
  /** `protocols/`: component's connection protocol registry (docs/adr/0045). */
  readonly protocols: string
  /**
   * `dependencies.json`: a hash of each specification a kind family's §2
   * depends on, generated by `task docs` (docs/adr/0082). In no release archive.
   */
  readonly dependencies: string
  /** Written by release-please, from the first release on. */
  readonly changelog: string
  /** The family's `README.md`, which introduces it and is in no release. */
  readonly readme: string
  /** The key release-please's manifest and config use for this package. */
  readonly manifestKey: string
}

/** The parts of a family's directory, wherever that directory is. */
export type ReleaseDirPaths = Pick<
  FamilyPaths,
  | 'dir'
  | 'spec'
  | 'schemas'
  | 'src'
  | 'examples'
  | 'conformance'
  | 'registry'
  | 'interfaces'
  | 'protocols'
>

/**
 * The parts of a family version under an arbitrary directory: the `path` a
 * ledger entry recorded, which is where that release lived at its tag even if
 * the layout has since moved. The directory says which layout it is of, and so
 * where the authored schema is.
 */
export function releaseDirPaths(dir: string): ReleaseDirPaths {
  return {
    dir,
    spec: `${dir}/spec.md`,
    schemas: `${dir}/schemas`,
    src: dir.startsWith(`${FAMILIES_DIR}/`) ? `${dir}/schemas` : `${dir}/schemas/src`,
    examples: `${dir}/examples`,
    conformance: `${dir}/conformance`,
    registry: `${dir}/registry`,
    interfaces: `${dir}/interfaces`,
    protocols: `${dir}/protocols`,
  }
}

/**
 * The fixture format and the profiles every family's corpus follows, in the
 * working tree at `repoRoot` or, with `ref`, at that ref. Each corpus itself
 * lives inside its family (docs/adr/0021 §2).
 */
export function conformanceFormatFile(repoRoot: string = REPO_ROOT, ref?: string): string {
  const [file, ...others] = CONFORMANCE_FORMAT_FILES.filter((path) =>
    ref === undefined
      ? existsSync(inRepo(repoRoot, path))
      : readBlobAtRef(repoRoot, ref, path) !== null,
  )
  if (file === undefined)
    throw new LayoutError(
      `${ref ?? 'the working tree'}: the fixture format is expected at ` +
        `${CONFORMANCE_FORMAT_FILES.join(' or ')}, and neither exists`,
    )
  if (others.length > 0) throw keptTwice('the fixture format', CONFORMANCE_FORMAT_FILES, ref)
  return file
}

/** The parts of a family that are directories of its own. */
const FAMILY_PARTS = [
  'schemas',
  'examples',
  'conformance',
  'registry',
  'interfaces',
  'protocols',
] as const satisfies readonly (keyof ReleaseDirPaths)[]

/**
 * Every directory a family may be in, the newest layout first. Core is not one
 * of the kinds of document that `families/` holds, so it has one place.
 */
export function familyDirs(name: string): readonly string[] {
  const dir = `${SPECIFICATIONS_ROOT}/${name}`
  return name === CORE_FAMILY ? [dir] : [`${FAMILIES_DIR}/${name}`, dir]
}

/**
 * Where the working tree at `repoRoot` keeps a family: the one of `familyDirs`
 * that exists. A family it does not hold is named where the tree would keep it.
 */
function familyDir(repoRoot: string, name: string): string {
  const dirs = familyDirs(name)
  const found = dirs.filter((dir) => existsSync(inRepo(repoRoot, dir)))
  if (found.length > 1) throw keptTwice(name, found)
  return found[0] ?? (dirs.at(existsSync(inRepo(repoRoot, FAMILIES_DIR)) ? 0 : -1) as string)
}

function keptTwice(what: string, paths: readonly string[], ref?: string): LayoutError {
  const at = ref === undefined ? '' : `${ref}: `
  return new LayoutError(`${at}${what} is in both ${paths.join(' and ')}. Keep one.`)
}

/** A family's paths in the working tree at `repoRoot`. */
export function familyPaths(
  name: string,
  major: string,
  repoRoot: string = REPO_ROOT,
): FamilyPaths {
  const dir = familyDir(repoRoot, name)
  return {
    ...releaseDirPaths(dir),
    bundle: `${DIST_DIR}/${name}/${major}/${name}.schema.json`,
    dependencies: `${dir}/dependencies.json`,
    changelog: `${dir}/CHANGELOG.md`,
    readme: `${dir}/README.md`,
    manifestKey: dir,
  }
}

// -----------------------------------------------------------------------------
// Registries (docs/adr/0043). Each family version's `registry/` holds committed
// projections `task docs` writes from its spec.md, and for core from the term
// records; core's `interfaces/registry/` holds the schemas each is valid
// against.
// -----------------------------------------------------------------------------

/** The requirement IDs a family version declares. Every family. */
export const REQUIREMENTS_REGISTRY_FILE = 'requirements.json'
/** Every diagnostic code a family version's documents may report. Every family. */
export const DIAGNOSTICS_REGISTRY_FILE = 'diagnostics.json'
/** Core's ordered lists: phases, scopes, statuses, severities, stages and namespaces. */
export const VOCABULARY_REGISTRY_FILE = 'vocabulary.json'
/** Every term record, projected from `docs/terminology.yaml`. Core only. */
export const TERMS_REGISTRY_FILE = 'terms.json'

/** The registry files a family version carries, in the order `task docs` writes them. */
export function registryFiles(name: string): readonly string[] {
  return name === CORE_FAMILY
    ? [
        REQUIREMENTS_REGISTRY_FILE,
        DIAGNOSTICS_REGISTRY_FILE,
        VOCABULARY_REGISTRY_FILE,
        TERMS_REGISTRY_FILE,
      ]
    : [REQUIREMENTS_REGISTRY_FILE, DIAGNOSTICS_REGISTRY_FILE]
}

/** Where a core major keeps the schemas of the registries, repo-relative. */
export function registrySchemaDir(major: string): string {
  return `${familyPaths(CORE_FAMILY, major).interfaces}/registry`
}

/** The schema a registry file is valid against: `diagnostics.json` → `diagnostics.schema.json`. */
export function registrySchemaFile(major: string, registryFile: string): string {
  return `${registrySchemaDir(major)}/${registryFile.replace(/\.json$/, '.schema.json')}`
}

const FAMILY_SEGMENT = '[a-z][a-z0-9-]*'
/**
 * A family's directory, which carried its major version until docs/adr/0089 §2
 * and is under `families/` from docs/adr/0091 §5. Every release is recorded,
 * tagged and linked under the path of its day, so each is read for good.
 */
const FAMILY_DIR = `${SPECIFICATIONS_ROOT}/(?:families/)?(?!families(?:/|$))(${FAMILY_SEGMENT})(?:/v\\d+)?`
const MANIFEST_KEY = new RegExp(`^${FAMILY_DIR}$`)
const SPEC_PATH = new RegExp(`^${FAMILY_DIR}/spec\\.md$`)

/** The family a release-please manifest key names, or null. */
export function manifestFamily(key: string): string | null {
  return MANIFEST_KEY.exec(key)?.[1] ?? null
}

/** The family whose prose a repo-relative path is, or null. */
export function specFamily(path: string): string | null {
  return SPEC_PATH.exec(path)?.[1] ?? null
}

const SPEC_TITLE = /^# .+, version (\d+)$/

/**
 * The major version a `spec.md` declares, which its title does and nothing else
 * has to: "Musher Component Document Specification, version 2"
 * (docs/adr/0089 §2). Null when the first line is not such a title.
 */
export function declaredMajor(markdown: string): string | null {
  const number = SPEC_TITLE.exec(markdown.split('\n', 1)[0] ?? '')?.[1]
  return number === undefined ? null : `v${number}`
}

/** A relative link from a repo-relative directory to a repo-relative path. */
export function repoLink(fromDir: string, path: string): string {
  return posix.relative(fromDir, path)
}

/** A relative link from a repo-relative directory to one conformance case directory. */
export function conformanceLink(
  fromDir: string,
  name: string,
  major: string,
  casePath: string,
  repoRoot: string = REPO_ROOT,
): string {
  return `${repoLink(fromDir, `${familyPaths(name, major, repoRoot).conformance}/${casePath}`)}/`
}

/** The parts of a family version a released ref is expected to carry. */
export type FamilyPart =
  'spec' | 'schema' | 'examples' | 'conformance' | 'registry' | 'interfaces' | 'protocols'

/**
 * Parts a family *role* never carries. Core ships no document schema and no
 * examples (docs/adr/0022): its subjects are parser-phase fixtures, not
 * documents of a kind, so there is nothing a bundle could validate or an
 * example illustrate. What core does ship as JSON Schema is the schemas of its
 * interfaces, which are not documents (`interfaces`, docs/adr/0043).
 */
const ABSENT_BY_ROLE: { readonly [role in FamilyRole]: readonly FamilyPart[] } = {
  core: ['schema', 'examples'],
  kind: [],
}

/**
 * Parts only some families carry, with the families that do. A part not named
 * here is carried by every family its role allows. `interfaces/` holds the
 * schemas of what is not an authored document: core's registry and result
 * schemas, blueprint's connection evidence, agent's agent context and desk's
 * worklist (docs/adr/0079). `protocols/` is component's connection protocol
 * registry (docs/adr/0043, docs/adr/0045).
 */
const PART_FAMILIES: { readonly [part in FamilyPart]?: readonly string[] } = {
  interfaces: [CORE_FAMILY, 'blueprint', 'agent', 'desk'],
  protocols: ['component'],
}

/**
 * The first release that carries a part, for the parts added after a family's
 * first release. A release older than its part's floor legitimately lacks it:
 * the 2.0.0 tags were cut before registries existed, and `check:published`,
 * `task site:fetch`, `task check:compat:registry` and `task release:stage`
 * still read them. At or after the floor the part is as required as `spec.md`
 * (docs/adr/0043 §6).
 */
export const PART_SINCE: { readonly [part in FamilyPart]?: string } = {
  registry: '2.1.0',
  interfaces: '2.1.0',
  protocols: '2.1.0',
}

/**
 * The families whose releases predate the part floors: the four that released
 * `2.0.0` together (docs/adr/0038 §18). A family first released after the
 * floors, such as `agent` (docs/adr/0065 §8), carries every part from its
 * first release, so `PART_SINCE` does not apply to it.
 */
const FLOORED_FAMILIES: readonly string[] = [CORE_FAMILY, 'component', 'blueprint', 'listing']

/**
 * Floors of a part one family gained after its own first release, where that is
 * not the part's floor. Desk released without `interfaces/` until its worklist
 * (docs/adr/0079 §3). Set each to the version of the release that first carries
 * the part, before merging it: a release below the floor that did carry the part
 * would be staged without it.
 */
const FAMILY_PART_SINCE: {
  readonly [family: string]: { readonly [part in FamilyPart]?: string }
} = {
  desk: { interfaces: '2.3.0' },
}

/**
 * Family versions that legitimately lack a part beyond their role, keyed
 * `<name>/<major>`.
 *
 * Empty: every kind family version today carries its prose, its schema, its
 * examples, and its corpus. A part not listed here is required at every released
 * ref, so a tool reading a moved or missing path fails instead of finding
 * nothing and passing.
 */
const ABSENT_PARTS: { readonly [familyVersion: string]: readonly FamilyPart[] } = {}

/**
 * Majors that are recorded and tagged but are not the one `spec.md` declares on
 * `main`: the **retired majors** (docs/adr/0038, docs/adr/0089 §3,
 * docs/publication.md#retired-majors).
 *
 * A retired major's releases stay exactly as published. Their tags, immutable
 * GitHub releases and ledger entries are untouched, and the site keeps serving
 * their pinned bytes from the verified release assets. What retirement removes
 * is the working tree, so a retired major is released history and never a
 * candidate: `task check:compat` does not replay it against the working tree,
 * and `task check:published` and `task site:fetch` verify it from its tags
 * alone. A tagged major missing from the working tree and absent here is a
 * failure, never a silent skip.
 */
export const RETIRED_MAJORS: { readonly [family: string]: readonly string[] } = {
  [CORE_FAMILY]: ['v1'],
  component: ['v1'],
  blueprint: ['v1'],
  listing: ['v1'],
}

/** Whether a family major is retired: released history, which the working tree no longer holds. */
export function isRetiredMajor(name: string, major: string): boolean {
  return (RETIRED_MAJORS[name] ?? []).includes(major)
}

/** Numeric `X.Y.Z` ordering, for the part floors. */
function versionAtLeast(version: string, floor: string): boolean {
  const left = version.split('.').map(Number)
  const right = floor.split('.').map(Number)
  for (let i = 0; i < 3; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff > 0
  }
  return true
}

/**
 * Whether the layout says this family version carries `part`.
 *
 * With `version`, the answer is for that release: a part younger than the
 * release is not carried (`PART_SINCE`). Without it, the answer is for the
 * working tree, where every floor has been reached.
 */
export function hasPart(name: string, major: string, part: FamilyPart, version?: string): boolean {
  if (ABSENT_BY_ROLE[familyRole(name)].includes(part)) return false
  const carriers = PART_FAMILIES[part]
  if (carriers !== undefined && !carriers.includes(name)) return false
  const since =
    FAMILY_PART_SINCE[name]?.[part] ??
    (FLOORED_FAMILIES.includes(name) ? PART_SINCE[part] : undefined)
  if (version !== undefined && since !== undefined && !versionAtLeast(version, since)) return false
  return !(ABSENT_PARTS[`${name}/${major}`] ?? []).includes(part)
}

/** A path the layout promised is not where it should be. */
export class LayoutError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LayoutError'
  }
}

export type AtRef =
  | { readonly type: 'blob'; readonly bytes: Buffer }
  | { readonly type: 'tree'; readonly files: string[] }

/**
 * A blob's bytes or a tree's files as of a ref, or a `LayoutError` naming the
 * ref and the path.
 *
 * `readBlobAtRef` and `listTreeFiles` answer absence with `null` and `[]`,
 * which is right for a ref that may carry nothing, such as a base branch, or `main`
 * before a family exists. At a released tag absence means the layout moved
 * underneath the tool, and an empty answer would let it pass vacuously.
 */
export function requireAtRef(repoRoot: string, ref: string, relPath: string, what: string): AtRef {
  const bytes = readBlobAtRef(repoRoot, ref, relPath)
  if (bytes !== null) return { type: 'blob', bytes }
  const files = listTreeFiles(repoRoot, ref, relPath)
  if (files.length > 0) return { type: 'tree', files }
  throw new LayoutError(
    `${ref}: ${what} is expected at ${relPath}, and that ref carries nothing there. ` +
      'If the layout changed after this release, teach tools/src/lib/layout.ts where it lived.',
  )
}

/** `requireAtRef` for a path that must be a file. */
export function requireFileAtRef(
  repoRoot: string,
  ref: string,
  relPath: string,
  what: string,
): Buffer {
  const found = requireAtRef(repoRoot, ref, relPath, what)
  if (found.type === 'blob') return found.bytes
  throw new LayoutError(`${ref}: ${what} is expected to be a file at ${relPath}, not a directory`)
}

/** `requireAtRef` for a path that must be a directory; returns its files, repo-relative. */
export function requireTreeAtRef(
  repoRoot: string,
  ref: string,
  relPath: string,
  what: string,
): string[] {
  const found = requireAtRef(repoRoot, ref, relPath, what)
  if (found.type === 'tree') return found.files
  throw new LayoutError(`${ref}: ${what} is expected to be a directory at ${relPath}, not a file`)
}

/** A repo-relative POSIX path, made absolute under a repository root. */
export function inRepo(repoRoot: string, relPath: string): string {
  return join(repoRoot, ...relPath.split('/'))
}

/** Where a family's tree is at a ref, and the major version it holds there. */
export interface FamilyAtRef {
  readonly dir: string
  readonly major: string
}

/**
 * Every major of a family a ref keeps under `dir`, the newest first: the one its
 * `spec.md` declares, or one for each `v<N>/`, as every ref before
 * docs/adr/0089 §2 has it.
 */
function majorsAtRef(repoRoot: string, ref: string, dir: string): FamilyAtRef[] {
  const spec = readBlobAtRef(repoRoot, ref, releaseDirPaths(dir).spec)
  if (spec !== null) {
    const major = declaredMajor(spec.toString('utf8'))
    if (major === null)
      throw new LayoutError(`${ref}: the title of ${dir}/spec.md declares no major version`)
    return [{ dir, major }]
  }
  return listTreeFiles(repoRoot, ref, dir)
    .filter((path) => specFamily(path) !== null)
    .map((path) => path.slice(dir.length + 1).split('/')[0] as string)
    .sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)))
    .map((major) => ({ dir: `${dir}/${major}`, major }))
}

/**
 * Find a family at any ref, in the layout of its day: one of `familyDirs`, or
 * `v<N>/` inside it. The newest major when none is named, and null when the ref
 * carries no such family.
 *
 * For a ref with no ledger entry to say where the family is, such as a pull
 * request's base. A release is read at the `path` its entry records.
 */
export function familyAtRef(
  repoRoot: string,
  ref: string,
  name: string,
  major?: string,
): FamilyAtRef | null {
  const [kept, ...others] = familyDirs(name)
    .map((dir) => majorsAtRef(repoRoot, ref, dir))
    .filter((majors) => majors.length > 0)
  if (others.length > 0) throw keptTwice(name, familyDirs(name), ref)
  return kept?.find((found) => major === undefined || found.major === major) ?? null
}

/**
 * Refuse a release about to be tagged at `HEAD` whose version is of another major
 * than the one its prose declares there (docs/adr/0089 §2). The directory no
 * longer says which major it holds, so nothing else would notice version 3's
 * prose going out as 2.18.0.
 */
export function assertDeclaredMajor(
  repoRoot: string,
  tag: string,
  name: string,
  major: string,
  failures: Failures,
): boolean {
  const declared = familyAtRef(repoRoot, 'HEAD', name)?.major
  if (declared === major) return true
  failures.add(
    `${tag}: ${familyPaths(name, major, repoRoot).spec} declares ${declared ?? 'nothing'} at HEAD, not ` +
      `${major}. A new major version releases from a commit marked breaking, so that ` +
      'release-please proposes a version of it.',
  )
  return false
}

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
// A wrong depth does not fail loudly on its own: family discovery finds no
// `specifications/` to walk, returns nothing, and every tool reports success.
if (!existsSync(join(REPO_ROOT, SPECIFICATIONS_ROOT))) {
  throw new Error(
    `REPO_ROOT resolved to ${REPO_ROOT}, which has no specifications/ directory. ` +
      'tools/src/lib/layout.ts derives it from its own location; if the file moved, fix the depth.',
  )
}
export const SITE_DIR = join(REPO_ROOT, 'site')
/**
 * The Sourcemeta jsonschema CLI, as `bun install` in tools/ provides it: the
 * independent 2020-12 implementation `check:standards` and `check:parity` ask.
 */
export const JSONSCHEMA_CLI = join(REPO_ROOT, 'tools', 'node_modules', '.bin', 'jsonschema')

/** The public hostname the published schemas are served from. */
export const SITE_HOST = 'specifications.musher.dev'
export const SCHEMA_ORIGIN = `https://${SITE_HOST}`
export const METASCHEMA = 'https://json-schema.org/draft/2020-12/schema'

/** This repository, for the links the published pages make back to the prose. */
export const REPO_URL = 'https://github.com/musher-dev/specifications'

/**
 * A bundle's publication URL. `segment` is the major (`v2`) for the moving
 * alias, or `v<X.Y.Z>` for an exact release.
 */
export function bundleUrl(name: string, segment: string): string {
  return `${SCHEMA_ORIGIN}/${name}/${segment}/${name}.schema.json`
}

/**
 * Where an interface schema is served. `file` is its path below `interfaces/`,
 * and `segment` is as for `bundleUrl`. At the major this is the schema's `$id`,
 * which has no extension, unlike a bundle's (docs/conventions.md).
 */
export function interfaceUrl(name: string, segment: string, file: string): string {
  return `${SCHEMA_ORIGIN}/${name}/${segment}/${interfaceName(file)}`
}

/** What an interface schema is called at every address it is served at. */
export function interfaceName(file: string): string {
  return file.replace(/\.schema\.json$/, '')
}

export interface Family {
  /** Absolute path of the repository this family version was discovered in. */
  readonly repoRoot: string
  /** Family name, e.g. `component`. */
  readonly name: string
  /** The major version its `spec.md` declares, e.g. `v2`. */
  readonly major: string
  /** `core` for the schema-less base family, `kind` for every other. */
  readonly role: FamilyRole
  /**
   * Whether the directory of its authored schema exists in the working tree.
   * False for core, and for a kind family whose schema has not been authored
   * yet; every schema tool skips such a family rather than reporting it.
   */
  readonly hasSchema: boolean
  /** Absolute path to the family's directory. */
  readonly dir: string
  /** Absolute path to `schemas/`. */
  readonly schemasDir: string
  readonly srcDir: string
  readonly examplesDir: string
  /** Absolute path to the family's normative prose. */
  readonly specPath: string
  /** Absolute path to the built bundle under `dist/`, written only by `ensureBundleFile`. */
  readonly bundlePath: string
  /** Canonical publication URL of the bundle within its major-version alias. */
  readonly bundleUrl: string
  /** Absolute path to the family version's conformance corpus, whether or not it exists. */
  readonly conformanceDir: string
}

const DIR_NAME = /^[a-z][a-z0-9-]*$/

function listDirs(parent: string): string[] {
  let entries: string[]
  try {
    entries = readdirSync(parent)
  } catch {
    return []
  }
  return entries.filter((e) => statSync(join(parent, e)).isDirectory()).sort()
}

/**
 * Discover every family's tree, core first, in either layout (`familyDirs`).
 * Each holds one major version, the one the title of its `spec.md` declares
 * (docs/adr/0089 §2).
 *
 * Core leads because every kind family is built on it: a report read top to
 * bottom states the shared rules before the ones that narrow them. The rest
 * follow in name order.
 *
 * Returns an empty array when no family tree has been authored yet. A directory
 * where a family belongs that declares no major version is not that state: it
 * is a layout this function no longer recognises, and passing over it would
 * leave a family unchecked, so it throws. So does a directory inside a family
 * that is no part of one, such as a `v2/` a branch cut before a move brings
 * back, a schema outside `src`, and a family in two places.
 */
export function discoverFamilies(repoRoot: string = REPO_ROOT): Family[] {
  const families: Family[] = []
  const dirs = [SPECIFICATIONS_ROOT, FAMILIES_DIR]
    .flatMap((parent) => listDirs(inRepo(repoRoot, parent)).map((name) => ({ parent, name })))
    .filter(({ parent, name }) => `${parent}/${name}` !== FAMILIES_DIR)
    .sort((a, b) => (a.name < b.name ? -1 : 1))
  for (const { parent, name } of dirs) {
    const dir = `${parent}/${name}`
    if (!DIR_NAME.test(name)) {
      throw new Error(`${dir}: family directory must be lowercase kebab-case`)
    }
    const { spec } = releaseDirPaths(dir)
    const specPath = inRepo(repoRoot, spec)
    const major = existsSync(specPath) ? declaredMajor(readFileSync(specPath, 'utf8')) : null
    if (major === null) {
      throw new LayoutError(
        `${spec}: must open with a title that declares the family's major version, such as ` +
          '"# Musher Component Document Specification, version 2"',
      )
    }
    const paths = familyPaths(name, major, repoRoot)
    if (paths.dir !== dir) throw new LayoutError(`${dir}: ${name} belongs at ${paths.dir}`)
    const parts = new Set(FAMILY_PARTS.map((part) => paths[part]))
    for (const inside of listDirs(inRepo(repoRoot, paths.dir))) {
      if (!parts.has(`${paths.dir}/${inside}`))
        throw new LayoutError(`${paths.dir}/${inside}: not a part of a family, so nothing reads it`)
    }
    const schemas = inRepo(repoRoot, paths.schemas)
    for (const file of filesUnder(schemas).filter((path) => path.endsWith('.schema.json'))) {
      if (dirname(file) !== inRepo(repoRoot, paths.src))
        throw new LayoutError(
          `${paths.schemas}${file.slice(schemas.length)}: ` +
            (name === CORE_FAMILY
              ? 'core ships no document schema (docs/adr/0022)'
              : `a schema of ${name} belongs in ${paths.src}/, so nothing reads it`),
        )
    }
    const srcDir = inRepo(repoRoot, paths.src)
    families.push({
      repoRoot,
      name,
      major,
      role: familyRole(name),
      hasSchema: existsSync(srcDir),
      dir: inRepo(repoRoot, paths.dir),
      schemasDir: schemas,
      srcDir,
      examplesDir: inRepo(repoRoot, paths.examples),
      specPath,
      bundlePath: inRepo(repoRoot, paths.bundle),
      bundleUrl: bundleUrl(name, major),
      conformanceDir: inRepo(repoRoot, paths.conformance),
    })
  }
  // Stable: `dirs` is already sorted.
  return [
    ...families.filter((family) => family.role === 'core'),
    ...families.filter((family) => family.role === 'kind'),
  ]
}

/**
 * A family version's prose in the working tree, or null where the tree holds no
 * such family, or another major version of it.
 */
export function workingSpec(repoRoot: string, name: string, major: string): string | null {
  const path = inRepo(repoRoot, familyPaths(name, major, repoRoot).spec)
  const markdown = existsSync(path) ? readFileSync(path, 'utf8') : null
  return markdown !== null && declaredMajor(markdown) === major ? markdown : null
}

/**
 * Every kind family version, each one a document format with a schema. What
 * the catalog, the field reference, and the compatibility replay iterate.
 */
export function discoverKinds(repoRoot: string = REPO_ROOT): Family[] {
  return discoverFamilies(repoRoot).filter((family) => family.role === 'kind')
}

/** Absolute paths of every `*.schema.json` module authored for a family. */
export function sourceModules(family: Family): string[] {
  let entries: string[]
  try {
    entries = readdirSync(family.srcDir)
  } catch {
    return []
  }
  return entries
    .filter((e) => e.endsWith('.schema.json'))
    .sort()
    .map((e) => join(family.srcDir, e))
}

/** Every file under `dir`, recursively, absolute and in name order; empty when it is absent. */
export function filesUnder(dir: string): string[] {
  let entries: string[]
  try {
    entries = readdirSync(dir).sort()
  } catch {
    return []
  }
  return entries.flatMap((entry) => {
    const path = join(dir, entry)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

/**
 * Absolute paths of every `*.schema.json` under a family version's
 * `interfaces/`, at any depth, in name order: the schemas of what is not an
 * authored document (docs/adr/0043).
 */
export function interfaceSchemaFiles(family: Family): string[] {
  const dir = inRepo(
    family.repoRoot,
    familyPaths(family.name, family.major, family.repoRoot).interfaces,
  )
  return filesUnder(dir).filter((path) => path.endsWith('.schema.json'))
}

/**
 * Whether an interface schema describes repository metadata, which is what
 * core's `interfaces/registry/` holds: the shapes of the registries and of the
 * term records, not of anything a document or a result carries.
 */
export function isRegistrySchema(family: Family, path: string): boolean {
  if (family.name !== CORE_FAMILY) return false
  return path.startsWith(`${inRepo(family.repoRoot, registrySchemaDir(family.major))}/`)
}

/** Absolute paths of every `*.json` file in a family version's `protocols/`, in name order. */
export function protocolFiles(family: Family): string[] {
  const dir = inRepo(
    family.repoRoot,
    familyPaths(family.name, family.major, family.repoRoot).protocols,
  )
  return filesUnder(dir).filter((path) => path.endsWith('.json'))
}

/** Whether a file is an example document, which is YAML: `.yaml` or `.yml`. */
export function isExampleFile(path: string): boolean {
  return /\.ya?ml$/.test(path)
}

/** Absolute paths of every example document in a family's working tree, in name order. */
export function exampleFiles(family: Family): string[] {
  let entries: string[]
  try {
    entries = readdirSync(family.examplesDir)
  } catch {
    return []
  }
  return entries
    .filter(isExampleFile)
    .sort()
    .map((e) => join(family.examplesDir, e))
}

/** The module that is the family's entry point, if it has been authored. */
export function rootModulePath(family: Family): string {
  return join(family.srcDir, `${family.name}.schema.json`)
}

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json }

export function readJson(path: string): Json {
  return JSON.parse(readFileSync(path, 'utf8')) as Json
}

// Accepts `undefined` so callers can test an index access directly:
// `noUncheckedIndexedAccess` widens every `obj.key` lookup to `Json | undefined`.
export function isObject(value: Json | undefined): value is { [k: string]: Json } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Keywords that lead a schema object, in fixed order. Everything else is
 * emitted alphabetically, with `$defs` last. Stable ordering is what makes a
 * rebuilt bundle byte-identical to the last one, and a ledger hash meaningful.
 */
const LEADING_KEYS = ['$schema', '$id', '$anchor', 'title', 'description', '$comment']

function canonicalize(value: Json): Json {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (!isObject(value)) return value

  const keys = Object.keys(value)
  const leading = LEADING_KEYS.filter((k) => keys.includes(k))
  const trailing = keys.includes('$defs') ? ['$defs'] : []
  const middle = keys.filter((k) => !leading.includes(k) && !trailing.includes(k)).sort()

  const out: { [k: string]: Json } = {}
  for (const key of [...leading, ...middle, ...trailing]) {
    out[key] = canonicalize(value[key] as Json)
  }
  return out
}

/** Deterministic serialization used for every generated artifact. */
export function canonicalJson(value: Json): string {
  return `${JSON.stringify(canonicalize(value), null, 2)}\n`
}

/** Escape a single JSON Pointer reference token (RFC 6901 §3). */
function escapePointerToken(token: string): string {
  return token.replace(/~/g, '~0').replace(/\//g, '~1')
}

/**
 * Walk every nested object in a schema document, root included, pairing each
 * with the JSON Pointer that locates it. The pointer is what lets a diagnostic
 * name the offending subschema instead of describing it.
 */
export function* walkObjects(
  node: Json,
  pointer = '',
): Generator<{ node: { [k: string]: Json }; pointer: string }> {
  if (Array.isArray(node)) {
    for (const [index, item] of node.entries()) yield* walkObjects(item, `${pointer}/${index}`)
    return
  }
  if (!isObject(node)) return
  yield { node, pointer }
  for (const key of Object.keys(node)) {
    yield* walkObjects(node[key] as Json, `${pointer}/${escapePointerToken(key)}`)
  }
}

export function relativeToRepo(path: string): string {
  return path.startsWith(REPO_ROOT) ? path.slice(REPO_ROOT.length + 1) : path
}

/**
 * End a command line on an error it cannot recover from (a layout the release
 * does not match, a network failure) with one line rather than a stack trace.
 */
export function failCli(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  const name = error instanceof Error && error.name !== 'Error' ? `${error.name}: ` : ''
  console.error(`  ✗ ${name}${message.split('\n')[0]}`)
  process.exit(1)
}

/** Collected failures, reported together so one run surfaces every problem. */
export class Failures {
  private readonly items: string[] = []
  private readonly waits: string[] = []

  add(message: string): void {
    this.items.push(message)
  }

  /** Add a failure that `family` releasing first clears, and that names nothing wrong. */
  addWait(family: string, message: string): void {
    this.items.push(message)
    this.waits.push(family)
  }

  /**
   * The families to release first, sorted, when waiting for them is all that
   * failed. Empty when nothing failed, or when any failure is not a wait.
   */
  get waitsFor(): readonly string[] {
    return this.waits.length === this.items.length ? [...new Set(this.waits)].sort() : []
  }

  get count(): number {
    return this.items.length
  }

  /** Every failure added so far, in order, for a caller that inspects rather than reports. */
  get messages(): readonly string[] {
    return this.items
  }

  /** Print all failures and exit non-zero, or print `okMessage` and return. */
  report(okMessage: string): void {
    if (this.items.length === 0) {
      console.log(okMessage)
      return
    }
    for (const item of this.items) console.error(`  ✗ ${item}`)
    console.error(`\n${this.items.length} problem(s) found.`)
    process.exit(1)
  }
}

// -----------------------------------------------------------------------------
// Term records (docs/adr/0038). The glossary of the document vocabulary, its
// shape, what `task docs` generates from it, and the Vale styles that hold
// prose to it. Read by `tools/src/policy/terms.ts` and
// `tools/src/render/terminology.ts`.
// -----------------------------------------------------------------------------

/** The term records: the hand-edited source of the document vocabulary. */
export const TERMINOLOGY_FILE = 'docs/terminology.yaml'
/**
 * The core major whose release carries the term records, as
 * `registry/terms.json`, and their schema (docs/adr/0043 §3).
 */
export const TERMINOLOGY_CORE_MAJOR = 'v2'
/**
 * The JSON Schema the term records are validated against: a released core
 * interface, which `docs/terminology.yaml` names for editors.
 */
export const TERMINOLOGY_SCHEMA_FILE = `${registrySchemaDir(TERMINOLOGY_CORE_MAJOR)}/terms.schema.json`
/** The generated glossary page, committed; `task check:docs` fails when it is stale. */
export const TERMINOLOGY_DOC_FILE = 'docs/terminology.md'
/** Vale's configuration: which files take which styles (`task check:prose`). */
export const PROSE_CONFIG_FILE = '.config/prose/vale.ini'
/**
 * Vale's StylesPath: `vale sync` downloads its packages here, which .gitignore
 * ignores apart from the one style this repository generates.
 */
export const VALE_STYLES_ROOT = '.config/prose/styles'
/** The generated Vale style the prose-scope aliases project into. */
export const VALE_STYLE_DIR = `${VALE_STYLES_ROOT}/MusherSpecifications`
/** Banned prose aliases, as a Vale substitution rule at level error. */
export const VALE_TERMS_FILE = `${VALE_STYLE_DIR}/Terms.yml`
/** Discouraged prose aliases, as a Vale substitution rule at level warning. */
export const VALE_DISCOURAGED_FILE = `${VALE_STYLE_DIR}/Discouraged.yml`
// --- end of term records block -----------------------------------------------

// -----------------------------------------------------------------------------
// The validation result: core's schema for what one validation reports, and
// the subset a conformance fixture declares (docs/adr/0044). Read by the
// conformance runner and its tests.
// -----------------------------------------------------------------------------

/** The validation result schema's file name, under core's `interfaces/`. */
export const VALIDATION_RESULT_SCHEMA_FILE = 'validation-result.schema.json'

/** Absolute path of core `<major>`'s validation result schema in `repoRoot`. */
export function validationResultSchemaPath(repoRoot: string, major: string): string {
  return join(repoRoot, familyPaths(CORE_FAMILY, major).interfaces, VALIDATION_RESULT_SCHEMA_FILE)
}

/** Absolute path of one of agent `<major>`'s interface schemas in `repoRoot` (docs/adr/0084). */
export function agentInterfacePath(
  repoRoot: string,
  major: string,
  name: 'agent-context' | 'agent-briefing' | 'computer',
): string {
  return join(repoRoot, familyPaths('agent', major, repoRoot).interfaces, `${name}.schema.json`)
}

/** Absolute path of desk `<major>`'s worklist schema in `repoRoot` (docs/adr/0079). */
export function deskWorkSchemaPath(repoRoot: string, major: string): string {
  return join(repoRoot, familyPaths('desk', major, repoRoot).interfaces, 'desk-work.schema.json')
}
