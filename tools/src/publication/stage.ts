/**
 * Stage the files a release attaches: `task release:stage TAG=<tag>`
 * (docs/adr/0023 §2, §6).
 *
 * Runs in the release job, checked out at the tag, on the tag's own tooling.
 * Before staging anything it refuses unless:
 *
 *   - the tag exists, its own ledger records it, and the default branch's
 *     ledger holds the same entry (`origin/main`, or `BASE_LEDGER_REF`);
 *   - `<tag>:<path>` has the recorded tree id;
 *   - a kind family passes the whole tagged core gate on this, the tag's own
 *     tooling, carries `examples/`, and the pinned bundle it builds at the tag
 *     hashes to `bundleSha256`, a determinism assertion, since `record` hashed
 *     the same tree;
 *   - core records `bundleSha256: null` and carries no `schemas/`.
 *
 * A kind family stages `<family>.schema.json` and `<family>-v<X.Y.Z>.tar.gz`.
 * The archive's root `<family>-v<major>/` holds the bundle, `spec.md`,
 * `examples/`, `conformance/` with the fixture format as `conformance/README.md`,
 * the family version's `registry/`, `interfaces/` and `protocols/` where it
 * carries them, dependency specifications, corpora and those same parts read
 * from their exact tags, plus dependency schemas read from verified published
 * assets (never rebuilt, but for one tagged at the same commit, which is built
 * and held to its recorded hash, docs/adr/0082 §3), `LICENSE`, `NOTICE`, `specification.json` (this
 * repository's record: tag, commit and dependency closure) and `release.json`
 * (the conventions' release record of the interfaces the archive delivers,
 * docs/adr/0037). Core stages only its archive. From 2.1.0 it carries its
 * `registry/` and `interfaces/` and a `release.json` of its own interfaces
 * (docs/adr/0043); an older core release carries `specification.json` alone.
 * A part younger than the release (`PART_SINCE` in the layout) is copied if
 * present and never required.
 *
 * A pack (`stagePack`) is read again whole at its tag and refused unless it is
 * what both ledgers record. It stages every family's bundle, one
 * `specifications-pack-v<X.Y.Z>.tar.gz` that holds each specification once at its
 * root (docs/adr/0091 §6), and the SHA256SUMS of them all. Its `release.json`
 * lists every interface the output `pack` delivers, and its `specification.json`
 * is the ledger's entry with the tag and commit. It needs no other release.
 *
 * Every file is read out of git at a tag, never from the working tree. The
 * archive is deterministic: sorted names, owner and group 0, a fixed mtime, and
 * `gzip -n`, with the flags the release workflow has always used. `TAR_OPTIONS`
 * and `GZIP` are removed from their environment, since either would add flags
 * the archive's bytes depend on. Only this tag's own outputs are cleared from
 * the output directory before staging, so a refusal leaves none of them behind.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  listTreeFiles,
  readBlobAtRef,
  readTreeAtRef,
  tagCommit,
  tagExists,
  treeId,
} from '../lib/git.ts'
import {
  CONFORMANCE_FORMAT_ARCHIVE_PATH,
  CORE_FAMILY,
  canonicalJson,
  conformanceFormatFile,
  Failures,
  type FamilyPart,
  failCli,
  familyAtRef,
  hasPart,
  inRepo,
  type Json,
  LayoutError,
  LICENSE_FILE,
  NOTICE_FILE,
  PACK_CONFORMANCE_FORMAT_PATH,
  packArchiveDir,
  RELEASE_CACHE_DIR,
  RELEASE_RECORD_ARCHIVE_PATH,
  RELEASE_STAGE_DIR,
  REPO_ROOT,
  releaseDirPaths,
  SPECIFICATION_RECORD_ARCHIVE_PATH,
} from '../lib/layout.ts'
import { pinnedBundle } from '../schema/bundle.ts'
import { gitReader } from '../schema/sources.ts'
import { assertCoreGateTaggedContent } from './core-gate.ts'
import {
  assertDependencyContent,
  dependencyClosure,
  type PinnedDependency,
} from './dependency-gate.ts'
import { readCachedBundle, readPendingReleases } from './fetch.ts'
import {
  type Ledger,
  type LedgerEntry,
  ledgerAtRef,
  packsOf,
  recordedAt,
  sameEntry,
  samePack,
} from './ledger.ts'
import {
  describePack,
  digestsOf,
  earlierPack,
  type HeldSpecifications,
  packBundles,
  packDifferences,
  releasedFiles,
  specificationsAt,
} from './packs.ts'
import { releasedText } from './prose-links.ts'
import {
  type Declarations,
  type DeclaredInterface,
  matchesDefinition,
  PACK_OUTPUT_ID,
  type RecordFile,
  readDeclarations,
  releaseOutputId,
  releaseRecord,
} from './release-record.ts'
import {
  assetNames,
  CHECKSUMS_FILE,
  isCore,
  parsePackTag,
  parseReleaseTag,
  releaseAssets,
  releaseTag,
  sha256,
} from './releases.ts'

export interface StagedFile {
  readonly name: string
  readonly path: string
  readonly sha256: string
}

/** A release that must not be staged. Nothing was written to the output directory. */
export class StageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StageError'
  }
}

