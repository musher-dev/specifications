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
  // Without it, release-please rebuilds an open release pull request only when
  // its body (the changelog) changes. Every push to main leaves the others
  // behind main, where they would merge with a ledger entry for an older tree,
  // and a dependent release's entry is never re-recorded once its dependency is
  // tagged.
  // Only the release App may write those branches, so nobody else can refresh
  // them (docs/publication.md → From commit to release).
  test('rebuilds every open release pull request on main on each run', () => {
    expect(config['always-update']).toBe(true)
  })
})
