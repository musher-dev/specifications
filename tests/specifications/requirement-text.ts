/**
 * The text of a `spec.md`, read as its rules: the blocks it is written in, the
 * sentences that oblige, and the text each requirement ID stands for.
 *
 * `check:requirements` asks whether each obliging sentence has an ID, and
 * `check:requirements:text` whether the text under an ID is the text its cases
 * were last confirmed against. Both read the shape here, so a rule one of them
 * sees under an ID is a rule the other fingerprints.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { discoverFamilies, familyPaths, REPO_ROOT } from '../../tools/src/lib/layout.ts'
import { REQUIREMENT_ID, REQUIREMENT_ID_PATTERN } from '../../tools/src/lib/outline.ts'

type BlockKind = 'paragraph' | 'item' | 'row'

/** A paragraph, one list item or one table row. Headings and fenced code are none. */
interface Block {
  /** The 1-based line it starts on. */
  readonly line: number
  readonly kind: BlockKind
  readonly text: string
  /** The requirement IDs whose anchors sit in it. */
  readonly declares: readonly string[]
  /**
   * The ID whose text this block continues: a list or table that directly
   * follows the paragraph declaring the ID, which is where many rules put their
   * conditions. A later paragraph, a heading or a code block ends it.
   */
  readonly continues: string | null
}

/** A sentence stating an obligation, as `check:requirements` compares it. */
export interface Rule {
  readonly line: number
  readonly sentence: string
  /** The declared requirement IDs its block declares, continues or cites. */
  readonly ids: readonly string[]
  /** Whether those are only cited: the block is no part of any ID's own text. */
  readonly citedOnly: boolean
}

const FENCE = /^\s*(`{3,}|~{3,})/
const COMMENT = /^\s*<!--.*-->\s*$/
const DELIMITER_ROW = /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/
const ANCHOR = /<a id="([^"]+)"><\/a>/g
const CITED_ID = new RegExp(String.raw`\b${REQUIREMENT_ID_PATTERN}\b`, 'g')
/** The BCP 14 terms that oblige. SHOULD and MAY do not. */
const OBLIGES = /\b(?:MUST|SHALL|REQUIRED)\b/
/** The paragraph that defines the terms, which names them all and states no rule. */
const BCP_14 = /^The key words "MUST"/

/** Read a `spec.md`'s blocks, in document order. */
export function readBlocks(markdown: string): Block[] {
  const blocks: Block[] = []
  let open: { line: number; kind: BlockKind; lines: string[] } | null = null
  let fence: string | null = null
  // The ID a directly following list or table would continue.
  let declaring: string | null = null

  const close = (): void => {
    if (open === null) return
    const { line, kind } = open
    const text = open.lines.join('\n')
    open = null
    const declares = [...text.matchAll(ANCHOR)]
      .map((match) => match[1] as string)
      .filter((id) => REQUIREMENT_ID.test(id))
    if (kind === 'paragraph' || declares.length > 0) declaring = null
    blocks.push({ line, kind, text, declares, continues: declaring })
    if (kind === 'paragraph') declaring = declares.at(-1) ?? null
  }

  for (const [index, raw] of markdown.split('\n').entries()) {
    const marker = FENCE.exec(raw.replace(/^(?:\s*>)+\s?/, ''))?.[1]
    if (fence !== null) {
      if (marker?.startsWith(fence)) fence = null
      continue
    }
    if (marker !== undefined) {
      close()
      declaring = null
      fence = marker
      continue
    }
    const line = raw.replace(/^(?:\s*>)+\s?/, '')
    if (line.trim() === '') {
      close()
      continue
    }
    if (COMMENT.test(line) || DELIMITER_ROW.test(line)) continue
    if (/^#{1,6}\s/.test(line)) {
      close()
      declaring = null
      continue
    }
    const kind = kindOf(line, open, blocks.at(-1))
    if (open === null || kind !== null) {
      close()
      open = { line: index + 1, kind: kind ?? 'paragraph', lines: [line.trim()] }
    } else {
      ;(open as { lines: string[] }).lines.push(line.trim())
    }
  }
  close()
  return blocks
}

/** The kind of block a line begins, or null when it goes on with the open one. */
function kindOf(
  line: string,
  open: { readonly kind: BlockKind } | null,
  previous: Block | undefined,
): BlockKind | null {
  if (line.trimStart().startsWith('|')) return 'row'
  const marker = /^\s*(?:[-*+]|(\d+)[.)])\s/.exec(line)
  // As in CommonMark, only a list starting at 1 interrupts a paragraph, so a
  // wrapped line that begins with a number is still the paragraph's.
  if (
    marker !== null &&
    (marker[1] === undefined || marker[1] === '1' || open?.kind !== 'paragraph')
  )
    return 'item'
  if (open?.kind === 'row') return 'paragraph'
  if (open !== null) return null
  // A list item's second paragraph is indented under it.
  return /^\s{2,}/.test(line) && previous?.kind === 'item' ? 'item' : 'paragraph'
}

/** Stands for a code span while the prose around it is read: a private-use character. */
const MASK = '\uE000'

/**
 * Text without its code spans, and the way back. A pattern in a code span can
 * hold `](`, as `[a-z](?:-[a-z])*` does, and `sslMode` can be `REQUIRED`: both
 * are a rule's text, and neither is a link or an obligation.
 */
function maskCode(text: string): { masked: string; restore: (masked: string) => string } {
  const spans: string[] = []
  const masked = text.replace(/(?<!`)(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g, (span) => {
    spans.push(span)
    return `${MASK}${spans.length - 1}${MASK}`
  })
  const mask = new RegExp(`${MASK}(\\d+)${MASK}`, 'g')
  return {
    masked,
    restore: (part) => part.replace(mask, (_, index) => spans[Number(index)] as string),
  }
}

