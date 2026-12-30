/**
 * Hold a pull request title to the Conventional Commits vocabulary:
 * `task check:title`, run by the `Title / Conventional Commit` steps of
 * validate-pull-request.yml, on pull requests only.
 *
 * The squash merge lands the title as the commit subject, and release-please
 * reads that subject. committed checks the title first, in the same job, but
 * it cannot require a scope or a lowercase subject (COMMIT-04 in
 * musher-dev/engineering-conventions). So the title is also checked here
 * against `.config/commits/committed.toml`, the file `check:commits` holds
 * every other copy to: `<type>(<scope>)!: <subject>`, a listed type, a listed
 * scope, which is required, and a subject that starts lowercase and does not
 * end with a period, as the same job's action-semantic-pull-request step
 * words it.
 *
 * release-please titles its own pull requests from
 * `.github/release-please/config.json`'s `chore(release): release${component}
 * ${version}`. That title is accepted explicitly, prerelease versions included,
 * so the release pull request cannot fail on a rule tightened for people.
 *
 * One rule reads the files changed too. A family's `README.md` is in its
 * release-please package and in no release, so a pull request that changes
 * nothing else there must not have a type that releases it (docs/adr/0089 §2).
 *
 * The title is read from `PR_TITLE`, which the job fills with the title it
 * reads from the API rather than the event payload, so a title Dependabot's
 * retitle corrected is the one judged. Unset is a failure, never a pass: the
 * check is only run where a title exists.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { git } from '../../tools/src/lib/git.ts'
import { COMMIT_RULES_FILE, manifestFamily, REPO_ROOT } from '../../tools/src/lib/layout.ts'
import { readCommitRules } from '../../tools/src/policy/commits.ts'
import { classifyCommit } from '../../tools/src/publication/core-gate.ts'
import { readManifest } from '../../tools/src/publication/releases.ts'

export interface Vocabulary {
  readonly types: readonly string[]
  readonly scopes: readonly string[]
  readonly requireScope: boolean
}

const HEADER = /^(?<type>[a-z]+)(?:\((?<scope>[^()]*)\))?(?<bang>!)?: (?<subject>.+)$/
const SUBJECT = /^(?![A-Z])(?!.*\.$).+$/
/** `chore(release): release${component} ${version}`, as release-please renders it (REL-06). */
const RELEASE_TITLE =
  /^chore\(release\): release(?: [a-z][a-z0-9-]*)? (?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/

/**
 * The vocabulary in `.config/commits/committed.toml`. A title always needs a
 * scope (COMMIT-04): committed has no setting for that, so it is not read from
 * the file.
 */
export function readVocabulary(repoRoot: string = REPO_ROOT): Vocabulary {
  const { types, scopes } = readCommitRules(repoRoot)
  return { types, scopes, requireScope: true }
}

/** Every problem with a title, empty when it passes. */
export function titleProblems(title: string, vocabulary: Vocabulary): string[] {
  if (RELEASE_TITLE.test(title)) return []
  const header = HEADER.exec(title)
  if (header?.groups === undefined) {
    return [`"${title}" is not a Conventional Commits title: expected <type>(<scope>): <subject>`]
  }
  const { type, scope, subject } = header.groups as {
    type: string
    scope?: string
    subject: string
  }
  const problems: string[] = []
  if (!vocabulary.types.includes(type)) {
    problems.push(`type "${type}" is not one of ${vocabulary.types.join(', ')}`)
  }
  if (scope === undefined) {
    if (vocabulary.requireScope) problems.push('a scope is required')
  } else if (!vocabulary.scopes.includes(scope)) {
    problems.push(`scope "${scope}" is not one of ${vocabulary.scopes.join(', ')}`)
  }
  if (!SUBJECT.test(subject)) {
    problems.push(
      `subject "${subject}" must start with a lowercase letter and must not end with a period`,
    )
  }
  return problems
}

/**
 * The families a pull request would release for a change to their README and
 * nothing else. `packages` are release-please's package directories.
 */
export function readmeOnlyReleases(
  title: string,
  changed: readonly string[],
  packages: readonly string[],
  types?: ReadonlySet<string>,
): string[] {
  if (classifyCommit(title, '', types) === 'non-releasable') return []
  return packages.flatMap((dir) => {
    const files = changed.filter((file) => file.startsWith(`${dir}/`))
    const family = manifestFamily(dir)
    if (family === null || files.length === 0) return []
    return files.every((file) => file === `${dir}/README.md`) ? [family] : []
  })
}

/** The files the pull request from `BASE_SHA` to `HEAD_SHA` changes; null where neither is given. */
function changedFiles(): string[] | null {
  const { BASE_SHA: base, HEAD_SHA: head = 'HEAD' } = process.env
  if (base === undefined) return null
  return git(REPO_ROOT, ['diff', '--name-only', '-z', `${base}...${head}`])
    .split('\0')
    .filter((file) => file !== '')
}

function main(): void {
  const title = process.env.PR_TITLE
  if (title === undefined || title === '') {
    console.error(
      '  ✗ PR_TITLE is not set. check:title validates a pull request title passed in it.',
    )
    process.exit(1)
  }
  const problems = titleProblems(title, readVocabulary())
  const packages = Object.keys(readManifest(REPO_ROOT))
  const changed = changedFiles()
  if (changed === null) console.log('BASE_SHA is not set, so the files changed are not checked.')
  for (const family of readmeOnlyReleases(title, changed ?? [], packages)) {
    problems.push(
      `this type releases ${family}, whose only change is its README.md, which no release ` +
        'carries. Use a type that releases nothing, such as chore, or move the README to a ' +
        'pull request of its own',
    )
  }
  if (problems.length === 0) {
    console.log(`Pull request title follows Conventional Commits: ${title}`)
    return
  }
  for (const problem of problems) console.error(`  ✗ ${problem}`)
  console.error(`\nThe title becomes the squash commit subject; see ${COMMIT_RULES_FILE}.`)
  process.exit(1)
}

if (import.meta.main) main()
