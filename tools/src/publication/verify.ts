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
 * A pack is held to the same four (docs/adr/0091 §3). Its entry is read again
 * from its tag, or from HEAD while it is pending: each specification's path,
 * tree and major, what it applies, and `changedIn` against the pack before. As
 * for a release, only a pending pack's bundles are rebuilt; the digests of a
 * tagged one are those its own ledger recorded. Every pack also follows what was
 * released before it (`assertFollows`).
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
  SPECIFICATIONS_ROOT,
} from '../lib/layout.ts'
import { pinnedBundle } from '../schema/bundle.ts'
import { assertCoreGatePending } from './core-gate.ts'
import { assertDependencyContent, dependencyClosure } from './dependency-gate.ts'
import {
  EMPTY_LEDGER,
  type Ledger,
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
  isCore,
  packManifestVersion,
  packTag,
  parsePackTag,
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
  verifyPacks(repoRoot, ledger, packManifestVersion(manifest), failures, warnings)

  const known = new Set(recorded)
  for (const tag of [...tags.map((release) => release.tag), ...packTags]) {
    if (known.has(tag)) continue
    failures.add(
      `${tag} is tagged but absent from ${LEDGER_FILE}. Every published version is ` +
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

/** Verify every recorded pack, oldest first and a pending one last. */
function verifyPacks(
  repoRoot: string,
  ledger: Ledger,
  proposed: string | null,
  failures: Failures,
  warnings: string[],
): void {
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
        failures.add(
          `${tag}: the tag's own ${LEDGER_FILE} does not record it. An entry is written on the ` +
            'release pull request, so the tagged commit carries it.',
        )
      } else if (!samePack(own, pack)) {
        failures.add(`${tag}: the entry differs from the one in the tag's own ${LEDGER_FILE}`)
      }
    } else if (version !== proposed) {
      failures.add(
        `${LEDGER_FILE}: ${tag} has no tag and ${RELEASE_PLEASE_MANIFEST_FILE} reads ` +
          `${proposed ?? '<absent>'} for ${SPECIFICATIONS_ROOT}. A pack without a tag is only ` +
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

/**
 * Every manifest version other than 0.0.0 that is neither tagged nor recorded,
 * as `<key> reads <version>, which is neither tagged nor recorded`.
 */
export function unrecordedVersions(
  repoRoot: string,
  ledger: Ledger = readLedger(repoRoot),
): string[] {
  if (isEmptyRepository(repoRoot)) return []
  const known = new Set(recordedTags(ledger))
  const found: string[] = []
  for (const [key, version] of Object.entries(readManifest(repoRoot))) {
    if (version === UNRELEASED_VERSION) continue
    const family = manifestFamily(key)
    if (family === null && key !== SPECIFICATIONS_ROOT) continue
    const tag = family === null ? packTag(version) : releaseTag(family, version)
    if (known.has(tag) || tagExists(repoRoot, tag)) continue
    found.push(`${key} reads ${version}, which is neither tagged nor recorded`)
  }
  return found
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
