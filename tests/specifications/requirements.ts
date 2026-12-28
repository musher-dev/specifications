/**
 * Every rule a `spec.md` states has a requirement ID, or a written reason not
 * to (`task check:requirements`).
 *
 * `check:conformance` holds every declared ID to a case, so a rule with no ID
 * is one nothing asks about. This finds each sentence that says MUST, SHALL or
 * REQUIRED and asks that its block declare or cite a declared ID. A sentence
 * that does neither is listed in unnumbered-rules.yaml, by its own words, so an
 * entry fails here once its sentence is reworded, given an ID or removed.
 *
 * A citation is taken at its word: a block that cites one rule and states
 * another passes. The count of rules held only that way is in the report line.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { Failures, isObject, type Json, REPO_ROOT } from '../../tools/src/lib/layout.ts'
import { readOutline } from '../../tools/src/lib/outline.ts'
import { readRules, readSpecs } from './requirement-text.ts'

const EXEMPTIONS = join(import.meta.dir, 'unnumbered-rules.yaml')
const EXEMPTIONS_NAME = relative(REPO_ROOT, EXEMPTIONS)

/** Why a rule may stand without an ID. unnumbered-rules.yaml defines each. */
export const REASONS = [
  'conformance-clause',
  'restated',
  'author-obligation',
  'missing-id',
] as const
export type Reason = (typeof REASONS)[number]

interface Exemption {
  readonly sentence: string
  readonly class: Reason
  readonly reason: string
  /** For `restated`: the IDs, or the `<family>/<major>#<anchor>` sections, that state it. */
  readonly restates: readonly string[]
}

export interface Spec {
  readonly key: string
  readonly path: string
  readonly markdown: string
}

export interface Coverage {
  readonly problems: readonly string[]
  readonly rules: number
  /** Rules whose block cites an ID and declares none. */
  readonly citedOnly: number
  readonly exempt: Readonly<Record<Reason, number>>
}

/** Read the exemptions, adding a problem for each entry that is not one. */
function readExemptions(source: string, problems: string[]): Map<string, Exemption[]> {
  const byFamily = new Map<string, Exemption[]>()
  const document = Bun.YAML.parse(source) as Json
  for (const [key, entries] of Object.entries(isObject(document) ? document : {})) {
    const read: Exemption[] = []
    for (const [index, entry] of (Array.isArray(entries) ? entries : []).entries()) {
      const where = `${EXEMPTIONS_NAME}: ${key} entry ${index + 1}`
      const { sentence, class: name, reason, restates = [] } = isObject(entry) ? entry : {}
      if (typeof sentence !== 'string' || typeof reason !== 'string' || reason.trim() === '') {
        problems.push(`${where} needs a sentence and a reason`)
      } else if (!REASONS.includes(name as Reason)) {
        problems.push(`${where} has class ${String(name)}, not one of ${REASONS.join(', ')}`)
      } else if (!Array.isArray(restates) || (name === 'restated') !== restates.length > 0) {
        problems.push(`${where}: \`restates\` lists what states the rule, for class restated alone`)
      } else {
        read.push({ sentence, class: name as Reason, reason, restates: restates.map(String) })
      }
    }
    byFamily.set(key, read)
  }
  return byFamily
}

/** Hold every rule of `specs` to an ID or to one entry of the exemptions. */
export function checkCoverage(specs: readonly Spec[], exemptions: string): Coverage {
  const problems: string[] = []
  const listed = readExemptions(exemptions, problems)
  const outlines = specs.map((spec) => ({ spec, outline: readOutline(spec.markdown) }))
  const declared = new Set(outlines.flatMap(({ outline }) => [...outline.requirements.keys()]))
  const sections = new Set(
    outlines.flatMap(({ spec, outline }) => outline.sections.map((s) => `${spec.key}#${s.id}`)),
  )
  const exempt: Record<Reason, number> = {
    'conformance-clause': 0,
    restated: 0,
    'author-obligation': 0,
    'missing-id': 0,
  }
  let rules = 0
  let citedOnly = 0

  for (const spec of specs) {
    // One entry excuses one sentence, so the same words twice need two.
    const unused = [...(listed.get(spec.key) ?? [])]
    listed.delete(spec.key)
    for (const rule of readRules(spec.markdown, declared)) {
      rules += 1
      if (rule.ids.length > 0) {
        if (rule.citedOnly) citedOnly += 1
        continue
      }
      const index = unused.findIndex((entry) => entry.sentence === rule.sentence)
      if (index === -1) {
        problems.push(
          `${spec.path}:${rule.line}: a rule with no requirement ID:\n      ${rule.sentence}\n` +
            '      Give it an ID and a case, cite the ID that states it, or list it in ' +
            `${EXEMPTIONS_NAME} under ${spec.key} with a class and a reason.`,
        )
        continue
      }
      for (const entry of unused.splice(index, 1)) exempt[entry.class] += 1
    }
    for (const entry of unused)
      problems.push(
        `${EXEMPTIONS_NAME}: ${spec.key} excuses a sentence that ${spec.path} no longer states ` +
          `without an ID:\n      ${entry.sentence}\n` +
          '      Remove the entry, or, if the sentence was reworded, review its class and copy ' +
          'the new words.',
      )
  }

  for (const key of listed.keys())
    problems.push(`${EXEMPTIONS_NAME}: ${key} is not a family version with a spec.md`)
  for (const entry of [...readExemptions(exemptions, []).values()].flat())
    for (const target of entry.restates)
      if (!declared.has(target) && !sections.has(target))
        problems.push(
          `${EXEMPTIONS_NAME}: ${target} is neither a declared requirement ID nor a section, ` +
            `and an entry says it restates it:\n      ${entry.sentence}`,
        )
  return { problems, rules, citedOnly, exempt }
}

function main(): void {
  const failures = new Failures()
  const result = checkCoverage(readSpecs(), readFileSync(EXEMPTIONS, 'utf8'))
  for (const problem of result.problems) failures.add(problem)
  const excused = REASONS.map((name) => `${result.exempt[name]} ${name}`).join(', ')
  failures.report(
    `${result.rules} rule(s) read; ${result.citedOnly} held only by an ID their block cites; ` +
      `without an ID: ${excused}.`,
  )
}

if (import.meta.main) main()
