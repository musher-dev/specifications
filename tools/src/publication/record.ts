/**
 * Record pending releases in `published.json` (`task release:record`).
 *
 * Runs on a release-please pull request branch, before the tag exists.
 * The organization's rulesets allow only squash merges, and release-please
 * rebases its branch on each push to main, so the merge commit's tree is the
 * head's tree and an entry written here describes the commit that gets tagged
 * (docs/adr/0023 §3). An up-to-date branch is no longer enforced, so that
 * rests on release-please keeping its branch current.
 *
 * For each manifest version that is not tagged it writes `path`, `tree` (git's
 * tree id of the family's directory at HEAD), `bundleSha256` (the pinned
 * bundle built from HEAD, null for core) and, for a kind family,
 * `requires` (exact manifest versions of its declared dependencies). It inserts or updates such pending
 * entries (a branch updated from `main` is re-recorded, not left stale) and
 * never rewrites an entry whose tag exists.
 *
 * The dependency gates run before anything is written. When the only thing in
 * the way is that another family has to release first, the gates are holding the
 * release as designed: it exits with `WAITING_EXIT_CODE` rather than 1, so
 * release.yml can tell a wait from a failure. Nothing is written either way.
 *
 * Where the manifest names a pack (`packManifestVersion`), that pack is what is
 * recorded: core and every family at HEAD, in one entry (docs/adr/0091 §3). They
 * are in one commit, so nothing waits and no gate has anything to decide.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isDirty, listTreeFiles, tagExists, treeId } from '../lib/git.ts'
import {
  assertDeclaredMajor,
  Failures,
  inRepo,
  type Json,
  LEDGER_FILE,
  manifestFamily,
  REPO_ROOT,
  releaseDirPaths,
  SPECIFICATIONS_ROOT,
} from '../lib/layout.ts'
import { pinnedBundle } from '../schema/bundle.ts'
import { gitReader } from '../schema/sources.ts'
import { assertCoreGatePending, type PendingKindRelease } from './core-gate.ts'
import { assertDependencyContent, selectDependencies } from './dependency-gate.ts'
import {
  type Ledger,
  type LedgerEntry,
  type Pack,
  packsOf,
  readLedger,
  sameEntry,
  samePack,
  serializeLedger,
  validateLedger,
} from './ledger.ts'
import {
  assertFollows,
  describePack,
  digestsOf,
  earlierPack,
  packBundles,
  specificationsAt,
} from './packs.ts'
import {
  isCore,
  isReleaseTag,
  packManifestVersion,
  packTag,
  readManifest,
  releaseTag,
  sha256,
  UNRELEASED_VERSION,
} from './releases.ts'

export interface RecordResult {
  /** Entries added. */
  readonly recorded: string[]
  /** Pending entries whose fields changed. */
  readonly updated: string[]
  /** Pending entries dropped because their manifest moved to another version. */
  readonly dropped: string[]
  readonly changed: boolean
  readonly warnings: string[]
}

/** The exit code BSD's conventions give a temporary failure: not an error, try again later. */
export const WAITING_EXIT_CODE = 75

/** A gate refused, or HEAD cannot be recorded. Nothing was written. */
export class RecordError extends Error {
  readonly problems: readonly string[]
  /** The families to release first, when that is all that refused. */
  readonly waitsFor: readonly string[]

  constructor(failures: Failures) {
    super(failures.messages.join('\n'))
    this.name = 'RecordError'
    this.problems = failures.messages
    this.waitsFor = failures.waitsFor
  }
}

export function record(repoRoot: string): RecordResult {
  const manifest = readManifest(repoRoot)
  const pack = packManifestVersion(manifest)
  if (pack !== null) return recordPack(repoRoot, pack)
  const ledger = readLedger(repoRoot)
  const releases: { [tag: string]: LedgerEntry } = { ...ledger.releases }
  const result = { recorded: [] as string[], updated: [] as string[], dropped: [] as string[] }
  const failures = new Failures()
  const gated: PendingKindRelease[] = []

  for (const [key, version] of Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b))) {
    const family = manifestFamily(key)
    if (family === null || version === UNRELEASED_VERSION) continue
    const tag = releaseTag(family, version)
    if (tagExists(repoRoot, tag)) continue

    // A release branch rewritten to another version leaves the old pending
    // entry behind. It was never tagged and is not on the base branch, so
    // dropping it unpublishes nothing.
    for (const [other, entry] of Object.entries(releases)) {
      if (other === tag || entry.path !== key || tagExists(repoRoot, other)) continue
      delete releases[other]
      result.dropped.push(other)
    }

    // The entry describes HEAD, so the directory must be HEAD.
    if (isDirty(repoRoot, key)) {
      failures.add(`${tag}: ${key} has uncommitted changes. Commit them, then record.`)
      continue
    }
    const tree = treeId(repoRoot, 'HEAD', key)
    if (tree === null) {
      failures.add(`${tag}: ${key} does not exist at HEAD`)
      continue
    }

    const major = `v${version.split('.')[0]}`
    if (!assertDeclaredMajor(repoRoot, tag, family, major, failures)) continue

    let entry: LedgerEntry
    if (isCore(family)) {
      if (listTreeFiles(repoRoot, 'HEAD', releaseDirPaths(key).schemas).length > 0) {
        failures.add(`${tag}: core publishes no schema, but ${releaseDirPaths(key).schemas} exists`)
        continue
      }
      entry = { path: key, tree, bundleSha256: null }
    } else {
      const bundle = pinnedBundle({ name: family, major, repoRoot }, version, {
        reader: gitReader(repoRoot, 'HEAD'),
      })
      if (bundle === null) {
        failures.add(`${tag}: ${releaseDirPaths(key).src} has no schema modules at HEAD`)
        continue
      }
      const requires = selectDependencies(repoRoot, key, failures)
      entry = { path: key, tree, bundleSha256: sha256(bundle), requires }
      gated.push({ tag, path: key, requiresCore: requires.core ?? UNRELEASED_VERSION })
    }

    const previous = releases[tag]
    if (previous === undefined) result.recorded.push(tag)
    else if (!sameEntry(previous, entry)) result.updated.push(tag)
    releases[tag] = entry
  }

  const warnings: string[] = []
  // The gates read the entries of this whole set, which are not written yet.
  const next: Ledger = { ...ledger, releases }
  assertCoreGatePending(repoRoot, failures, warnings, gated, next)
  for (const pending of gated) {
    const requires = releases[pending.tag]?.requires
    if (requires !== undefined)
      assertDependencyContent(
        repoRoot,
        pending.tag,
        pending.path,
        requires,
        failures,
        warnings,
        'HEAD',
        next,
      )
  }
  if (failures.count > 0) throw new RecordError(failures)
  return { ...result, changed: writeLedger(repoRoot, next), warnings }
}

