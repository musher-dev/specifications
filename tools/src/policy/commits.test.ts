/**
 * `check:commits`: the copies of the commit vocabulary that cannot read
 * `.config/commits/committed.toml` are held to it, and nothing else is needed
 * beside them.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import {
  COMMIT_RULES_FILE,
  CONTRIBUTING_FILE,
  DEPENDABOT_FILE,
  Failures,
  REPO_ROOT,
} from '../lib/layout.ts'
import { FixtureRepo } from '../testing/fixture.ts'
import { checkCopies } from './commits.ts'

const RULES = [
  'style = "conventional"',
  'allowed_types = ["feat", "fix", "build", "ci"]',
  'allowed_scopes = [',
  '  "core", # a comment, as the real file carries',
  '  "repo",',
  '  "deps",',
  '  "deps-dev",',
  ']',
  '',
].join('\n')

const CONTRIBUTING = [
  '# Contributing',
  '',
  'Types: `feat`, `fix`, `build`,',
  '`ci`.',
  '',
  'Scopes: `core`, `repo`, `deps`, `deps-dev`.',
  '',
].join('\n')

const DEPENDABOT = [
  'version: 2',
  'updates:',
  "  - package-ecosystem: 'github-actions'",
  '    commit-message:',
  "      prefix: 'ci'",
  "      include: 'scope' # -> ci(deps): bump ...",
  "  - package-ecosystem: 'bun'",
  '    commit-message:',
  "      prefix: 'build'",
  "      prefix-development: 'build'",
  "      include: 'scope'",
  '',
].join('\n')

let repo: FixtureRepo | null = null

afterEach(() => {
  repo?.cleanup()
  repo = null
})

/** A repository holding the three files, each overridable. */
function fixture(files: { rules?: string; contributing?: string; dependabot?: string } = {}) {
  repo = new FixtureRepo()
  repo.writeFile(COMMIT_RULES_FILE, files.rules ?? RULES)
  repo.writeFile(CONTRIBUTING_FILE, files.contributing ?? CONTRIBUTING)
  repo.writeFile(DEPENDABOT_FILE, files.dependabot ?? DEPENDABOT)
  return repo
}

function check(root: string): { messages: readonly string[]; summary: string } {
  const failures = new Failures()
  const summary = checkCopies(root, failures)
  return { messages: failures.messages, summary }
}

describe('checkCopies', () => {
  test('passes copies that agree, with no workflow copy to compare', () => {
    // No .github/workflows/ at all: the title action reads committed.toml when
    // it runs (docs/adr/0069), so a missing inline list is not a failure.
    const { messages, summary } = check(fixture().root)
    expect(messages).toEqual([])
    expect(summary).toBe(
      'Conventional Commits vocabulary agrees across 3 file(s): 4 type(s), 4 scope(s), ' +
        '3 Dependabot prefix(es).',
    )
  })

  test('fails CONTRIBUTING.md when it drops a scope or adds a type', () => {
    const contributing = CONTRIBUTING.replace(', `deps-dev`', '').replace('`ci`.', '`ci`, `wip`.')
    const { messages } = check(fixture({ contributing }).root)
    expect(messages).toEqual([
      `${CONTRIBUTING_FILE} types: has wip, which ${COMMIT_RULES_FILE} does not list`,
      `${CONTRIBUTING_FILE} scopes: missing deps-dev, present in ${COMMIT_RULES_FILE}`,
    ])
  })

  test('fails a Dependabot prefix that is a scope, and says so', () => {
    const dependabot = DEPENDABOT.replace("prefix: 'ci'", "prefix: 'repo'")
    const { messages } = check(fixture({ dependabot }).root)
    expect(messages).toEqual([
      `${DEPENDABOT_FILE}: prefix 'repo' has type 'repo', which ${COMMIT_RULES_FILE} ` +
        'does not list; it is a scope, not a type',
    ])
  })

  test("fails include: 'scope' when deps-dev is not a listed scope", () => {
    const rules = RULES.replace('  "deps-dev",\n', '')
    const contributing = CONTRIBUTING.replace(', `deps-dev`', '')
    const { messages } = check(fixture({ rules, contributing }).root)
    expect(messages).toEqual([
      `${DEPENDABOT_FILE} asks for include: 'scope', which writes deps and deps-dev, ` +
        `which ${COMMIT_RULES_FILE} does not list deps-dev`,
    ])
  })

  test('fails, rather than passing everything, when committed.toml lists nothing', () => {
    const rules = RULES.replace(
      'allowed_types = ["feat", "fix", "build", "ci"]',
      'allowed_types = []',
    )
    const { messages, summary } = check(fixture({ rules }).root)
    expect(messages).toEqual([
      `${COMMIT_RULES_FILE} sets no allowed_types, or not a list of strings`,
    ])
    expect(summary).toBe('')
  })

  test('passes this repository’s own copies', () => {
    expect(check(REPO_ROOT).messages).toEqual([])
  })
})
