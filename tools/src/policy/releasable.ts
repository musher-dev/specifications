/**
 * Whether a commit would make release-please open a release, as `check:title`
 * asks of a pull request's title (docs/adr/0091 §3).
 *
 * A commit is releasable when its type is one release-please's changelog shows,
 * read from the same configuration release-please reads, when it is breaking,
 * or when its trailer block carries `Release-As:`.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { existsSync, readFileSync } from 'node:fs'
import {
  inRepo,
  isObject,
  type Json,
  RELEASE_PLEASE_CONFIG_FILE,
  REPO_ROOT,
} from '../lib/layout.ts'

export type CommitClass = 'releasable' | 'non-releasable'

/** release-please's own visible sections, when a config names none. */
const DEFAULT_VISIBLE_TYPES = ['feat', 'fix', 'perf', 'revert']

/**
 * The commit types whose changelog section is visible: the types that make
 * release-please open a release.
 */
export function releasableTypes(repoRoot: string): ReadonlySet<string> {
  const path = inRepo(repoRoot, RELEASE_PLEASE_CONFIG_FILE)
  if (!existsSync(path)) {
    throw new Error(
      `${RELEASE_PLEASE_CONFIG_FILE} is missing. A commit is classified by the changelog ` +
        'sections release-please reads there.',
    )
  }
  const doc = JSON.parse(readFileSync(path, 'utf8')) as Json
  if (!isObject(doc)) throw new Error(`${RELEASE_PLEASE_CONFIG_FILE}: expected an object`)
  const sections = doc['changelog-sections']
  if (sections === undefined) return new Set(DEFAULT_VISIBLE_TYPES)
  if (!Array.isArray(sections)) {
    throw new Error(`${RELEASE_PLEASE_CONFIG_FILE}: "changelog-sections" must be an array`)
  }
  const types = new Set<string>()
  for (const section of sections) {
    if (!isObject(section) || typeof section.type !== 'string') {
      throw new Error(`${RELEASE_PLEASE_CONFIG_FILE}: every changelog section needs a "type"`)
    }
    if (section.hidden !== true) types.add(section.type)
  }
  return types
}

const HEADER = /^(?<type>[A-Za-z]+)(?:\([^()\r\n]*\))?(?<bang>!)?: \S/

/**
 * A trailer line, as git reads one: a token of letters, digits and hyphens,
 * then `: ` or ` #`. `BREAKING CHANGE` is the one token with a space, which
 * Conventional Commits adds to git's grammar.
 */
const TRAILER = /^(?<token>BREAKING CHANGE|[A-Za-z0-9-]+)(?::\s|\s#)/
/** Trailers git itself writes, which let a block that also holds prose count. */
const GIT_GENERATED = /^(?:Signed-off-by: |\(cherry picked from commit )/

/**
 * The tokens of a body's trailer block, by git's rules: the last paragraph, in
 * which every line is a trailer or an indented continuation of one, or, when
 * it carries a trailer git generates, at least a quarter of its lines are
 * trailers. A token mentioned anywhere else is prose.
 */
export function trailerTokens(body: string): string[] {
  const paragraphs = body
    .replace(/\r\n/g, '\n')
    .split(/\n[ \t]*\n/)
    .map((paragraph) => paragraph.replace(/^\n+|\s+$/g, ''))
    .filter((paragraph) => paragraph !== '')
  const last = paragraphs[paragraphs.length - 1]
  if (last === undefined) return []
  const tokens: string[] = []
  let trailers = 0
  let prose = 0
  let generated = false
  let previousWasTrailer = false
  for (const line of last.split('\n')) {
    if (/^\s/.test(line) && previousWasTrailer) continue
    const match = TRAILER.exec(line)
    if (match?.groups?.token !== undefined) {
      tokens.push(match.groups.token)
      trailers += 1
      previousWasTrailer = true
      if (GIT_GENERATED.test(line)) generated = true
    } else {
      prose += 1
      previousWasTrailer = false
    }
  }
  if (trailers === 0) return []
  if (prose === 0 || (generated && trailers * 3 >= prose)) return tokens
  return []
}

/**
 * Whether a commit would make release-please release.
 *
 * Breaking is `!` after the type or scope, or a `BREAKING CHANGE:` or
 * `BREAKING-CHANGE:` footer in the trailer block. A `Release-As:` footer forces
 * a release whatever the type. A subject that is not a conventional header is
 * never releasable: release-please cannot parse it, so it releases nothing.
 */
export function classifyCommit(
  subject: string,
  body: string,
  types: ReadonlySet<string> = releasableTypes(REPO_ROOT),
): CommitClass {
  const header = HEADER.exec(subject)
  const type = header?.groups?.type
  if (type === undefined) return 'non-releasable'
  if (header?.groups?.bang === '!') return 'releasable'
  for (const token of trailerTokens(body)) {
    if (token === 'BREAKING CHANGE' || token === 'BREAKING-CHANGE') return 'releasable'
    if (token.toLowerCase() === 'release-as') return 'releasable'
  }
  return types.has(type) ? 'releasable' : 'non-releasable'
}
