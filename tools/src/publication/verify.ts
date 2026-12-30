/**
 * Verify what this repository claims to have published, offline, against git:
 * `task check:published` (docs/adr/0023 §4).
 *
 *   entry + tag     each specification of a pack, read again at the tag, must have
 *                   the path, tree and major recorded, what it applies, and
 *                   `changedIn` against the pack before; a release of one
 *                   family, from before the first pack, must have its tree id
 *                   and be cut after everything it `requires`. The tag's own
 *                   ledger must hold the same entry. No bundle is rebuilt: a
 *                   released version is never re-judged by newer tooling. Its
 *                   bytes are checked online, against the immutable release
 *                   asset, by `fetch.ts`.
 *   entry, no tag   the release pull request mid-flight. The manifest must name
 *                   the pack's version, and HEAD must hold what it records, its
 *                   bundles rebuilt. Always a failure for a release of one
 *                   family: none is pending any more (docs/adr/0091 §9).
 *   tag, no entry   a tag created outside the release flow. Always a failure.
 *   manifest only   a manifest version other than 0.0.0 that is neither tagged
 *                   nor recorded: a release pull request whose ledger commit has
 *                   not landed. A failure, so the pull request cannot merge
 *                   until the `ledger` job of `release.yml` records it (docs/adr/0023 §4).
 *
 * Every pack also follows what was released before it (`assertFollows`).
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { isAncestor, isDirty, isEmptyRepository, isShallow, tagExists, treeId } from '../lib/git.ts'
import {
  Failures,
  LEDGER_FILE,
  RELEASE_PLEASE_MANIFEST_FILE,
  REPO_ROOT,
  SPECIFICATIONS_ROOT,
} from '../lib/layout.ts'
import {
  EMPTY_LEDGER,
  type Ledger,
  type LedgerEntry,
  ledgerAtRef,
  packsOf,
  readLedger,
  recordedTags,
  sameEntry,
  samePack,
} from './ledger.ts'
import {
  assertFollows,
  describePack,
  digestsOf,
  type EarlierPack,
  packBundles,
  packDifferences,
  specificationsAt,
} from './packs.ts'
import {
  compareVersions,
  discoverPacks,
  discoverReleases,
  manifestVersion,
  packTag,
  parsePackTag,
  releaseTag,
  UNRELEASED_VERSION,
} from './releases.ts'

const notInOwnLedger =
  `the tag's own ${LEDGER_FILE} does not record it. An entry is written on the ` +
  'release pull request, so the tagged commit carries it.'

/** The working tree's ledger, or null with one failure per problem `readLedger` found. */
function loadLedger(repoRoot: string, failures: Failures): Ledger | null {
  try {
    return readLedger(repoRoot)
  } catch (error) {
    // `readLedger` throws every problem at once, one to a line.
    for (const problem of (error as Error).message.split('\n')) failures.add(problem)
    return null
  }
}

export function verifyPublications(
  repoRoot: string,
  failures: Failures,
  warnings: string[] = [],
): void {
  if (isEmptyRepository(repoRoot)) return
  const ledger = loadLedger(repoRoot, failures)
  if (ledger === null) return

  const tags = discoverReleases(repoRoot)
  const packTags = discoverPacks(repoRoot)
  const recorded = recordedTags(ledger)
  if (recorded.length > 0 && tags.length + packTags.length === 0 && isShallow(repoRoot)) {
    failures.add(
      `${LEDGER_FILE} records ${recorded.length} release(s) but this is a shallow clone with ` +
        'no tags. Run `git fetch --tags --unshallow`; publishing from here would drop every ' +
        'pinned version.',
    )
    return
  }

  for (const [tag, entry] of Object.entries(ledger.releases))
    verifyRelease(repoRoot, ledger, tag, entry, failures)
  verifyPacks(repoRoot, ledger, failures, warnings)

  const known = new Set(recorded)
  for (const tag of [...tags.map((release) => release.tag), ...packTags]) {
    if (known.has(tag)) continue
    failures.add(
      `${tag} is tagged but absent from ${LEDGER_FILE}. Every published version is ` +
        'recorded on its release pull request before it is tagged.',
    )
  }

  const unrecorded = unrecordedVersion(repoRoot, ledger)
  if (unrecorded !== null)
    failures.add(
      `${SPECIFICATIONS_ROOT} reads ${unrecorded}, which is neither tagged nor recorded. A release ` +
        'pull request cannot merge before its ledger entry: run `task release:record`, or wait ' +
        'for the ledger job of release.yml to push it.',
    )
}

