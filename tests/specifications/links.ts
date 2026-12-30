/**
 * Every relative link and anchor in the repository's Markdown must resolve.
 *
 * The specifications are held together by cross-references: a family cites
 * another family's clause, a conformance case cites the prose it pins down, an
 * ADR cites the section it refines. `check:conformance` already verifies that a
 * fixture's `clause` resolves, and that check exists because the citation is
 * load-bearing. Every other citation is load-bearing for the same reason and
 * had nothing checking it.
 *
 * The failure this catches is quiet. Renaming a heading or renumbering a
 * section leaves a link that still renders as a link and still looks right in a
 * diff; it just goes nowhere. In a document whose whole job is to be precise
 * about where a rule lives, a citation to a section that no longer exists is
 * worse than no citation.
 *
 * External links are deliberately out of scope. They fail for reasons that have
 * nothing to do with this repository, and a check that goes red because someone
 * else's site is down teaches people to ignore it.
 *
 * It also reads what a release will carry (docs/adr/0089 §1). A path under
 * `specifications/` means nothing in an archive, so none may be named there
 * outside a full URL.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import {
  CLAUDE_WORKTREES_DIR,
  conformanceFormatFile,
  discoverFamilies,
  Failures,
  familyPaths,
  REPO_ROOT,
  relativeToRepo,
  VALE_STYLES_ROOT,
} from '../../tools/src/lib/layout.ts'
import {
  linkTargets,
  releasedText,
  sourcePaths,
  staysAsWritten,
} from '../../tools/src/publication/prose-links.ts'

/** `[text](target)`, skipping image embeds and reference definitions. */
const MARKDOWN_LINK = /\[(?:[^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
/** An explicit anchor: `<a id="envelope"></a>`. */
const EXPLICIT_ANCHOR = /<a id="([^"]+)"><\/a>/g
/** An ATX heading, for GitHub's generated slugs. */
const HEADING = /^#{1,6}\s+(.+?)\s*$/gm

const SKIP_DIRS = new Set(['node_modules', '.git', 'site', '.task'])

function markdownFiles(root: string): string[] {
  const found: string[] = []
  // A worktree is a nested checkout, and the Vale packages `vale sync`
  // downloads are someone else's Markdown; neither is this repository's prose.
  const skipped = new Set([join(root, CLAUDE_WORKTREES_DIR), join(root, VALE_STYLES_ROOT)])
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir).sort()) {
      if (SKIP_DIRS.has(entry)) continue
      const path = join(dir, entry)
      if (skipped.has(path)) continue
      if (statSync(path).isDirectory()) walk(path)
      else if (entry.endsWith('.md')) found.push(path)
    }
  }
  walk(root)
  return found
}

/**
 * GitHub's heading slug: lowercase, punctuation dropped, spaces to hyphens.
 *
 * Approximate by design: it exists so that a link to a heading that carries no
 * explicit anchor still resolves. Every anchor a conformance fixture depends on
 * is explicit, and those are matched exactly.
 */
function headingSlug(text: string): string {
  return text
    .replace(/<a id="[^"]+"><\/a>/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim()
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
}

function anchorsIn(source: string): Set<string> {
  const anchors = new Set<string>()
  for (const match of source.matchAll(EXPLICIT_ANCHOR)) {
    if (match[1] !== undefined) anchors.add(match[1])
  }
  for (const match of source.matchAll(HEADING)) {
    if (match[1] !== undefined) anchors.add(headingSlug(match[1]))
  }
  return anchors
}

const anchorCache = new Map<string, Set<string>>()

function anchorsOf(path: string): Set<string> {
  const cached = anchorCache.get(path)
  if (cached !== undefined) return cached
  const anchors = anchorsIn(readFileSync(path, 'utf8'))
  anchorCache.set(path, anchors)
  return anchors
}

/** Every file under a directory, or none where there is no directory. */
function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .sort()
    .map((entry) => join(dir, entry))
    .filter((path) => statSync(path).isFile())
}

/**
 * Report every path under `specifications/` that a release cut from this tree
 * would carry, and every relative link staging would leave. Returns how many
 * files it read.
 */
export function checkReleasedFiles(repoRoot: string, failures: Failures): number {
  let read = 0
  const report = (file: string, text: string): void => {
    read += 1
    for (const path of sourcePaths(text))
      failures.add(`${file}: a release carries this file, and it names ${path} (ADR 0089 §1)`)
  }
  const reportProse = (file: string, tag: string): void => {
    const text = readFileSync(join(repoRoot, file), 'utf8')
    const staged = releasedText(text, { file, tag, versions: {} })
    for (const target of linkTargets(staged).filter((t) => !staysAsWritten(t)))
      failures.add(`${file}: a release would carry the relative link ${target}`)
    report(file, staged)
  }

  reportProse(conformanceFormatFile(repoRoot), 'HEAD')
  for (const { name, major } of discoverFamilies(repoRoot)) {
    const paths = familyPaths(name, major, repoRoot)
    reportProse(paths.spec, 'HEAD')
    const data = [
      paths.schemas,
      paths.examples,
      paths.conformance,
      paths.registry,
      paths.interfaces,
      paths.protocols,
    ]
    for (const path of data.flatMap((dir) => filesUnder(join(repoRoot, dir))))
      report(relative(repoRoot, path), readFileSync(path, 'utf8'))
  }
  return read
}

function main(): void {
  const failures = new Failures()
  const files = markdownFiles(REPO_ROOT)
  let checked = 0

  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    const rel = relativeToRepo(file)

    for (const match of source.matchAll(MARKDOWN_LINK)) {
      const target = match[1]
      if (target === undefined) continue

      // Absolute URLs, protocol-relative, and mail links are somebody else's
      // uptime. Bare fragments and repo-relative paths are ours.
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) continue

      checked += 1
      const [pathPart = '', fragment] = target.split('#') as [string, string?]

      const targetPath = pathPart === '' ? file : resolve(dirname(file), pathPart)
      if (!existsSync(targetPath)) {
        failures.add(`${rel}: link to ${target}: no such file`)
        continue
      }

      if (fragment === undefined || fragment === '') continue
      if (statSync(targetPath).isDirectory()) {
        failures.add(`${rel}: link to ${target}: a directory has no anchors`)
        continue
      }
      if (!targetPath.endsWith('.md')) continue

      if (!anchorsOf(targetPath).has(decodeURIComponent(fragment))) {
        const where = pathPart === '' ? 'this document' : relative(REPO_ROOT, targetPath)
        failures.add(`${rel}: link to ${target}: ${where} has no anchor "${fragment}"`)
      }
    }
  }

  const released = checkReleasedFiles(REPO_ROOT, failures)

  failures.report(
    `Resolved ${checked} internal link(s) across ${files.length} Markdown file(s), and read ` +
      `${released} file(s) a release carries.`,
  )
}

if (import.meta.main) main()