/** Masked text with no anchors, each link as its text alone, and even spacing. */
function plain(masked: string): string {
  return masked
    .replace(ANCHOR, '')
    .replace(/\[([^[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
    .replace(/\s*\|\s*/g, ' | ')
    .replace(/\s+/g, ' ')
    .trim()
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** Text as a fingerprint reads it: no anchors, no link targets, no line breaks. */
function normalize(text: string): string {
  const { masked, restore } = maskCode(text)
  return collapse(restore(plain(masked)))
}

/**
 * A sentence boundary: a full stop and any closing marks, then what can start a
 * sentence, a code span included.
 */
const BOUNDARY = new RegExp(`(?<=[.!?](?:\\*\\*|["')\\]])*) (?=(?:\\*\\*|["'([])*[A-Z${MASK}])`)

/** The sentences of one block that oblige, each without its links and line breaks. */
function obligations(block: Block): string[] {
  const { masked, restore } = maskCode(block.text)
  const text = plain(masked)
  if (BCP_14.test(text)) return []
  const sentences: string[] = []
  for (const part of text.split(BOUNDARY)) {
    // `REQUIRED.` or `REQUIRED: why` says nothing without the sentence before it.
    if (/^REQUIRED\b/.test(part) && sentences.length > 0)
      sentences.push(`${sentences.pop()} ${part}`)
    else sentences.push(part)
  }
  return sentences
    .filter((sentence) => OBLIGES.test(sentence))
    .map((sentence) => collapse(restore(sentence)).replace(/^\| | \|$/g, ''))
}

/** Every obliging sentence, with the IDs of `declared` its block is under. */
export function readRules(markdown: string, declared: ReadonlySet<string>): Rule[] {
  return readBlocks(markdown).flatMap((block) => {
    const own = [...block.declares, ...(block.continues === null ? [] : [block.continues])]
    const cited = [...block.text.matchAll(CITED_ID)]
      .map(([id]) => id)
      .filter((id) => declared.has(id))
    return obligations(block).map((sentence) => ({
      line: block.line,
      sentence,
      ids: [...new Set([...own, ...cited])],
      citedOnly: own.length === 0 && cited.length > 0,
    }))
  })
}

/** One requirement's declaration: where it is and a fingerprint of its text. */
export interface Declaration {
  readonly id: string
  /** The `spec.md` declaring it, repo-relative. */
  readonly spec: string
  readonly line: number
  readonly fingerprint: string
}

/** Every requirement one `spec.md` declares, with the text its lists and tables add. */
export function readDeclarations(markdown: string, spec: string): Declaration[] {
  const blocks = readBlocks(markdown)
  return blocks.flatMap((block) =>
    block.declares.map((id) => {
      const text = [block, ...blocks.filter((other) => other.continues === id)]
        .map((part) => normalize(part.text))
        .join('\n')
      const hash = createHash('sha256').update(text).digest('hex').slice(0, 16)
      return { id, spec, line: block.line, fingerprint: `sha256:${hash}` }
    }),
  )
}

/** Each family version's `spec.md`: its key (`core/v2`), its path and its text. */
export function readSpecs(
  repoRoot: string = REPO_ROOT,
): { key: string; path: string; markdown: string }[] {
  return discoverFamilies(repoRoot)
    .filter((family) => existsSync(family.specPath))
    .map((family) => ({
      key: `${family.name}/${family.major}`,
      path: familyPaths(family.name, family.major, repoRoot).spec,
      markdown: readFileSync(family.specPath, 'utf8'),
    }))
}
