/**
 * The text of each requirement is the text its cases were last confirmed
 * against (`task check:requirements:text`).
 *
 * A case pins a requirement by its ID, and an ID outlives its wording: a rule
 * can be reworded into another rule while every case that cites it still
 * passes. So requirement-fingerprints.json holds a fingerprint of each ID's
 * text, and one that no longer matches fails here, naming the cases to read.
 *
 * Reading them is the point, so only `task requirements:accept -- <ID>` writes
 * the file, for the IDs it is given. `task docs` never does. The file is
 * tooling, in no release.
 *
 * What is not a rewording: line breaks and other white space, a link's target,
 * and an added anchor. NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { exclusionOf } from '../../tools/src/conformance/exemptions.ts'
import {
  Failures,
  familyPaths,
  isObject,
  type Json,
  REPO_ROOT,
} from '../../tools/src/lib/layout.ts'
import { type Citation, citations } from '../../tools/src/render/traceability.ts'
import { type Declaration, readDeclarations, readSpecs } from './requirement-text.ts'

const FINGERPRINTS = join(import.meta.dir, 'requirement-fingerprints.json')
const FINGERPRINTS_NAME = relative(REPO_ROOT, FINGERPRINTS)
const ACCEPT = 'task requirements:accept --'

type Fingerprints = Readonly<Record<string, string>>

function parse(source: string): Fingerprints {
  const value = JSON.parse(source) as Json
  if (!isObject(value)) throw new Error(`${FINGERPRINTS_NAME} is not a JSON object`)
  return value as Fingerprints
}

/** Where a case is, as a path to open. */
function caseLine(citation: Citation): string {
  const path = `${familyPaths(citation.family, citation.major).conformance}/${citation.path}`
  return citation.behaviorId === undefined ? path : `${path} (${citation.behaviorId})`
}

/** One message for each requirement whose text is not the text accepted. */
export function changedRequirements(
  declarations: readonly Declaration[],
  accepted: Fingerprints,
  cited: ReadonlyMap<string, readonly Citation[]>,
): string[] {
  const problems: string[] = []
  const added: Declaration[] = []
  for (const declaration of declarations) {
    const { id, spec, line, fingerprint } = declaration
    if (!Object.hasOwn(accepted, id)) {
      added.push(declaration)
      continue
    }
    if (accepted[id] === fingerprint) continue
    const cases = (cited.get(id) ?? []).map(caseLine)
    const exclusion = exclusionOf(id)
    const review =
      cases.length > 0
        ? `Read each case that pins it against the new text:\n${cases.map((c) => `        ${c}`).join('\n')}`
        : exclusion === undefined
          ? 'No case pins it.'
          : `No case pins it. Check that its reason in exemptions.ts still holds:\n        ${exclusion}`
    problems.push(
      `${spec}:${line}: ${id} was reworded since its cases were last confirmed.\n      ${review}\n` +
        `      Change what no longer matches, then accept the text: ${ACCEPT} ${id}`,
    )
  }
  if (added.length > 0)
    problems.push(
      `${added.length} requirement(s) have no accepted text:\n` +
        added.map(({ id, spec, line }) => `        ${id}, ${spec}:${line}\n`).join('') +
        '      Check that their cases pin what they say, then accept them: ' +
        `${ACCEPT} ${added.map(({ id }) => id).join(' ')}`,
    )
  const declared = new Set(declarations.map(({ id }) => id))
  for (const id of Object.keys(accepted))
    if (!declared.has(id))
      problems.push(
        `${FINGERPRINTS_NAME} holds ${id}, which no spec.md declares. If it was withdrawn on ` +
          `purpose, drop it: ${ACCEPT} ${id}`,
      )
  return problems
}

/** The file with the current text of `ids` accepted, and of no other. */
export function accept(
  ids: readonly string[],
  declarations: readonly Declaration[],
  accepted: Fingerprints,
): string {
  if (ids.length === 0) throw new Error(`Name the requirements you reviewed: ${ACCEPT} <ID>...`)
  const current = new Map(declarations.map(({ id, fingerprint }) => [id, fingerprint]))
  const next = new Map(Object.entries(accepted))
  for (const id of ids) {
    const fingerprint = current.get(id)
    if (fingerprint !== undefined) next.set(id, fingerprint)
    else if (!next.delete(id))
      throw new Error(`${id} is declared by no spec.md, and ${FINGERPRINTS_NAME} does not hold it`)
  }
  const sorted = [...next].sort(([a], [b]) => (a < b ? -1 : 1))
  return `${JSON.stringify(Object.fromEntries(sorted), null, 2)}\n`
}

function main(args: readonly string[]): void {
  const declarations = readSpecs().flatMap((spec) => readDeclarations(spec.markdown, spec.path))
  const accepted = parse(readFileSync(FINGERPRINTS, 'utf8'))
  if (args[0] === 'accept') {
    try {
      writeFileSync(FINGERPRINTS, accept(args.slice(1), declarations, accepted))
    } catch (error) {
      console.error(`  ✗ ${error instanceof Error ? error.message : String(error)}`)
      process.exit(1)
    }
    console.log(`Accepted ${args.slice(1).join(', ')} in ${FINGERPRINTS_NAME}`)
    return
  }
  const failures = new Failures()
  for (const problem of changedRequirements(declarations, accepted, citations(REPO_ROOT)))
    failures.add(problem)
  failures.report(
    `${declarations.length} requirement(s) read as they did when their cases were last confirmed.`,
  )
}

if (import.meta.main) main(process.argv.slice(2))