export interface StageOptions {
  /** The default branch's ref, whose ledger must hold the tag's entry. */
  readonly baseLedgerRef?: string
}

/** `BASE_LEDGER_REF`, else `origin/main`. */
export function resolveBaseLedgerRef(
  env: { readonly [key: string]: string | undefined } = process.env,
): string {
  const explicit = env.BASE_LEDGER_REF
  return explicit !== undefined && explicit !== '' ? explicit : 'origin/main'
}

/** The environment tar and gzip run in: C locale, and no variable that adds flags. */
export function archiveEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const { TAR_OPTIONS: _tar, GZIP: _gzip, ...rest } = env
  return { ...rest, LC_ALL: 'C' }
}

/** Copy every file under `from` at `ref` to `to`, keeping relative paths. Returns the count. */
function extractTree(repoRoot: string, ref: string, from: string, to: string): number {
  const files = readTreeAtRef(repoRoot, ref, from)
  for (const [file, bytes] of files) {
    writeMember(join(to, ...file.slice(from.length + 1).split('/')), bytes)
  }
  return files.size
}

function requireTree(repoRoot: string, ref: string, from: string, to: string): void {
  if (extractTree(repoRoot, ref, from, to) === 0) {
    throw new StageError(`${ref}: ${from} is empty or absent, and every release carries it`)
  }
}

function requireFile(repoRoot: string, ref: string, from: string, to: string): void {
  const bytes = readBlobAtRef(repoRoot, ref, from)
  if (bytes === null) throw new StageError(`${ref}: ${from} does not exist at that ref`)
  writeMember(to, bytes)
}

/**
 * Copy a Markdown file with its relative links made full URLs: they were written
 * for this repository, and the archive has another shape (docs/adr/0089 §1).
 */
function requireProse(
  repoRoot: string,
  release: { readonly tag: string; readonly entry: LedgerEntry },
  from: string,
  to: string,
): void {
  const { tag, entry } = release
  const parsed = parseReleaseTag(tag)
  if (parsed === null) throw new StageError(`${tag} is not a release tag`)
  const bytes = readBlobAtRef(repoRoot, tag, from)
  if (bytes === null) throw new StageError(`${tag}: ${from} does not exist at that ref`)
  const versions = { ...entry.requires, [parsed.family]: parsed.version }
  try {
    writeMember(to, releasedText(bytes.toString('utf8'), { file: from, tag, versions }))
  } catch (error) {
    throw new StageError(`${tag}: ${(error as Error).message}`)
  }
}

function writeMember(path: string, bytes: Buffer | string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, bytes)
}

/**
 * Fix every mode, so the archive does not carry the runner's umask. Files
 * 0644, directories 0755: an archive of data, with nothing executable.
 */
function normalizeModes(dir: string): void {
  chmodSync(dir, 0o755)
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) normalizeModes(path)
    else chmodSync(path, 0o644)
  }
}

