/**
 * Settings in release-please's config that the release flow depends on, and
 * that nothing else would notice going missing until a release stalled.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  RELEASE_PLEASE_CONFIG_FILE,
  RELEASE_PLEASE_MANIFEST_FILE,
  REPO_ROOT,
  SPECIFICATIONS_ROOT,
} from '../lib/layout.ts'
import { readLedger } from './ledger.ts'
import { compareVersions, packManifestVersion, parseReleaseTag, readManifest } from './releases.ts'

const { packages, ...config } = JSON.parse(
  readFileSync(join(REPO_ROOT, RELEASE_PLEASE_CONFIG_FILE), 'utf8'),
) as Record<string, unknown> & { packages: Record<string, Record<string, unknown>> }
const pack = packages[SPECIFICATIONS_ROOT] ?? {}

describe(RELEASE_PLEASE_CONFIG_FILE, () => {
  test('releases what is under specifications/ as one package, and nothing else', () => {
    expect(Object.keys(packages)).toEqual([SPECIFICATIONS_ROOT])
    expect(Object.keys(readManifest(REPO_ROOT))).toEqual([SPECIFICATIONS_ROOT])
    expect(packManifestVersion(readManifest(REPO_ROOT)), RELEASE_PLEASE_MANIFEST_FILE).toMatch(
      /^\d+\.\d+\.\d+$/,
    )
  })

  // With either name, release-please puts it in the name of the branch, and then
  // finds no component of that name in the merged pull request and tags nothing.
  test('gives the package no name, so its tag is v<X.Y.Z> and it is tagged at all', () => {
    expect(config['include-component-in-tag']).toBe(false)
    for (const settings of [config, pack]) {
      expect(settings).not.toHaveProperty('component')
      expect(settings).not.toHaveProperty('package-name')
    }
  })

  // release-please reads the version back out of the merged title, and tags
  // nothing when it finds none. The grouped title has no version.
  test('titles the release pull request with the version', () => {
    expect(config['separate-pull-requests']).toBe(true)
    expect(config).not.toHaveProperty('group-pull-request-title-pattern')
    expect(config['pull-request-title-pattern']).toMatch(/^chore\(release\): .* \$\{version\}$/)
  })

  // Consumers compare release numbers, so the first pack is above every version a
  // family was released at (docs/adr/0091 §1).
  test('starts at the next minor version above every release of one family', () => {
    const newest = Object.keys(readLedger(REPO_ROOT).releases)
      .map((tag) => parseReleaseTag(tag)?.version ?? '')
      .reduce((a, b) => (compareVersions(a, b) > 0 ? a : b))
    const [major, minor] = newest.split('.').map(Number) as [number, number]
    expect(pack['initial-version']).toBe(`${major}.${minor + 1}.0`)
  })

  // Without it the first pack's notes would list every commit there has been.
  test('says where the notes of the first pack begin, by a full commit id', () => {
    expect(config['bootstrap-sha']).toMatch(/^[0-9a-f]{40}$/)
  })

  // Without it, release-please rebuilds an open release pull request only when
  // its body (the changelog) changes. A push to main that changes no
  // specification leaves it behind main, where it would merge with a ledger entry
  // for an older tree.
  // Only the release App may write that branch, so nobody else can refresh it
  // (docs/publication.md → From commit to release).
  test('rebuilds the open release pull request on main on each run', () => {
    expect(config['always-update']).toBe(true)
  })
})
