/**
 * Verify what this repository claims to have published, offline, against git:
 * `task check:published` (docs/adr/0023 §4).
 *
 *   entry + tag     `<tag>:<path>` must have the recorded tree id, and the tag's
 *                   own ledger must hold the same entry, and a kind family's core
 *                   tag must be an ancestor of it. Nothing is rebuilt and no
 *                   commit is reclassified: a released version is never
 *                   re-judged by newer tooling or configuration. Its bytes are
 *                   checked online, against the immutable release asset, by
 *                   `fetch.ts`.
 *   entry, no tag   a release pull request mid-flight. The manifest must name
 *                   the version, `tree` must equal `HEAD:<path>`, the pinned
 *                   bundle built from the working tree must hash to
 *                   `bundleSha256`, and the pending core gate must pass.
 *   tag, no entry   a tag created outside the release flow. Always a failure.
 *   manifest only   a manifest version other than 0.0.0 that is neither tagged
 *                   nor recorded: a release pull request whose ledger commit has
 *                   not landed. A failure, so the pull request cannot merge
 *                   until the `ledger` job of `release.yml` records it (docs/adr/0023 §4).
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { existsSync } from 'node:fs'
import { isDirty, isEmptyRepository, isShallow, tagExists, treeId } from '../lib/git.ts'
import {
  assertDeclaredMajor,
  Failures,
  familyPaths,
  inRepo,
  LEDGER_FILE,
  manifestFamily,
  RELEASE_PLEASE_MANIFEST_FILE,
  REPO_ROOT,
  releaseDirPaths,
} from '../lib/layout.ts'
import { pinnedBundle } from '../schema/bundle.ts'
import { assertCoreGatePending } from './core-gate.ts'
import { assertDependencyContent, dependencyClosure } from './dependency-gate.ts'
import { type Ledger, ledgerAtRef, readLedger, sameEntry } from './ledger.ts'
import {
  discoverReleases,
  isCore,
  parseReleaseTag,
  readManifest,
  releaseTag,
  sha256,
  UNRELEASED_VERSION,
} from './releases.ts'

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
  const recorded = Object.keys(ledger.releases)
  if (recorded.length > 0 && tags.length === 0 && isShallow(repoRoot)) {
    failures.add(
      `${LEDGER_FILE} records ${recorded.length} release(s) but this is a shallow clone with ` +
        'no tags. Run `git fetch --tags --unshallow`; publishing from here would drop every ' +
        'pinned version.',
    )
    return
  }

  const manifest = readManifest(repoRoot)
  const pendingKinds: { tag: string; path: string; requiresCore: string }[] = []

  for (const [tag, entry] of Object.entries(ledger.releases)) {
    const release = parseReleaseTag(tag)
    if (release === null) continue // validateLedger already refused it

    if (tagExists(repoRoot, tag)) {
      const tree = treeId(repoRoot, tag, entry.path)
      if (tree === null) {
        failures.add(`${tag}: ${entry.path} does not exist at that tag`)
        continue
      }
      if (tree !== entry.tree) {
        failures.add(
          `${tag}: ${entry.path} has tree ${tree}, but ${LEDGER_FILE} records ${entry.tree}. ` +
            'A released version has been altered: the tag was rewritten or the ledger edited.',
        )
        continue
      }
      const own = ledgerAtRef(repoRoot, tag).releases[tag]
      if (own === undefined) {
        failures.add(
          `${tag}: the tag's own ${LEDGER_FILE} does not record it. An entry is written on the ` +
            'release pull request, so the tagged commit carries it.',
        )
        continue
      }
      if (!sameEntry(own, entry)) {
        failures.add(`${tag}: the entry differs from the one in the tag's own ${LEDGER_FILE}`)
        continue
      }
      if (entry.requires !== undefined) {
        dependencyClosure(repoRoot, tag, entry.requires, failures, ledger, tag)
      }
      continue
    }

    // Pending. The tag does not exist yet, so HEAD is the only place the release
    // can be, and the manifest is what says it is the one about to be tagged.
    const declared = manifest[entry.path]
    if (declared !== release.version) {
      failures.add(
        `${LEDGER_FILE}: ${tag} has no tag and ${RELEASE_PLEASE_MANIFEST_FILE} reads ` +
          `${declared ?? '<absent>'} for ${entry.path}. A ledger entry without a tag is only ` +
          'valid while its release is pending.',
      )
      continue
    }
    const expectedDir = familyPaths(release.family, release.major, repoRoot).dir
    if (entry.path !== expectedDir) {
      failures.add(
        `${tag}: pending at ${entry.path}, but this tooling builds it from ${expectedDir}`,
      )
      continue
    }
    if (!assertDeclaredMajor(repoRoot, tag, release.family, release.major, failures)) continue
    const head = treeId(repoRoot, 'HEAD', entry.path)
    if (head === null) {
      failures.add(`${tag}: ${entry.path} does not exist at HEAD`)
      continue
    }
    if (head !== entry.tree) {
      failures.add(
        `${tag}: ${entry.path} has tree ${head} at HEAD, but ${LEDGER_FILE} records ` +
          `${entry.tree}. Re-run \`task release:record\`.`,
      )
    }
    if (isDirty(repoRoot, entry.path)) {
      warnings.push(`${tag}: ${entry.path} has uncommitted changes; verified the working tree`)
    }
    if (isCore(release.family)) {
      if (existsSync(inRepo(repoRoot, releaseDirPaths(entry.path).schemas))) {
        failures.add(
          `${tag}: core publishes no schema, but ${releaseDirPaths(entry.path).schemas} exists`,
        )
      }
      continue
    }
    const bundle = pinnedBundle(
      { name: release.family, major: release.major, repoRoot },
      release.version,
    )
    if (bundle === null) {
      failures.add(`${tag}: pending, but ${releaseDirPaths(entry.path).src} has no schema modules`)
      continue
    }
    const actual = sha256(bundle)
    if (actual !== entry.bundleSha256) {
      failures.add(
        `${tag}: records bundleSha256 ${entry.bundleSha256}, but the pinned bundle built from ` +
          `${entry.path} hashes to ${actual}. Re-run \`task release:record\`.`,
      )
    }
    if (entry.requires !== undefined) {
      pendingKinds.push({ tag, path: entry.path, requiresCore: entry.requires.core })
      assertDependencyContent(repoRoot, tag, entry.path, entry.requires, failures, warnings)
    }
  }
  assertCoreGatePending(repoRoot, failures, warnings, pendingKinds)

  for (const release of tags) {
    if (ledger.releases[release.tag] !== undefined) continue
    failures.add(
      `${release.tag} is tagged but absent from ${LEDGER_FILE}. Every published version is ` +
        'recorded on its release pull request before it is tagged.',
    )
  }

  for (const message of unrecordedVersions(repoRoot, ledger)) {
    failures.add(
      `${message}. A release pull request cannot merge before its ledger entry: run ` +
        '`task release:record`, or wait for the ledger job of release.yml to push it.',
    )
  }
}

/**
 * Every manifest version other than 0.0.0 that is neither tagged nor recorded,
 * as `<key> reads <version>, which is neither tagged nor recorded`.
 */
export function unrecordedVersions(
  repoRoot: string,
  ledger: Ledger = readLedger(repoRoot),
): string[] {
  if (isEmptyRepository(repoRoot)) return []
  const found: string[] = []
  for (const [key, version] of Object.entries(readManifest(repoRoot))) {
    if (version === UNRELEASED_VERSION) continue
    const family = manifestFamily(key)
    if (family === null) continue
    const tag = releaseTag(family, version)
    if (ledger.releases[tag] !== undefined || tagExists(repoRoot, tag)) continue
    found.push(`${key} reads ${version}, which is neither tagged nor recorded`)
  }
  return found
}

function main(): void {
  const failures = new Failures()
  const warnings: string[] = []
  verifyPublications(REPO_ROOT, failures, warnings)
  for (const warning of warnings) console.log(`  ! ${warning}`)

  const ledger = failures.count === 0 ? readLedger(REPO_ROOT) : { releases: {} }
  const recorded = Object.keys(ledger.releases)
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
