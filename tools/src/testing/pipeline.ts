/**
 * The release pipeline, run locally against a `FixtureRepo`.
 *
 * A pack goes through each step CI runs: sources committed, `record` on the
 * release branch, the ledger committed, a tag at that commit, `stageRelease` at
 * the tag, the staged files published as an immutable release, and
 * `fetchReleases` verifying them into the cache the site reads.
 *
 * A release of one family is history, which no tool here makes any more. What
 * those releases left, an entry, a tag and published assets, is written directly
 * (`releaseKind`, `releaseCore`), for the tools that read, serve and verify them.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseBindings } from '../lib/bindings.ts'
import { readTreeAtRef } from '../lib/git.ts'
import { CORE_FAMILY, type Json, LEDGER_FILE } from '../lib/layout.ts'
import { fetchReleases } from '../publication/fetch.ts'
import { type LedgerEntry, readLedger, serializeLedger } from '../publication/ledger.ts'
import { record } from '../publication/record.ts'
import {
  assetNames,
  compareVersions,
  discoverReleases,
  isCore,
  parseReleaseTag,
  pinnedUrl,
  type Release,
  sha256,
} from '../publication/releases.ts'
import { deterministicArchive, stageRelease } from '../publication/stage.ts'
import { buildBundle } from '../schema/bundle.ts'
import { gitReader } from '../schema/sources.ts'
import { FixtureRepo } from './fixture.ts'
import { FakeReleaseSource } from './release-source.ts'

function releaseOf(tag: string): Release {
  const release = parseReleaseTag(tag)
  if (release === null) throw new Error(`${tag} is not the tag of one family's release`)
  return release
}

/** The bundle a family's own release publishes, from what `ref` holds. */
export function releasedBundle(fx: FixtureRepo, tag: string, ref = 'HEAD'): string {
  const release = releaseOf(tag)
  const bundle = buildBundle(
    { name: release.family, major: release.major, repoRoot: fx.root },
    { reader: gitReader(fx.root, ref), id: pinnedUrl(release) },
  )
  if (bundle === null) throw new Error(`${tag}: no schema modules at ${ref}`)
  return bundle
}

/** A fixture repository's release pipeline: its fake GitHub and its asset cache. */
export class Pipeline {
  readonly source: FakeReleaseSource
  readonly cacheDir: string

  /**
   * A pipeline over `fx`, which gets the repository files every release reads.
   * With `template`, `fx` is already a copy of the template's repository, and
   * the pipeline takes a copy of the template's published releases instead.
   */
  constructor(
    readonly fx: FixtureRepo,
    template?: Pipeline,
  ) {
    this.cacheDir = join(fx.root, '.cache', 'releases')
    if (template !== undefined) {
      this.source = template.source.copy()
      return
    }
    this.source = new FakeReleaseSource()
    fx.writeRepositoryFiles()
    // What the pipeline and the site write must never ride into a fixture commit.
    fx.writeFile('.gitignore', '/.cache/\n/site*/\n')
  }

  /**
   * An independent copy of this pipeline: its repository, working tree and
   * asset cache included, and its published releases. Building a history once
   * and copying it per test runs no git process for the copy.
   */
  copy(): Pipeline {
    return new Pipeline(new FixtureRepo(this.fx), this)
  }

  /** Record the pack the manifest names, commit the ledger, and tag: its pull request and merge. */
  recordAndTag(tag: string): void {
    record(this.fx.root)
    this.fx.commit(`chore(release): release ${tag}`)
    this.fx.tag(tag)
  }

