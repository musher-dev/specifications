/**
 * Settings in release-please's config that the release flow depends on, and
 * that nothing else would notice going missing until a release stalled.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RELEASE_PLEASE_CONFIG_FILE, REPO_ROOT } from '../lib/layout.ts'

const config = JSON.parse(
  readFileSync(join(REPO_ROOT, RELEASE_PLEASE_CONFIG_FILE), 'utf8'),
) as Record<string, unknown>

describe(RELEASE_PLEASE_CONFIG_FILE, () => {
  // The families pin each other's exact versions, so those that changed release
  // from one pull request (docs/adr/0082).
  test('releases every family that changed in one pull request', () => {
    expect(config['separate-pull-requests']).toBe(false)
  })

  // release-please reads a merged title back with this pattern. One with no
  // placeholder never matches, and then it tags nothing.
  test('titles that pull request so release-please can read it back', () => {
    expect(config['group-pull-request-title-pattern']).toMatch(/^chore\(release\): .*\$\{branch\}$/)
  })

  // Without it, release-please rebuilds an open release pull request only when
  // its body (the changelog) changes. A push to main that changes no family
  // leaves it behind main, where it would merge with a ledger entry for an older
  // tree.
  // Only the release App may write that branch, so nobody else can refresh it
  // (docs/publication.md → From commit to release).
  test('rebuilds the open release pull request on main on each run', () => {
    expect(config['always-update']).toBe(true)
  })
})
