/** Exact normative dependencies, derived from the specification's own tables. */
import { existsSync, readFileSync } from 'node:fs'
import { parseBindings } from '../lib/bindings.ts'
import { isAncestor, logRange, readBlobAtRef, tagExists, treeId } from '../lib/git.ts'
import {
  CORE_FAMILY,
  type Failures,
  familyPaths,
  inRepo,
  RELEASE_PLEASE_MANIFEST_FILE,
  releaseDirPaths,
} from '../lib/layout.ts'
import { classifyCommit, releasableTypes } from './core-gate.ts'
import {
  type Ledger,
  type LedgerEntry,
  ledgerAtRef,
  pendingAtHead,
  readLedger,
  sameEntry,
} from './ledger.ts'
import { compareVersions, readManifest, releasedManifestVersion, releaseTag } from './releases.ts'

export type Dependencies = NonNullable<LedgerEntry['requires']>
export interface PinnedDependency {
  readonly tag: string
  readonly entry: LedgerEntry
}

function declarations(repoRoot: string, path: string, failures: Failures, ref?: string) {
  const specPath = releaseDirPaths(path).spec
  const text =
    ref === undefined
      ? existsSync(inRepo(repoRoot, specPath))
        ? readFileSync(inRepo(repoRoot, specPath), 'utf8')
        : null
      : readBlobAtRef(repoRoot, ref, specPath)?.toString('utf8')
  if (text == null) {
    failures.add(`${specPath}: specification is missing`)
    return []
  }
  try {
    const bindings = parseBindings(text)
    if (bindings === null) {
      failures.add(
        `${specPath}: §2 declares no normative dependencies, so it cites no core major version`,
      )
      return []
    }
    return bindings.dependencies
  } catch (error) {
    failures.add(`${specPath}: ${(error as Error).message}`)
    return []
  }
}

/** Choose direct dependencies once, using the declared major versions. */
export function selectDependencies(
  repoRoot: string,
  path: string,
  failures: Failures,
): Dependencies {
  const manifest = readManifest(repoRoot)
  const selected: Record<string, string> = {}
  const declared = declarations(repoRoot, path, failures)
  for (const dependency of declared) {
    const key = familyPaths(dependency.family, dependency.line).manifestKey
    const version = releasedManifestVersion(manifest, key, dependency.line)
    if (version === null) {
      failures.addWait(
        dependency.family,
        `${path}: ${dependency.family} ${dependency.line} has never been released ` +
          `(${RELEASE_PLEASE_MANIFEST_FILE} reads ${manifest[key] ?? '<absent>'} for ${key}). ` +
          `${dependency.family} ${dependency.line} releases first.`,
      )
      continue
    }
    selected[dependency.family] = version
  }
  // A core that is cited and has never released is already reported, as a wait.
  if (!declared.some((dependency) => dependency.family === CORE_FAMILY))
    failures.add(`${path}: cites no released core major version`)
  return selected as Dependencies
}

/**
 * Verify the pinned graph without rebuilding or reclassifying historical artifacts.
 *
 * Seen from HEAD, a dependency may be pending in the same ledger rather than
 * tagged, when the tree recorded for it is HEAD's: the two are then released as
 * one set and tagged at one commit (docs/adr/0082 §3). Seen from a tag, every
 * dependency is tagged.
 */
