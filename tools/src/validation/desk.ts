/**
 * Desk v2 rules that read more than one field at once: the charter written
 * out against the agent charter's bound, and the access requirements against
 * one another and against themselves (desk §5.1 and §7). NON-NORMATIVE.
 *
 * The listing rules the family applies to each charter part, its Markdown and
 * the media on disk, run through the listing helpers in semantic.ts.
 */
import { isObject, type Json } from '../lib/layout.ts'
import type { Diagnostic } from './document.ts'

/** Desk §5: the charter's parts in the order they are written out, with their headings. */
export const CHARTER_PARTS: readonly (readonly [part: string, heading: string])[] = [
  ['mission', 'Mission'],
  ['successCriteria', 'Success criteria'],
  ['owns', 'Owns'],
  ['doesNotOwn', 'Does not own'],
  ['priorities', 'Priorities'],
  ['never', 'Never'],
  ['stopsAndAsks', 'Stops and asks'],
]

/** Desk §5.1: the agent charter's bound (agent §4.1), in Unicode code points. */
export const CHARTER_BOUND = 20000

const members = (value: Json | undefined): Record<string, Json> => (isObject(value) ? value : {})
const strings = (value: Json | undefined): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []

/**
 * A charter part's texts, each with its pointer below the part: one for a text
 * part, one per criterion for `successCriteria`, the one part that is a list.
 */
export function charterPartTexts(part: Json | undefined): { below: string; text: string }[] {
  if (typeof part === 'string') return [{ below: '', text: part }]
  if (!Array.isArray(part)) return []
  return part.flatMap((entry, position) =>
    typeof entry === 'string' ? [{ below: `/${position}`, text: entry }] : [],
  )
}

/**
 * Desk §5.1: the charter written out, one `## <heading>` section per part
 * present, in order, each part's trailing white space removed and the success
 * criteria a list, the sections joined by a blank line. Undefined for a charter with no part.
 */
export function charterWrittenOut(charter: Json | undefined): string | undefined {
  const parts = members(charter)
  const sections: string[] = []
  for (const [part, heading] of CHARTER_PARTS) {
    const value = parts[part]
    const text = Array.isArray(value)
      ? charterPartTexts(value)
          .map((criterion) => `- ${criterion.text}`)
          .join('\n')
      : value
    if (typeof text === 'string' && !(Array.isArray(value) && text === ''))
      sections.push(`## ${heading}\n\n${text.trimEnd()}`)
  }
  return sections.length > 0 ? sections.join('\n\n') : undefined
}

/** Every semantic diagnostic of a desk document's own fields. */
export function deskDiagnostics(document: Json): Diagnostic[] {
  const out: Diagnostic[] = []
  const reject = (code: string, path: string, message: string) =>
    out.push({ code, path, message, phase: 'semantic' })
  const spec = members(isObject(document) ? document.spec : undefined)

  // DESK-CHARTER-001: the charter written out fits the agent charter's bound,
  // counted as code points, as a JSON Schema maxLength counts.
  const written = charterWrittenOut(spec.charter)
  if (written !== undefined) {
    const length = [...written].length
    if (length > CHARTER_BOUND)
      reject(
        'ERR_CHARTER_TOO_LONG',
        '/spec/charter',
        `the charter written out is ${length} characters, more than ${CHARTER_BOUND}`,
      )
  }

  if (!Array.isArray(spec.accessRequirements)) return out
  const seen = new Set<string>()
  for (const [index, entry] of spec.accessRequirements.entries()) {
    const requirement = members(entry)
    const base = `/spec/accessRequirements/${index}`
    // DESK-ACCESS-001: one requirement per system and resource, compared as written.
    const { system, resource } = requirement
    if (typeof system === 'string' && typeof resource === 'string') {
      const key = JSON.stringify([system, resource])
      if (seen.has(key))
        reject(
          'ERR_DUPLICATE_ACCESS_REQUIREMENT',
          base,
          `another access requirement already names ${system} ${resource}`,
        )
      seen.add(key)
    }
    const needs = strings(requirement.needs)
    // DESK-ACCESS-002: what it asks first about is among what it needs.
    for (const [position, permission] of strings(requirement.asksFirst).entries())
      if (!needs.includes(permission))
        reject(
          'ERR_ASKS_FIRST_NOT_NEEDED',
          `${base}/asksFirst/${position}`,
          `"${permission}" is asked about first but not needed`,
        )
    // DESK-ACCESS-003: what it needs never exceeds its ceiling, where it has one.
    if (Array.isArray(requirement.ceiling)) {
      const ceiling = strings(requirement.ceiling)
      for (const [position, permission] of needs.entries())
        if (!ceiling.includes(permission))
          reject(
            'ERR_NEEDS_EXCEED_CEILING',
            `${base}/needs/${position}`,
            `"${permission}" is needed but not within ceiling`,
          )
    }
  }
  return out
}
