/**
 * Stage the files a pack's release attaches: `task release:stage TAG=v<X.Y.Z>`
 * (docs/adr/0023 §2, docs/adr/0091 §6).
 *
 * Runs in the release job, checked out at the tag, on the tag's own tooling. So
 * a release of one family, from before the first pack, is staged by the tools at
 * its own tag, and these stage packs alone.
 *
 * The pack is read again whole at its tag and refused unless it is what both the
 * tag's own ledger and the default branch's record (`origin/main`, or
 * `BASE_LEDGER_REF`). It stages every family's bundle, one
 * `specifications-pack-v<X.Y.Z>.tar.gz` that holds each specification once at its
 * root, and the SHA256SUMS of them all. Its `release.json` lists every interface
 * the output `pack` delivers, and its `specification.json` is the ledger's entry
 * with the tag and commit. It needs no other release.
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
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { readBlobAtRef, tagCommit, tagExists } from '../lib/git.ts'
import {
  CONFORMANCE_FORMAT_FILE,
  canonicalJson,
  Failures,
  failCli,
  inRepo,
  type Json,
  LayoutError,
  LICENSE_FILE,
  NOTICE_FILE,
  PACK_CONFORMANCE_FORMAT_PATH,
  packArchiveDir,
  RELEASE_RECORD_ARCHIVE_PATH,
  RELEASE_STAGE_DIR,
  REPO_ROOT,
  SPECIFICATION_RECORD_ARCHIVE_PATH,
} from '../lib/layout.ts'
import { type Ledger, ledgerAtRef, packsOf, recordedAt, samePack } from './ledger.ts'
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
  releaseRecord,
} from './release-record.ts'
import { assetNames, CHECKSUMS_FILE, parsePackTag, releaseAssets, sha256 } from './releases.ts'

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
  const versions = Object.fromEntries([...held.keys()].map((name) => [name, version]))
  bytes.set(
    PACK_CONFORMANCE_FORMAT_PATH,
    releasedText(required(CONFORMANCE_FORMAT_FILE).toString('utf8'), {
      file: CONFORMANCE_FORMAT_FILE,
      tag,
      versions,
    }),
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
export function stageRelease(
  repoRoot: string,
  tag: string,
  outDir: string,
  options: StageOptions = {},
): StagedFile[] {
  const version = parsePackTag(tag)
  if (version === null) throw new StageError(`${tag} is not the tag of a pack`)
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
    console.error('Usage: bun src/publication/stage.ts v<X.Y.Z> [out-dir]')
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