/** Write the ledger, and say whether that changed it. */
function writeLedger(repoRoot: string, ledger: Ledger): boolean {
  const path = inRepo(repoRoot, LEDGER_FILE)
  const text = serializeLedger(ledger)
  const current = existsSync(path) ? readFileSync(path, 'utf8') : ''
  const changed = current !== text
  if (changed) writeFileSync(path, text, 'utf8')
  return changed
}

/** Record the pack `version`, unless it is tagged already or none has been proposed. */
function recordPack(repoRoot: string, version: string): RecordResult {
  const tag = packTag(version)
  const ledger = readLedger(repoRoot)
  const result = { recorded: [] as string[], updated: [] as string[], dropped: [] as string[] }
  if (version === UNRELEASED_VERSION || tagExists(repoRoot, tag))
    return { ...result, changed: false, warnings: [] }

  // As for a family: an untagged pack under another version was never published.
  const recorded = Object.entries(packsOf(ledger))
  const tagged = recorded.filter(([other]) => tagExists(repoRoot, other))
  const before: Ledger = {
    version: 3,
    releases: ledger.releases,
    packs: Object.fromEntries(tagged),
  }
  const pending = recorded.filter(([other]) => before.packs[other] === undefined)
  result.dropped.push(...pending.map(([other]) => other).filter((other) => other !== tag))

  const failures = new Failures()
  if (isDirty(repoRoot, SPECIFICATIONS_ROOT)) {
    failures.add(
      `${tag}: ${SPECIFICATIONS_ROOT} has uncommitted changes. Commit them, then record.`,
    )
    throw new RecordError(failures)
  }
  let pack: Pack = {}
  try {
    const held = specificationsAt(repoRoot, 'HEAD')
    const digest = digestsOf(packBundles(repoRoot, 'HEAD', version, held))
    pack = describePack(held, version, earlierPack(repoRoot, before), digest, failures)
  } catch (error) {
    failures.add(`${tag}: ${(error as Error).message}`)
  }
  if (failures.count > 0) throw new RecordError(failures)

  assertFollows(before, version, pack, failures)
  const next: Ledger = { ...before, packs: { ...before.packs, [tag]: pack } }
  // What the specifications say of each other: each applies a major the pack holds.
  validateLedger(JSON.parse(serializeLedger(next)) as Json, failures)
  if (failures.count > 0) throw new RecordError(failures)

  const previous = packsOf(ledger)[tag]
  if (previous === undefined) result.recorded.push(tag)
  else if (!samePack(previous, pack)) result.updated.push(tag)
  return { ...result, changed: writeLedger(repoRoot, next), warnings: [] }
}

function main(): void {
  let result: RecordResult
  try {
    result = record(REPO_ROOT)
  } catch (error) {
    if (!(error instanceof RecordError)) throw error
    for (const problem of error.problems) console.error(`  ✗ ${problem}`)
    if (error.waitsFor.length > 0) {
      const waiting = `Nothing is wrong: this release waits for ${error.waitsFor.join(', ')} to release first.`
      console.error(`\n${waiting} ${LEDGER_FILE} was not changed.`)
      // Not GITHUB_ACTIONS, which release.yml turns off for this task.
      if (process.env.GITHUB_RUN_ID !== undefined)
        console.log(`::notice title=Release held by the dependency gate::${waiting}`)
      process.exit(WAITING_EXIT_CODE)
    }
    console.error(`\n${error.problems.length} problem(s) found. ${LEDGER_FILE} was not changed.`)
    process.exit(1)
  }
  for (const tag of result.recorded) console.log(`  ✓ recorded ${tag}`)
  for (const tag of result.updated) console.log(`  ✓ updated ${tag}`)
  for (const tag of result.dropped) {
    console.log(`  · dropped ${tag}${isReleaseTag(tag) ? ': its manifest moved on' : ''}`)
  }
  for (const warning of result.warnings) console.log(`  ! ${warning}`)
  console.log(result.changed ? `${LEDGER_FILE} updated.` : `${LEDGER_FILE} already current.`)
}

if (import.meta.main) main()
