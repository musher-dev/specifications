/**
 * Where a relative link in released prose leads once the prose has left this
 * repository (docs/adr/0089 §1).
 *
 * Prose is written for the source tree: `../../core/v2/spec.md#envelope`. The
 * site renders it on a page and a release archive carries it as a file, and in
 * neither is that path anything. Both ask this module what a link points at and
 * then say where that is: the site from the pages it renders, an archive from
 * the versions its release was built against.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { parseSpecPath, REPO_URL } from '../lib/layout.ts'
import { siteUrl } from '../render/html.ts'

/**
 * The site's top-level path for the rendered specifications and references, and
 * so the one a family may not be named after.
 */
export const RESERVED_PATH = 'reference'

/** What a link into this repository points at. */
export interface RepoTarget {
  /** Repo-relative path of the file or directory. */
  readonly path: string
  /** `#anchor`, or nothing. */
  readonly suffix: string
  /** The specification, where the path is one's `spec.md`. */
  readonly spec: { readonly name: string; readonly major: string } | null
}

/** Whether a link stays as written: a fragment of its own page, or a full URL. */
export function staysAsWritten(href: string): boolean {
  return href.startsWith('#') || href.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(href)
}

/**
 * Resolve a relative link written in `file`, a repo-relative path.
 *
 * Throws where it leaves the repository: a citation that still looks like a link
 * and goes nowhere is worse than none.
 */
export function repoTarget(file: string, href: string): RepoTarget {
  const [rawPath = '', fragment] = href.split('#')
  const parts = file.split('/').slice(0, -1)
  for (const segment of rawPath.split('/')) {
    if (segment === '.' || segment === '') continue
    if (segment !== '..') parts.push(segment)
    else if (parts.pop() === undefined)
      throw new Error(`${file}: link target ${href} escapes the repository`)
  }
  if (parts.length === 0) throw new Error(`${file}: link target ${href} names no file`)
  const path = parts.join('/')
  return {
    path,
    suffix: fragment === undefined ? '' : `#${fragment}`,
    spec: parseSpecPath(path),
  }
}

/** The site's path for one rendered specification. `version` is `v2` or `v2.1.0`. */
export function specPagePath(family: string, version: string): string {
  return `/${RESERVED_PATH}/${family}/${version}/spec/`
}

/** A file or directory of this repository on GitHub, at one ref. */
export function blobUrl(ref: string, target: RepoTarget): string {
  return `${REPO_URL}/blob/${ref}/${target.path}${target.suffix}`
}

/** The release a file is staged from, as far as its links need it. */
export interface LinkSource {
  /** Repo-relative path of the file the text was read from. */
  readonly file: string
  readonly tag: string
  /** Exact versions by family: the release's own, and each one it requires. */
  readonly versions: Readonly<Record<string, string>>
}

/**
 * Code, which is left alone, or the start of a link's target. Code comes first,
 * so a link quoted in a code block or a code span is not rewritten.
 */
const CODE_OR_TARGET =
  /^( {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\2[^\n]*$|(`+)(?!`)[\s\S]*?[^`]\3(?!`)|\]\(([^)\s]+)/gm

/** Every link target of a Markdown text that is not in code. */
export function linkTargets(text: string): string[] {
  return Array.from(text.matchAll(CODE_OR_TARGET), (match) => match[4]).filter(
    (target) => target !== undefined,
  )
}

/**
 * The text as an archive carries it: every relative link a full URL.
 *
 * A specification the release was built against becomes the site's page for that
 * version. Any other file is on GitHub, at the release's tag.
 */
export function releasedText(text: string, source: LinkSource): string {
  return text.replace(CODE_OR_TARGET, (whole, _indent, _fence, _ticks, href?: string) => {
    if (href === undefined || staysAsWritten(href)) return whole
    const target = repoTarget(source.file, href)
    const version = target.spec === null ? undefined : source.versions[target.spec.name]
    const url =
      target.spec !== null && version !== undefined
        ? `${siteUrl(specPagePath(target.spec.name, `v${version}`))}${target.suffix}`
        : blobUrl(source.tag, target)
    return `](${url}`
  })
}

/**
 * A path in this repository's source tree, outside a full URL. `text` is a file
 * a release carries. Returns each distinct one.
 */
export function sourcePaths(text: string): string[] {
  const found = text.matchAll(
    /(?<![A-Za-z0-9._/-])(?:\.\.?\/)*specifications\/[a-z][a-z0-9-]*\/[^\s"'`)\],]*/g,
  )
  return [...new Set(Array.from(found, (match) => match[0]))]
}