/** Verify one family's release, made before the first pack, against its tag. */
function verifyRelease(
  repoRoot: string,
  ledger: Ledger,
  tag: string,
  entry: LedgerEntry,
  failures: Failures,
): void {
  if (!tagExists(repoRoot, tag)) {
    failures.add(
      `${LEDGER_FILE}: ${tag} has no tag, and no family is released on its own any more. ` +
        'Fetch the tags; if it is still missing, a released tag was deleted.',
    )
    return
  }
  const tree = treeId(repoRoot, tag, entry.path)
  if (tree === null) {
    failures.add(`${tag}: ${entry.path} does not exist at that tag`)
    return
  }
  if (tree !== entry.tree) {
    failures.add(
      `${tag}: ${entry.path} has tree ${tree}, but ${LEDGER_FILE} records ${entry.tree}. ` +
        'A released version has been altered: the tag was rewritten or the ledger edited.',
    )
    return
  }
  const own = ledgerAtRef(repoRoot, tag).releases[tag]
  if (own === undefined) {
    failures.add(`${tag}: ${notInOwnLedger}`)
    return
  }
  if (!sameEntry(own, entry)) {
    failures.add(`${tag}: the entry differs from the one in the tag's own ${LEDGER_FILE}`)
    return
  }
  // Each of these is an entry too, and so held to its own tag by this function.
  for (const [family, version] of Object.entries(entry.requires ?? {})) {
    const required = releaseTag(family, version)
    if (ledger.releases[required] === undefined)
      failures.add(`${tag}: ${required}, which it requires, has no ledger entry`)
    else if (tagExists(repoRoot, required) && !isAncestor(repoRoot, required, tag))
      failures.add(`${tag}: ${required} is not an ancestor of it`)
  }
}

/** Verify every recorded pack, oldest first and a pending one last. */
function verifyPacks(
  repoRoot: string,
  ledger: Ledger,
  failures: Failures,
  warnings: string[],
): void {
  const proposed = manifestVersion(repoRoot)
  const packs = Object.entries(packsOf(ledger))
    .map(([tag, pack]) => ({
      tag,
      pack,
      version: parsePackTag(tag) ?? '',
      tagged: tagExists(repoRoot, tag),
    }))
    .sort((a, b) => Number(b.tagged) - Number(a.tagged) || compareVersions(a.version, b.version))
  let before: Ledger = { version: 3, releases: ledger.releases, packs: {} }
  let last: EarlierPack | undefined
  for (const { tag, pack, version, tagged } of packs) {
    assertFollows(before, version, pack, failures)
    before = { ...before, packs: { ...packsOf(before), [tag]: pack } }

    if (tagged) {
      const own = packsOf(ledgerAtRef(repoRoot, tag))[tag]
      if (own === undefined) {
        failures.add(`${tag}: ${notInOwnLedger}`)
      } else if (!samePack(own, pack)) {
        failures.add(`${tag}: the entry differs from the one in the tag's own ${LEDGER_FILE}`)
      }
    } else if (version !== proposed) {
      failures.add(
        `${LEDGER_FILE}: ${tag} has no tag and ${RELEASE_PLEASE_MANIFEST_FILE} reads ` +
          `${proposed} for ${SPECIFICATIONS_ROOT}. A pack without a tag is only ` +
          'valid while its release is pending.',
      )
      continue
    } else if (isDirty(repoRoot, SPECIFICATIONS_ROOT)) {
      warnings.push(`${tag}: ${SPECIFICATIONS_ROOT} has uncommitted changes; verified HEAD`)
    }

    const ref = tagged ? tag : 'HEAD'
    const problems = new Failures()
    try {
      const held = specificationsAt(repoRoot, ref)
      const digest = tagged
        ? (name: string) => pack[name]?.bundleSha256 ?? null
        : digestsOf(packBundles(repoRoot, ref, version, held))
      const found = describePack(held, version, last, digest, problems)
      for (const difference of problems.count > 0 ? [] : packDifferences(pack, found, ref)) {
        problems.add(
          `${tag}: ${difference}. ` +
            (tagged
              ? 'A released version has been altered: the tag was rewritten or the ledger edited.'
              : 'Re-run `task release:record`.'),
        )
      }
      last = { pack, held }
    } catch (error) {
      problems.add(`${tag}: ${(error as Error).message}`)
    }
    for (const problem of problems.messages) failures.add(problem)
  }
}

/** The manifest's version where it is proposed and neither tagged nor recorded, else null. */
export function unrecordedVersion(
  repoRoot: string,
  ledger: Ledger = readLedger(repoRoot),
): string | null {
  const version = manifestVersion(repoRoot)
  if (version === UNRELEASED_VERSION || isEmptyRepository(repoRoot)) return null
  const tag = packTag(version)
  return packsOf(ledger)[tag] !== undefined || tagExists(repoRoot, tag) ? null : version
}

function main(): void {
  const failures = new Failures()
  const warnings: string[] = []
  verifyPublications(REPO_ROOT, failures, warnings)
  for (const warning of warnings) console.log(`  ! ${warning}`)

  const ledger = failures.count === 0 ? readLedger(REPO_ROOT) : EMPTY_LEDGER
  const recorded = recordedTags(ledger)
  const tagged = recorded.filter((tag) => tagExists(REPO_ROOT, tag)).length
  const pending = recorded.length - tagged
  const parts: string[] = []
  if (tagged > 0) parts.push(`${tagged} published version(s)`)
  if (pending > 0) parts.push(`${pending} pending release(s)`)
  failures.report(
    parts.length === 0
      ? `Nothing released or pending: ${LEDGER_FILE} is empty.`
      : `Verified ${parts.join(' and ')} against ${LEDGER_FILE} and git.`,
  )
}

if (import.meta.main) main()