/** `tar … | gzip -n -9` of `members` of `parent`, byte for byte what the release workflow ran. */
export function deterministicArchive(parent: string, ...members: string[]): Buffer {
  const epoch = process.env.SOURCE_DATE_EPOCH ?? '0'
  if (!/^\d+$/.test(epoch)) throw new StageError(`SOURCE_DATE_EPOCH must be an integer: ${epoch}`)
  const maxBuffer = 1024 * 1024 * 1024
  const tar = spawnSync(
    'tar',
    [
      '--format=gnu',
      '--sort=name',
      '--owner=0',
      '--group=0',
      '--numeric-owner',
      `--mtime=@${epoch}`,
      '-cf',
      '-',
      '-C',
      parent,
      ...members,
    ],
    { maxBuffer, env: archiveEnv() },
  )
  if (tar.error !== undefined) throw new StageError(`tar could not be run: ${tar.error.message}`)
  if (tar.status !== 0) throw new StageError(`tar failed (${tar.status}): ${tar.stderr}`)
  const gzip = spawnSync('gzip', ['-n', '-9'], { input: tar.stdout, maxBuffer, env: archiveEnv() })
  if (gzip.error !== undefined) throw new StageError(`gzip could not be run: ${gzip.error.message}`)
  if (gzip.status !== 0) throw new StageError(`gzip failed (${gzip.status}): ${gzip.stderr}`)
  return gzip.stdout
}

/** The parts a release copies verbatim beside its prose: what is not a document. */
const DATA_PARTS = ['registry', 'interfaces', 'protocols'] as const satisfies readonly FamilyPart[]

/**
 * Copy a release's data parts from `dir` at `ref` into `to`. A part the layout
 * says the release carries must be there; a part it does not, because the
 * family never carries it or the release predates it, is copied only if
 * present.
 */
function copyDataParts(
  repoRoot: string,
  ref: string,
  release: { readonly family: string; readonly major: string; readonly version: string },
  dir: string,
  to: string,
): void {
  const paths = releaseDirPaths(dir)
  for (const part of DATA_PARTS) {
    if (hasPart(release.family, release.major, part, release.version)) {
      requireTree(repoRoot, ref, paths[part], join(to, part))
    } else {
      extractTree(repoRoot, ref, paths[part], join(to, part))
    }
  }
}

/**
 * Resolve one declared interface to the archive members that deliver it.
 *
 * A definition under the family's `schemas/` is its source, and what
 * the archive delivers for it is the bundle. Any other definition names files
 * the archive holds at the same path below its root as below the family's
 * directory; each must have been staged, so a declaration naming a
 * file the archive leaves out is refused rather than recorded.
 */
function interfaceFiles(
  repoRoot: string,
  tag: string,
  dir: string,
  root: string,
  declared: DeclaredInterface,
  bundle: RecordFile | null,
): RecordFile[] {
  const paths = releaseDirPaths(dir)
  const files: RecordFile[] = []
  const tagged = listTreeFiles(repoRoot, tag, dir)
  for (const definition of declared.definitions) {
    if (definition === `${paths.schemas}/` || definition.startsWith(`${paths.schemas}/`)) {
      if (bundle === null) {
        throw new StageError(
          `${tag}: interface "${declared.id}" names a schema, but no bundle is built`,
        )
      }
      if (!files.some((f) => f.path === bundle.path)) files.push(bundle)
      continue
    }
    for (const file of tagged.filter((f) => matchesDefinition(definition, f))) {
      const member = file.slice(dir.length + 1)
      const staged = join(root, ...member.split('/'))
      if (!existsSync(staged)) {
        throw new StageError(
          `${tag}: interface "${declared.id}" names ${file}, which the archive does not carry`,
        )
      }
      if (files.some((f) => f.path === member)) continue
      files.push({ path: member, sha256: sha256(readFileSync(staged)) })
    }
  }
  return files
}

/** The release record, or a `StageError` naming what the declarations got wrong. */
function stagedRecord(
  declarations: Declarations,
  output: string,
  version: string,
  tag: string,
  commit: string,
  filesOf: (declared: DeclaredInterface) => readonly RecordFile[],
): Json {
  try {
    return releaseRecord({
      declarations,
      output,
      version,
      tag,
      commit,
      filesOf,
    })
  } catch (error) {
    if (error instanceof StageError) throw error
    throw new StageError((error as Error).message)
  }
}

function readDeclarationsAt(repoRoot: string, tag: string): Declarations {
  try {
    return readDeclarations(repoRoot, tag)
  } catch (error) {
    throw new StageError((error as Error).message)
  }
}

function readLedgerAt(repoRoot: string, ref: string): Ledger {
  try {
    return ledgerAtRef(repoRoot, ref)
  } catch (error) {
    throw new StageError(`${ref}: its ledger cannot be read: ${(error as Error).message}`)
  }
}

