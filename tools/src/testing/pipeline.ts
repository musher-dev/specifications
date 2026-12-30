/**
 * The release pipeline, run locally against a `FixtureRepo`.
 *
 * Each step is the one CI runs: sources committed, `record` on the release
 * branch, the ledger committed, a tag at that commit, `stageRelease` at the
 * tag, the staged files published as an immutable release, and `fetchReleases`
 * verifying them into the cache the site reads. A test that needs a released
 * version goes through all of it, so no test can pass against a shortcut the
 * pipeline does not take.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CORE_FAMILY, familyPaths, type Json, LEDGER_FILE } from '../lib/layout.ts'
import { fetchReleases } from '../publication/fetch.ts'
import { readLedger, serializeLedger } from '../publication/ledger.ts'
import { record } from '../publication/record.ts'
import { parseReleaseTag } from '../publication/releases.ts'
import { stageRelease } from '../publication/stage.ts'
import { FixtureRepo, PRESENT_LAYOUT } from './fixture.ts'
import { FakeReleaseSource } from './release-source.ts'

const CORE = familyPaths(CORE_FAMILY, 'v1')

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

  /** Record, commit the ledger, and tag: the release pull request and its merge. */
  recordAndTag(tag: string): void {
    record(this.fx.root)
    if (this.nested) this.nestRecorded(tag)
    this.fx.commit(`chore(release): release ${tag}`)
    this.fx.tag(tag)
    if (!this.nested) return
    this.fx.layOut(PRESENT_LAYOUT)
    this.fx.commit('refactor(repo): move each family from under its major version')
  }

  /**
   * Whether to tag each release as every one before docs/adr/0089 §2 was: with its
   * family under `v<N>/`, and an entry that records it there.
   */
  nested = false

  private nestRecorded(tag: string): void {
    this.fx.layOut('major')
    this.fx.commit(`refactor(repo): lay ${tag} out as its day did`)
    const ledger = readLedger(this.fx.root)
    const entry = ledger.releases[tag]
    const { family, major } = parseReleaseTag(tag) ?? {}
    if (entry === undefined || family === undefined || major === undefined)
      throw new Error(`${tag} was not recorded`)
    const path = this.fx.paths(family, major).dir
    this.fx.writeFile(
      LEDGER_FILE,
      serializeLedger({
        ...ledger,
        releases: {
          ...ledger.releases,
          [tag]: { ...entry, path, tree: this.fx.treeId('HEAD', path) },
        },
      }),
    )
  }

  /** Stage a tagged release and publish the staged files as an immutable release. */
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

  /** Release core: prose and corpus, recorded, tagged, published. */
  releaseCore(version: string, prose?: string): string {
    const tag = `${CORE_FAMILY}/v${version}`
    if (prose !== undefined) this.fx.writeSpec(CORE_FAMILY, 'v1', prose)
    this.fx.writeCoreSkeleton('v1')
    this.fx.setManifestVersion(CORE.manifestKey, version)
    this.fx.commit(`feat(core): core ${version}`)
    this.recordAndTag(tag)
    return this.publish(tag)
  }

  /**
   * Release a kind family version. Releases core 1.0.0 first when no core has
   * been released, because the core gate requires it.
   */
  releaseKind(
    family: string,
    major: string,
    version: string,
    doc: Json,
    options: {
      readonly prose?: string
      readonly skeleton?: boolean
      /** False to stop at the tag, before anything is staged or published. */
      readonly publish?: boolean
    } = {},
  ): string {
    if (!this.fx.hasTag(`${CORE_FAMILY}/v*`)) this.releaseCore('1.0.0')
    const paths = this.fx.paths(family, major)
    if (options.skeleton !== false) this.fx.writeFamilySkeleton(family, major)
    if (options.prose !== undefined || !this.fx.hasBindings(paths.spec)) {
      // Keep prose a test already wrote; add the §2 the core gate reads.
      const absolute = join(this.fx.root, paths.spec)
      const existing = existsSync(absolute) ? readFileSync(absolute, 'utf8') : undefined
      this.fx.writeSpec(family, major, this.fx.kindSpec(family, options.prose ?? existing))
    }
    this.fx.writeSources(family, major, doc)
    this.fx.setManifestVersion(paths.dir, version)
    this.fx.commit(`feat(${family}): ${family} ${version}`)
    const tag = `${family}/v${version}`
    this.recordAndTag(tag)
    return options.publish === false ? tag : this.publish(tag)
  }

  /** Verify every published release into the cache, failing the test on any refusal. */
  async fetch(): Promise<void> {
    const result = await fetchReleases(this.fx.root, this.source, this.cacheDir)
    if (result.failures.length > 0) throw new Error(result.failures.join('\n'))
  }
}