  /** Stage a tagged pack and publish the staged files as an immutable release. */
  publish(tag: string): string {
    const out = mkdtempSync(join(tmpdir(), 'musher-staged-'))
    try {
      stageRelease(this.fx.root, tag, out, { baseLedgerRef: 'main' })
      this.source.publishDir(tag, out)
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
    return tag
  }

  /**
   * Whether to tag each family's release as every one before docs/adr/0089 §2
   * was: with its family under `v<N>/`, and an entry that records it there.
   */
  nested = false

  /** Tag what is committed as one family's release, with its entry in the tagged commit. */
  tagFamily(tag: string): void {
    const { fx } = this
    if (this.nested) {
      fx.layOut('major')
      fx.commit(`refactor(repo): lay ${tag} out as its day did`)
    }
    const { family, major } = releaseOf(tag)
    const { dir, spec } = fx.paths(family, major)
    const entry: LedgerEntry = {
      path: dir,
      tree: fx.treeId('HEAD', dir),
      ...(isCore(family)
        ? { bundleSha256: null }
        : { bundleSha256: sha256(releasedBundle(fx, tag)), requires: this.requires(spec) }),
    }
    const ledger = readLedger(fx.root)
    const releases = { ...ledger.releases, [tag]: entry }
    fx.writeFile(LEDGER_FILE, serializeLedger({ ...ledger, releases }))
    fx.commit(`chore(release): release ${tag}`)
    fx.tag(tag)
    if (!this.nested) return
    fx.layOut('families')
    fx.commit('refactor(repo): move each family from under its major version')
  }

  /** The newest release of each specification that a `spec.md` applies, at the major it cites. */
  private requires(spec: string): NonNullable<LedgerEntry['requires']> {
    const applied = parseBindings(readFileSync(join(this.fx.root, spec), 'utf8'))?.dependencies
    const released = discoverReleases(this.fx.root)
    const versions = Object.fromEntries(
      (applied ?? []).map(({ family, line }) => {
        const [newest] = released
          .filter((release) => release.family === family && release.major === line)
          .map(({ version }) => version)
          .sort((a, b) => compareVersions(b, a))
        if (newest === undefined) throw new Error(`${spec} applies ${family} ${line}: no release`)
        return [family, newest]
      }),
    )
    const { core } = versions
    if (core === undefined) throw new Error(`${spec} applies no core`)
    return { ...versions, core }
  }

  /**
   * Publish a family's tagged release: its bundle, and an archive of its own
   * directory with each specification it requires in a directory beside it.
   */
  publishFamily(tag: string): string {
    const { releases } = readLedger(this.fx.root)
    const release = releaseOf(tag)
    const { bundle, archive } = assetNames(release)
    const root = `${release.family}-${release.major}`
    const staging = mkdtempSync(join(tmpdir(), 'musher-staged-'))
    const extract = (from: string, to: string) => {
      const path = releases[from]?.path ?? ''
      for (const [file, bytes] of readTreeAtRef(this.fx.root, from, path)) {
        const member = join(staging, to, file.slice(path.length + 1))
        mkdirSync(dirname(member), { recursive: true })
        writeFileSync(member, bytes)
      }
    }
    try {
      extract(tag, root)
      for (const [family, version] of Object.entries(releases[tag]?.requires ?? {}))
        extract(`${family}/v${version}`, join(root, family))
      this.source.publish(tag, {
        ...(isCore(release.family) ? {} : { [bundle]: releasedBundle(this.fx, tag, tag) }),
        [archive]: deterministicArchive(staging, root),
      })
    } finally {
      rmSync(staging, { recursive: true, force: true })
    }
    return tag
  }

  /** A release of core alone: prose and corpus, tagged and published. */
  releaseCore(version: string, prose?: string): string {
    const tag = `${CORE_FAMILY}/v${version}`
    if (prose !== undefined) this.fx.writeSpec(CORE_FAMILY, 'v1', prose)
    this.fx.writeCoreSkeleton('v1')
    this.fx.commit(`feat(core): core ${version}`)
    this.tagFamily(tag)
    return this.publishFamily(tag)
  }

  /** A release of one family. Core 1.0.0 is released first when no core has been. */
  releaseKind(
    family: string,
    major: string,
    version: string,
    doc: Json,
    options: {
      readonly prose?: string
      readonly skeleton?: boolean
      /** False to stop at the tag, before anything is published. */
      readonly publish?: boolean
    } = {},
  ): string {
    if (!this.fx.hasTag(`${CORE_FAMILY}/v*`)) this.releaseCore('1.0.0')
    const paths = this.fx.paths(family, major)
    if (options.skeleton !== false) this.fx.writeFamilySkeleton(family, major)
    if (options.prose !== undefined || !this.fx.hasBindings(paths.spec)) {
      // Keep prose a test already wrote; add the §2 that says what it applies.
      const absolute = join(this.fx.root, paths.spec)
      const existing = existsSync(absolute) ? readFileSync(absolute, 'utf8') : undefined
      this.fx.writeSpec(family, major, this.fx.kindSpec(family, options.prose ?? existing))
    }
    this.fx.writeSources(family, major, doc)
    this.fx.commit(`feat(${family}): ${family} ${version}`)
    const tag = `${family}/v${version}`
    this.tagFamily(tag)
    return options.publish === false ? tag : this.publishFamily(tag)
  }

  /** Verify every published release into the cache, failing the test on any refusal. */
  async fetch(): Promise<void> {
    const result = await fetchReleases(this.fx.root, this.source, this.cacheDir)
    if (result.failures.length > 0) throw new Error(result.failures.join('\n'))
  }
}
