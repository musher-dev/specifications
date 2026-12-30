/**
 * Record the pending pack in `published.json` (`task release:record`).
 *
 * Runs on the release-please pull request branch, before the tag exists.
 * The organization's rulesets allow only squash merges, and release-please
 * rebases its branch on each push to main, so the merge commit's tree is the
 * head's tree and an entry written here describes the commit that gets tagged
 * (docs/adr/0023 §3). An up-to-date branch is no longer enforced, so that
 * rests on release-please keeping its branch current.
 *
 * The entry holds core and every family at HEAD, for the one version the
 * manifest names (docs/adr/0091 §3). A pending entry is written again when its
 * branch moves and dropped when its version does; one whose tag exists is never
 * rewritten. Nothing is written when HEAD cannot be released.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isDirty, tagExists } from '../lib/git.ts'
import {
  Failures,
  inRepo,
  type Json,
  LEDGER_FILE,
  REPO_ROOT,
  SPECIFICATIONS_ROOT,
} from '../lib/layout.ts'
import {
  type Ledger,
  type Pack,
  packsOf,
  readLedger,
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
import { manifestVersion, packTag, UNRELEASED_VERSION } from './releases.ts'

export interface RecordResult {
  /** The pack added, if it was. */
  readonly recorded: string[]
  /** The pending pack, if its entry changed. */
  readonly updated: string[]
  /** Pending packs dropped because the manifest moved to another version. */
  readonly dropped: string[]
  readonly changed: boolean
}

/** HEAD cannot be recorded. Nothing was written. */
export class RecordError extends Error {
  readonly problems: readonly string[]

  constructor(failures: Failures) {
    super(failures.messages.join('\n'))
    this.name = 'RecordError'
    this.problems = failures.messages
  }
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

/** Record the pack the manifest names, unless it is tagged already or none has been proposed. */
export function record(repoRoot: string): RecordResult {
  const version = manifestVersion(repoRoot)
  const tag = packTag(version)
  const ledger = readLedger(repoRoot)
  const result = { recorded: [] as string[], updated: [] as string[], dropped: [] as string[] }
  if (version === UNRELEASED_VERSION || tagExists(repoRoot, tag))
    return { ...result, changed: false }

  // A release branch rewritten to another version leaves the old pending entry
  // behind. It was never tagged and is not on the base branch, so dropping it
  // unpublishes nothing.
  const recorded = Object.entries(packsOf(ledger))
  const tagged = recorded.filter(([other]) => tagExists(repoRoot, other))
  const before: Ledger = {
    version: 3,
    releases: ledger.releases,
    packs: Object.fromEntries(tagged),
  }
  const pending = recorded.filter(([other]) => before.packs[other] === undefined)
  result.dropped.push(...pending.map(([other]) => other).filter((other) => other !== tag))

  // The entry describes HEAD, so the directory must be HEAD.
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
  return { ...result, changed: writeLedger(repoRoot, next) }
}

function main(): void {
  let result: RecordResult
  try {
    result = record(REPO_ROOT)
  } catch (error) {
    if (!(error instanceof RecordError)) throw error
    for (const problem of error.problems) console.error(`  ✗ ${problem}`)
    console.error(`\n${error.problems.length} problem(s) found. ${LEDGER_FILE} was not changed.`)
    process.exit(1)
  }
  for (const tag of result.recorded) console.log(`  ✓ recorded ${tag}`)
  for (const tag of result.updated) console.log(`  ✓ updated ${tag}`)
  for (const tag of result.dropped) console.log(`  · dropped ${tag}: the manifest moved on`)
  console.log(result.changed ? `${LEDGER_FILE} updated.` : `${LEDGER_FILE} already current.`)
}

if (import.meta.main) main()
