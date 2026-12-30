/**
 * Which releases a run finishes, in the order they are published:
 * `task release:plan` (docs/adr/0082 §4).
 *
 * Every tag the ledger records that has no published release is finished, not
 * only what this run tagged, so a run that failed or was cancelled is finished by
 * the next. A release comes after everything it requires. A pack is one release,
 * and requires no other.
 *
 * It names each release's assets too, so that release.yml never derives one from
 * a tag (`releaseAssets`).
 *
 * It asks GitHub nothing. release.yml lists the releases and hands them over, so
 * this runs without a token.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { tagCommit, tagExists } from '../lib/git.ts'
import { REPO_ROOT } from '../lib/layout.ts'
import { type Ledger, readLedger, recordedAt, recordedTags } from './ledger.ts'
import { isReleaseTag, releaseAssets, releaseTag } from './releases.ts'

/** A GitHub release, as much of it as the plan reads. */
export interface ListedRelease {
  readonly id: number
  readonly tag_name: string
  readonly draft: boolean
}

export interface PlannedRelease {
  readonly tag: string
  /** Null when the tag has no release at all, so a draft must be created. */
  readonly release_id: number | null
  /** The commit the tag names: the releases that share one are one set. */
  readonly set: string
  /** Every file it attaches, but for the SHA256SUMS that lists them. */
  readonly assets: readonly string[]
}

export interface PlanInput {
  readonly ledger: Ledger
  /** The commit a tag names, or null when there is no such tag. */
  readonly commitOf: (tag: string) => string | null
  readonly releases: readonly ListedRelease[]
  /** What release-please created in this run, which a listing may not show yet. */
  readonly cut?: readonly { readonly tag: string; readonly release_id: number }[]
  /** A tag to include whether or not it is published: a dispatch names one. */
  readonly named?: string
}

export function planReleases(input: PlanInput): PlannedRelease[] {
  const { ledger, commitOf, releases, cut = [], named } = input
  const listed = new Map<string, ListedRelease[]>()
  for (const release of releases)
    listed.set(release.tag_name, [...(listed.get(release.tag_name) ?? []), release])
  const created = new Map(cut.map((release) => [release.tag, release.release_id]))

  for (const tag of [...created.keys(), ...(named === undefined ? [] : [named])]) {
    if (!isReleaseTag(tag))
      throw new Error(
        `'${tag}' is not a release tag (<family>/v<MAJOR>.<MINOR>.<PATCH>, or a pack's ` +
          'v<MAJOR>.<MINOR>.<PATCH>)',
      )
    if (commitOf(tag) === null)
      throw new Error(`${tag} does not exist. This finishes a tagged release; it creates no tag.`)
    if (recordedAt(ledger, tag).length === 0) throw new Error(`${tag} is not in the ledger`)
  }

  const chosen = new Map<string, PlannedRelease>()
  for (const tag of recordedTags(ledger)) {
    const set = commitOf(tag)
    // Recorded and not tagged: its release pull request has just merged, and
    // release-please has still to tag it.
    if (set === null) continue
    const found = listed.get(tag) ?? []
    if (tag !== named && found.length === 1 && found[0]?.draft === false) continue
    if (found.length > 1)
      throw new Error(`${tag} has ${found.length} releases; resolve by hand before recovering`)
    const release_id = found[0]?.id ?? created.get(tag) ?? null
    chosen.set(tag, { tag, release_id, set, assets: releaseAssets(recordedAt(ledger, tag)) })
  }

  const ordered: PlannedRelease[] = []
  const placed = new Set<string>()
  const place = (release: PlannedRelease): void => {
    if (placed.has(release.tag)) return
    placed.add(release.tag)
    for (const [family, version] of Object.entries(ledger.releases[release.tag]?.requires ?? {})) {
      const required = chosen.get(releaseTag(family, version))
      if (required !== undefined) place(required)
    }
    ordered.push(release)
  }
  for (const release of [...chosen.values()].sort((a, b) => a.tag.localeCompare(b.tag)))
    place(release)
  return ordered
}

/** release-please's action reports an id as a string. */
function cutReleases(json: string): { tag: string; release_id: number }[] {
  const cut = JSON.parse(json) as { tag: string; release_id: string | number }[]
  return cut.map(({ tag, release_id }) => ({ tag, release_id: Number(release_id) }))
}

/** `release-plan.ts <releases.json> <plan.json>`, with `CUT` and `TAG` from the environment. */
function main(): void {
  const [file, output] = process.argv.slice(2)
  if (file === undefined || output === undefined) {
    console.error(
      'Usage: TAG=<tag> CUT=<json> bun src/publication/release-plan.ts <releases.json> <plan.json>',
    )
    process.exit(2)
  }
  try {
    const planned = planReleases({
      ledger: readLedger(REPO_ROOT),
      commitOf: (tag) => (tagExists(REPO_ROOT, tag) ? tagCommit(REPO_ROOT, tag) : null),
      releases: JSON.parse(readFileSync(file, 'utf8')) as ListedRelease[],
      cut: cutReleases(process.env.CUT || '[]'),
      ...(process.env.TAG ? { named: process.env.TAG } : {}),
    })
    // One line: release.yml makes it a step output.
    writeFileSync(output, `${JSON.stringify(planned)}\n`)
    console.log(planned.map(({ tag }) => tag).join('\n') || 'Every release is published.')
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}

if (import.meta.main) main()