export function dependencyClosure(
  repoRoot: string,
  tag: string,
  requires: Dependencies,
  failures: Failures,
  ledger: Ledger = readLedger(repoRoot),
  targetRef = 'HEAD',
): Map<string, PinnedDependency> {
  const found = new Map<string, PinnedDependency>()
  const active = new Set<string>([tag])
  /** The pin each family was first found by. No consumer means the release itself. */
  const pins = new Map<string, { readonly version: string; readonly consumer?: string }>()
  function visit(family: string, version: string, consumerRef: string, consumer?: string): void {
    const dependencyTag = releaseTag(family, version)
    if (active.has(dependencyTag)) {
      failures.add(`${tag}: dependency cycle at ${dependencyTag}`)
      return
    }
    const previous = found.get(family)
    if (previous !== undefined && previous.tag !== dependencyTag) {
      // Whichever dependency holds the older pin was released before the newer
      // one existed, and releasing it again moves that pin.
      const pin = pins.get(family)
      const stale =
        pin !== undefined && compareVersions(pin.version, version) < 0 ? pin.consumer : consumer
      const message = `${tag}: conflicting ${family} releases ${previous.tag} and ${dependencyTag}`
      if (stale === undefined) failures.add(message)
      else failures.addWait(stale, message)
      return
    }
    const sibling = consumerRef === 'HEAD' && pendingAtHead(repoRoot, dependencyTag, ledger)
    if (!sibling && !tagExists(repoRoot, dependencyTag)) {
      failures.add(`${tag}: ${dependencyTag} does not exist; release dependencies first`)
      return
    }
    if (!sibling && !isAncestor(repoRoot, dependencyTag, consumerRef)) {
      failures.add(`${tag}: ${dependencyTag} is not an ancestor of it (${consumerRef})`)
    }
    if (previous !== undefined) return
    const entry = ledger.releases[dependencyTag]
    if (entry === undefined) {
      failures.add(`${tag}: ${dependencyTag} has no ledger entry`)
      return
    }
    if (!sibling) {
      const own = ledgerAtRef(repoRoot, dependencyTag).releases[dependencyTag]
      if (
        own === undefined ||
        !sameEntry(own, entry) ||
        treeId(repoRoot, dependencyTag, entry.path) !== entry.tree
      ) {
        failures.add(`${tag}: ${dependencyTag} does not match its immutable ledger and tree`)
        return
      }
    }
    found.set(family, { tag: dependencyTag, entry })
    pins.set(family, consumer === undefined ? { version } : { version, consumer })
    active.add(dependencyTag)
    for (const [nextFamily, nextVersion] of Object.entries(entry.requires ?? {})) {
      visit(nextFamily, nextVersion, sibling ? 'HEAD' : dependencyTag, family)
    }
    active.delete(dependencyTag)
  }
  for (const [family, version] of Object.entries(requires)) visit(family, version, targetRef)
  return new Map([...found].sort(([a], [b]) => a.localeCompare(b)))
}

/** Pending releases and tag-owned staging check declared major versions and changed dependency rules. */
export function assertDependencyContent(
  repoRoot: string,
  tag: string,
  path: string,
  requires: Dependencies,
  failures: Failures,
  warnings: string[],
  ref = 'HEAD',
  ledger: Ledger = readLedger(repoRoot),
): void {
  const declared = declarations(repoRoot, path, failures, ref === 'HEAD' ? undefined : ref)
  const names = new Set(declared.map((dependency) => dependency.family))
  for (const dependency of declared) {
    const version = requires[dependency.family]
    const message = `${tag}: requires.${dependency.family} must select the declared major version, ${dependency.line}`
    // selectDependencies leaves out only a dependency that has never released.
    if (version === undefined) failures.addWait(dependency.family, message)
    else if (`v${version.split('.')[0]}` !== dependency.line) failures.add(message)
  }
  for (const family of Object.keys(requires)) {
    if (!names.has(family)) failures.add(`${tag}: undeclared dependency ${family}`)
  }
  const closure = dependencyClosure(repoRoot, tag, requires, failures, ledger, ref)
  const types = releasableTypes(repoRoot)
  for (const [family, dependency] of closure) {
    // Existing core gate retains its more specific diagnostics and warning contract.
    if (family === 'core') continue
    // Pending in this set, at HEAD's own tree: nothing can have changed since.
    if (!tagExists(repoRoot, dependency.tag)) continue
    // Where the layout keeps the family now, not where its entry says it lived: a
    // directory that has moved since takes no more commits, and would look unchanged.
    const major = `v${dependency.tag.slice(`${family}/v`.length).split('.')[0]}`
    const { dir, readme } = familyPaths(family, major)
    const changes = logRange(repoRoot, dependency.tag, ref, dir, [readme])
    const releasable = changes.filter(
      (change) => classifyCommit(change.subject, change.body, types) === 'releasable',
    )
    if (releasable.length > 0)
      failures.addWait(
        family,
        `${tag}: ${family} carries releasable commit(s) since ${dependency.tag}; release it first`,
      )
    else if (changes.length > 0)
      warnings.push(`${tag}: ${family} carries non-releasable commit(s) since ${dependency.tag}`)
  }
}