/**
 * The bundle of a dependency tagged at the commit being staged. It may not be
 * published yet, so it is built here, and its own ledger entry says what the
 * bytes must be: the ones its release publishes.
 */
function siblingBundle(
  repoRoot: string,
  tag: string,
  released: { readonly family: string; readonly major: string; readonly version: string },
  dependency: PinnedDependency,
): Buffer {
  const { family: name, major, version } = released
  const reader = gitReader(repoRoot, dependency.tag)
  const bundle = pinnedBundle({ name, major, repoRoot }, version, { reader })
  if (bundle === null || sha256(bundle) !== dependency.entry.bundleSha256) {
    throw new StageError(
      `${tag}: ${dependency.tag}, of the same set, builds a bundle that hashes to ` +
        `${bundle === null ? '<none>' : sha256(bundle)}, but the ledger records ` +
        `${dependency.entry.bundleSha256}`,
    )
  }
  return Buffer.from(bundle)
}

export function stageRelease(
  repoRoot: string,
  tag: string,
  outDir: string,
  options: StageOptions = {},
): StagedFile[] {
  const pack = parsePackTag(tag)
  if (pack !== null) return stagePack(repoRoot, tag, pack, outDir, options)
  const release = parseReleaseTag(tag)
  if (release === null) throw new StageError(`${tag} is not a release tag`)
  const names = assetNames(release)
  // This tag's outputs only: a directory may hold other releases' assets.
  for (const name of [names.bundle, names.archive]) rmSync(join(outDir, name), { force: true })
  if (!tagExists(repoRoot, tag)) throw new StageError(`${tag} does not exist`)

  const atTag = readLedgerAt(repoRoot, tag)
  const entry = atTag.releases[tag]
  if (entry === undefined) throw new StageError(`${tag}: the tag's own ledger does not record it`)
  const baseRef = options.baseLedgerRef ?? resolveBaseLedgerRef()
  const onBase = readLedgerAt(repoRoot, baseRef).releases[tag]
  if (onBase === undefined) {
    throw new StageError(
      `${tag}: ${baseRef}'s ledger does not record it. A release is staged only once its ` +
        'entry is on the default branch.',
    )
  }
  if (!sameEntry(onBase, entry)) {
    throw new StageError(`${tag}: the tag's ledger entry differs from ${baseRef}'s`)
  }
  const ledger = atTag

  const tree = treeId(repoRoot, tag, entry.path)
  if (tree !== entry.tree) {
    throw new StageError(
      `${tag}: ${entry.path} has tree ${tree ?? '<absent>'} at the tag, but the ledger records ${entry.tree}`,
    )
  }

  const dir = releaseDirPaths(entry.path)
  const rootName = `${release.family}-${release.major}`
  const staging = mkdtempSync(join(tmpdir(), 'musher-stage-'))
  const root = join(staging, rootName)
  const commit = tagCommit(repoRoot, tag)
  let bundle: string | null = null

  try {
    // Before the release record, which lists it (docs/adr/0076).
    requireProse(repoRoot, { tag, entry }, dir.spec, join(root, 'spec.md'))
    if (isCore(release.family)) {
      if (entry.bundleSha256 !== null) {
        throw new StageError(`${tag}: core publishes no schema, so bundleSha256 must be null`)
      }
      if (listTreeFiles(repoRoot, tag, dir.schemas).length > 0) {
        throw new StageError(
          `${tag}: core publishes no schema, but ${dir.schemas} exists at the tag`,
        )
      }
      writeMember(join(root, SPECIFICATION_RECORD_ARCHIVE_PATH), canonicalJson({ tag, commit }))
      copyDataParts(repoRoot, tag, release, entry.path, root)
      // From the release that carries a registry, core delivers interfaces and
      // its record is required. An older core release delivered none, and
      // carries specification.json alone, as it was published.
      if (hasPart(release.family, release.major, 'registry', release.version)) {
        const declarations = readDeclarationsAt(repoRoot, tag)
        const record = stagedRecord(
          declarations,
          releaseOutputId(release.family),
          release.version,
          tag,
          commit,
          (declared) => interfaceFiles(repoRoot, tag, entry.path, root, declared, null),
        )
        writeMember(join(root, RELEASE_RECORD_ARCHIVE_PATH), canonicalJson(record))
      }
    } else {
      const requires = entry.requires
      if (requires === undefined || entry.bundleSha256 === null) {
        throw new StageError(`${tag}: a kind family entry needs bundleSha256 and requires.core`)
      }
      const failures = new Failures()
      assertCoreGateTaggedContent(repoRoot, tag, requires.core, failures, entry.path)
      assertDependencyContent(repoRoot, tag, entry.path, requires, failures, [], tag)
      const dependencies = dependencyClosure(repoRoot, tag, requires, failures, ledger, tag)
      if (failures.count > 0) throw new StageError(failures.messages.join('\n'))

      const kept = familyAtRef(repoRoot, tag, release.family, release.major)?.dir
      if (entry.path !== kept) {
        throw new StageError(
          `${tag}: recorded at ${entry.path}, but the tag keeps ${release.family} ` +
            `${release.major} at ${kept ?? 'no path'}`,
        )
      }
      bundle = pinnedBundle(
        { name: release.family, major: release.major, repoRoot },
        release.version,
        {
          reader: gitReader(repoRoot, tag),
        },
      )
      if (bundle === null) throw new StageError(`${tag}: no schema modules at ${dir.src}`)
      const actual = sha256(bundle)
      if (actual !== entry.bundleSha256) {
        throw new StageError(
          `${tag}: the pinned bundle built at the tag hashes to ${actual}, but the ledger ` +
            `records ${entry.bundleSha256}. The build is not deterministic, or the tooling ` +
            'differs from the one that recorded it.',
        )
      }

      const coreTag = releaseTag(CORE_FAMILY, requires.core)
      writeMember(join(root, names.bundle), bundle)
      if (hasPart(release.family, release.major, 'examples')) {
        requireTree(repoRoot, tag, dir.examples, join(root, 'examples'))
      } else {
        extractTree(repoRoot, tag, dir.examples, join(root, 'examples'))
      }
      copyDataParts(repoRoot, tag, release, entry.path, root)
      const dependencyManifest: Record<string, Json> = {}
      const pendingDependencies = readPendingReleases(inRepo(repoRoot, RELEASE_CACHE_DIR))
      for (const [family, dependency] of dependencies) {
        // Tagged at this very commit: one of the same set, staged beside this
        // release and published with it (docs/adr/0082 §3, §4).
        const sibling = tagCommit(repoRoot, dependency.tag) === commit
        if (!sibling && pendingDependencies.has(dependency.tag))
          throw new StageError(`${tag}: dependency ${dependency.tag} has not been published`)
        const paths = releaseDirPaths(dependency.entry.path)
        requireProse(repoRoot, dependency, paths.spec, join(root, family, 'spec.md'))
        requireTree(repoRoot, dependency.tag, paths.conformance, join(root, family, 'conformance'))
        requireProse(
          repoRoot,
          dependency,
          conformanceFormatFile(repoRoot, dependency.tag),
          join(root, family, 'conformance', 'README.md'),
        )
        extractTree(repoRoot, dependency.tag, paths.examples, join(root, family, 'examples'))
        const released = parseReleaseTag(dependency.tag)
        if (released === null)
          throw new StageError(`${tag}: ${dependency.tag} is not a release tag`)
        copyDataParts(repoRoot, dependency.tag, released, dependency.entry.path, join(root, family))
        if (dependency.entry.bundleSha256 !== null) {
          const bytes = sibling
            ? siblingBundle(repoRoot, tag, released, dependency)
            : readCachedBundle(
                inRepo(repoRoot, RELEASE_CACHE_DIR),
                released,
                dependency.entry.bundleSha256,
              )
          if (bytes === null)
            throw new StageError(
              `${tag}: verified dependency bundle ${dependency.tag} is missing; run task site:fetch`,
            )
          writeMember(join(root, family, `${family}.schema.json`), bytes)
        }
        dependencyManifest[family] = {
          tag: dependency.tag,
          commit: tagCommit(repoRoot, dependency.tag),
          tree: dependency.entry.tree,
          bundleSha256: dependency.entry.bundleSha256,
          requires: { ...dependency.entry.requires },
        }
      }
      const manifest: Json = {
        tag,
        commit,
        requires: { ...requires },
        dependencies: dependencyManifest,
        bundleSha256: entry.bundleSha256,
        coreTag,
        coreCommit: tagCommit(repoRoot, coreTag),
      }
      writeMember(join(root, SPECIFICATION_RECORD_ARCHIVE_PATH), canonicalJson(manifest))
      const bundleFile: RecordFile = { path: names.bundle, sha256: entry.bundleSha256 }
      const record = stagedRecord(
        readDeclarationsAt(repoRoot, tag),
        releaseOutputId(release.family),
        release.version,
        tag,
        commit,
        (declared) => interfaceFiles(repoRoot, tag, entry.path, root, declared, bundleFile),
      )
      writeMember(join(root, RELEASE_RECORD_ARCHIVE_PATH), canonicalJson(record))
    }

    requireTree(repoRoot, tag, dir.conformance, join(root, 'conformance'))
    requireProse(
      repoRoot,
      { tag, entry },
      conformanceFormatFile(repoRoot, tag),
      join(root, ...CONFORMANCE_FORMAT_ARCHIVE_PATH.split('/')),
    )
    requireFile(repoRoot, tag, LICENSE_FILE, join(root, LICENSE_FILE))
    requireFile(repoRoot, tag, NOTICE_FILE, join(root, NOTICE_FILE))

    normalizeModes(root)
    const archive = deterministicArchive(staging, rootName)

    mkdirSync(outDir, { recursive: true })
    const staged: StagedFile[] = []
    if (bundle !== null) {
      const path = join(outDir, names.bundle)
      writeFileSync(path, bundle, 'utf8')
      staged.push({ name: names.bundle, path, sha256: sha256(bundle) })
    }
    const archivePath = join(outDir, names.archive)
    writeFileSync(archivePath, archive)
    staged.push({ name: names.archive, path: archivePath, sha256: sha256(archive) })
    return staged
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

/** Every file of a pack's archive, by path, and where each came from at the tag. */
interface PackMembers {
  readonly bytes: Map<string, Buffer | string>
  /** Archive path by repo-relative path: a family's authored schema has its bundle's. */
  readonly bySource: Map<string, string>
}

/** Lay out what a pack holds as docs/adr/0091 §6 has it, but for its two records. */
function packMembers(
  repoRoot: string,
  tag: string,
  version: string,
  held: HeldSpecifications,
  bundles: ReadonlyMap<string, string>,
): PackMembers {
  const bytes = new Map<string, Buffer | string>()
  const bySource = new Map<string, string>()
  for (const one of held.values()) {
    const bundleName = assetNames({ tag, family: one.name, version }).bundle
    for (const file of releasedFiles(one, version, held.keys())) {
      const member = `${packArchiveDir(one.name)}/${file.member}`
      bySource.set(file.source, member)
      const bundle = file.member === bundleName ? bundles.get(one.name) : undefined
      bytes.set(member, bundle ?? file.bytes)
    }
  }
  const required = (file: string): Buffer => {
    const found = readBlobAtRef(repoRoot, tag, file)
    if (found === null) throw new StageError(`${tag}: ${file} does not exist at that ref`)
    return found
  }
  for (const file of [LICENSE_FILE, NOTICE_FILE]) bytes.set(file, required(file))
  const format = conformanceFormatFile(repoRoot, tag)
  const versions = Object.fromEntries([...held.keys()].map((name) => [name, version]))
  bytes.set(
    PACK_CONFORMANCE_FORMAT_PATH,
    releasedText(required(format).toString('utf8'), { file: format, tag, versions }),
  )
  return { bytes, bySource }
}

/** The members of a pack's archive that deliver one declared interface. */
function packInterfaceFiles(
  tag: string,
  { bytes, bySource }: PackMembers,
  held: HeldSpecifications,
  declared: DeclaredInterface,
): RecordFile[] {
  const sources = [...held.values()]
    .flatMap(({ files }) => [...files.keys()])
    .filter((file) => declared.definitions.some((each) => matchesDefinition(each, file)))
  return sources.map((source) => {
    const path = bySource.get(source)
    const member = path === undefined ? undefined : bytes.get(path)
    if (path === undefined || member === undefined) {
      throw new StageError(
        `${tag}: interface "${declared.id}" names ${source}, which the archive does not carry`,
      )
    }
    return { path, sha256: sha256(member) }
  })
}

/** Stage a pack: every bundle, the one archive, and the SHA256SUMS of them. */
function stagePack(
  repoRoot: string,
  tag: string,
  version: string,
  outDir: string,
  options: StageOptions,
): StagedFile[] {
  rmSync(join(outDir, CHECKSUMS_FILE), { force: true })
  if (!tagExists(repoRoot, tag)) throw new StageError(`${tag} does not exist`)
  const atTag = readLedgerAt(repoRoot, tag)
  for (const name of releaseAssets(recordedAt(atTag, tag)))
    rmSync(join(outDir, name), { force: true })
  const packs = packsOf(atTag)
  const pack = packs[tag]
  if (pack === undefined) throw new StageError(`${tag}: the tag's own ledger does not record it`)
  const baseRef = options.baseLedgerRef ?? resolveBaseLedgerRef()
  const onBase = packsOf(readLedgerAt(repoRoot, baseRef))[tag]
  if (onBase === undefined) {
    throw new StageError(
      `${tag}: ${baseRef}'s ledger does not record it. A release is staged only once its ` +
        'entry is on the default branch.',
    )
  }
  if (!samePack(onBase, pack)) {
    throw new StageError(`${tag}: the tag's ledger entry differs from ${baseRef}'s`)
  }

  const { [tag]: _, ...others } = packs
  const last = earlierPack(repoRoot, { version: 3, releases: atTag.releases, packs: others })
  const failures = new Failures()
  const held = specificationsAt(repoRoot, tag)
  const bundles = packBundles(repoRoot, tag, version, held)
  const found = describePack(held, version, last, digestsOf(bundles), failures)
  if (failures.count === 0)
    for (const difference of packDifferences(pack, found, tag))
      failures.add(`${tag}: ${difference}`)
  if (failures.count > 0) throw new StageError(failures.messages.join('\n'))

  const commit = tagCommit(repoRoot, tag)
  const members = packMembers(repoRoot, tag, version, held, bundles)
  const record = stagedRecord(
    readDeclarationsAt(repoRoot, tag),
    PACK_OUTPUT_ID,
    version,
    tag,
    commit,
    (declared) => packInterfaceFiles(tag, members, held, declared),
  )
  const specification = { tag, commit, specifications: pack as unknown as Json }
  members.bytes.set(RELEASE_RECORD_ARCHIVE_PATH, canonicalJson(record))
  members.bytes.set(SPECIFICATION_RECORD_ARCHIVE_PATH, canonicalJson(specification))

  const root = mkdtempSync(join(tmpdir(), 'musher-stage-'))
  try {
    for (const [path, bytes] of members.bytes) writeMember(join(root, ...path.split('/')), bytes)
    normalizeModes(root)
    const archive = deterministicArchive(root, ...readdirSync(root).sort())
    mkdirSync(outDir, { recursive: true })
    const byName = new Map<string, Buffer | string>(
      [...bundles].map(([family, bundle]) => [assetNames({ tag, family, version }).bundle, bundle]),
    )
    const staged = releaseAssets(recordedAt(atTag, tag)).map((name) => {
      const path = join(outDir, name)
      const bytes = byName.get(name) ?? archive
      writeFileSync(path, bytes)
      return { name, path, sha256: sha256(bytes) }
    })
    writeFileSync(join(outDir, CHECKSUMS_FILE), checksums(staged))
    return staged
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

/** `sha256sum` format, one line for each file. */
function checksums(staged: readonly StagedFile[]): string {
  return staged.map((file) => `${file.sha256}  ${file.name}\n`).join('')
}

function main(): void {
  const [tag, out] = process.argv.slice(2)
  if (tag === undefined || tag === '') {
    console.error('Usage: bun src/publication/stage.ts <family>/v<X.Y.Z>|v<X.Y.Z> [out-dir]')
    process.exit(2)
  }
  let staged: StagedFile[]
  try {
    staged = stageRelease(REPO_ROOT, tag, out ?? inRepo(REPO_ROOT, RELEASE_STAGE_DIR))
  } catch (error) {
    if (error instanceof LayoutError) failCli(error)
    if (!(error instanceof StageError)) throw error
    for (const line of error.message.split('\n')) console.error(`  ✗ ${line}`)
    process.exit(1)
  }
  // `sha256sum` format, so the release job can compare and attest directly.
  process.stdout.write(checksums(staged))
}

if (import.meta.main) main()
