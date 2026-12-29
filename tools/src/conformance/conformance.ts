/**
 * Execute the language-neutral conformance corpus.
 *
 * This runner exists to keep the fixtures honest inside this repository. It is
 * NOT the normative runner; there deliberately is none. Downstream
 * implementations write their own adapter over the same data, which is what
 * makes cross-language parity provable rather than asserted.
 *
 * Two kinds of check live here. Executing a case needs a phase this repository
 * implements; validating that a case is *well-formed* (that it cites a clause
 * that exists and declares codes the prose actually defines) does not. The
 * second kind runs for every case, including the ones the first kind skips,
 * because a `semantic` fixture would otherwise be checked by nothing at all.
 *
 * Two kinds of corpus live in the tree. A kind family's corpus runs through the
 * whole pipeline against that family's bundle. The core corpus runs through the
 * parser alone, with no bundle and no dispatch on `kind` (core v2 §8.1).
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, normalize } from 'node:path'
import { BindingsError, readBindings } from '../lib/bindings.ts'
import {
  CASE_DIAGNOSTICS_FILE,
  CASE_INDEX_FILE,
  CASE_METADATA_FILE,
  CORE_FAMILY,
  canonicalJson,
  discoverFamilies,
  Failures,
  type Family,
  isObject,
  type Json,
  REPO_ROOT,
  readJson,
  relativeToRepo,
} from '../lib/layout.ts'
import { enclosingSections, type Outline, REQUIREMENT_ID, readOutline } from '../lib/outline.ts'
import { familyBundle } from '../schema/bundle.ts'
import { effectiveValue, pointerSegments } from '../validation/effective.ts'
import { resultProblem, resultSchema, schemaErrors } from '../validation/result-schema.ts'
import {
  type Diagnostic,
  type Phase,
  parseDocument,
  parseDocumentBytes,
  type Severity,
  type ValidationScope,
  validateDocument,
} from '../validation/validator.ts'
import { runBehaviorCases, type Suite } from './behavior.ts'

export interface CaseIndexEntry {
  readonly id: string
  readonly phase: Phase
  readonly path: string
}

export interface CaseMetadata {
  readonly id: string
  readonly phase: Phase
  readonly expected: 'pass' | 'fail' | 'incomplete'
  readonly clause?: string
  /**
   * Stable requirement identifiers this case exercises, e.g. `CORE-ENV-002`.
   *
   * `clause` names a section; a section states several rules. Thirteen cases
   * cite core's `#envelope`, which covers `specVersion`, `kind`, unknown fields,
   * and an unsupported version, so the citation says where to look and not
   * what is being pinned. An ID says which rule, and survives a heading being
   * renamed.
   */
  readonly requirements?: string[]
  readonly summary?: string
  /**
   * Effective values this case pins, keyed by JSON Pointer (ADR 0008).
   *
   * `expected: "pass"` only, and never in the core corpus. A validator answers
   * whether a document is accepted; it does not answer what the document
   * *means* where it says nothing, and two implementations that agree on the
   * first can still disagree on the second. This map is where the corpus says
   * so.
   */
  readonly effective?: Record<string, Json>
  /**
   * Tree cases only (ADR 0002). Path of the document under test, relative to
   * `tree/`. Its containing directory is the item root.
   */
  readonly document?: string
  /**
   * Tree cases only. Link path (relative to `tree/`) to link target, verbatim.
   * Materialised at run time rather than committed; see ADR 0002 §3.
   */
  readonly symlinks?: Record<string, string>
}

interface DeclaredDiagnostic {
  readonly code: string
  readonly path: string
  /** ERROR unless the fixture says WARNING; it matches only a diagnostic of the same severity. */
  readonly severity: Severity
}

/**
 * The phases a document case may declare (docs/conformance.md, `metadata.json`).
 *
 * `resolution` is a validation phase (core v2 §6) but never a document case's:
 * resolving needs a deployment context, which only a behavioural entry carries,
 * so resolution-phase diagnostics are pinned in `behavior.json` alone.
 */
const CASE_PHASES: readonly Phase[] = ['parser', 'structural', 'semantic', 'admission']

/** Every phase a diagnostics table may assign a code (core v2 §6). */
const REGISTRY_PHASES: readonly Phase[] = [...CASE_PHASES, 'resolution']

/**
 * `admission` is the one case phase this repository cannot run: it needs an
 * account, a region, a quota and a catalog, which is a server. The other three
 * are executed here. See ADR 0002 §5 for why running them is not this
 * repository publishing a reference validator.
 */
export const IMPLEMENTED_PHASES: ReadonlySet<Phase> = new Set<Phase>([
  'parser',
  'structural',
  'semantic',
])

/**
 * The validation scopes docs/conformance.md defines for a conformance claim,
 * cumulative and in order (core v2 §6.1). Each names the document-case phases
 * and the behaviour suites a claim at that scope must pass every case in.
 *
 * Naming them here rather than only in prose is what stops the two drifting: if
 * a phase is added to `IMPLEMENTED_PHASES`, the scope this runner reports
 * changes with it, and if a scope's phase list is edited the runner's own claim
 * moves. A scope nobody computes is a scope nobody checks.
 */
const SCOPES: readonly {
  readonly name: ValidationScope
  readonly phases: readonly Phase[]
  readonly suites: readonly Suite[]
}[] = [
  { name: 'parser', phases: ['parser'], suites: [] },
  { name: 'structural', phases: ['parser', 'structural'], suites: [] },
  { name: 'document', phases: ['parser', 'structural', 'semantic'], suites: [] },
  { name: 'publication', phases: ['parser', 'structural', 'semantic', 'admission'], suites: [] },
  {
    name: 'deployment',
    phases: ['parser', 'structural', 'semantic', 'admission'],
    suites: ['resolution'],
  },
]

/** The highest validation scope a set of implemented phases and suites satisfies. */
export function scopeFor(
  implemented: ReadonlySet<Phase>,
  suites: ReadonlySet<Suite> = new Set(),
): ValidationScope | null {
  let highest: ValidationScope | null = null
  for (const scope of SCOPES) {
    if (
      scope.phases.every((phase) => implemented.has(phase)) &&
      scope.suites.every((suite) => suites.has(suite))
    )
      highest = scope.name
  }
  return highest
}

/** A row of a `| Code | Phase | Meaning |` table in a spec.md. */
const DIAGNOSTIC_ROW = /^\|\s*`(ERR_[A-Z0-9_]+)`\s*\|\s*((?:`[a-z]+`(?:\s*,\s*)?)+)\s*\|(?:(.*)\|)?/
/**
 * A row of a `| Code | Requirement | Phase | Meaning |` table under a heading
 * naming "Warnings" (core v2 §7): a WARN_ code, the requirement-ID link of the
 * SHOULD it reports, and every phase that may report it.
 */
const WARNING_ROW =
  /^\|\s*`(WARN_[A-Z0-9_]+)`\s*\|\s*\[`?([A-Z]{2,12}-[A-Z0-9]{2,12}-\d{3})`?\]\([^)]*\)\s*\|\s*((?:`[a-z]+`(?:\s*,\s*)?)+)\s*\|(?:(.*)\|)?/
/** The heading text a Warnings table sits under. */
const WARNINGS_HEADING = /\bWarnings\b/
/** A stable heading anchor, `## <a id="envelope"></a>2. Document envelope`. */
const SPEC_ANCHOR = /<a id="([^"]+)"><\/a>/g
/**
 * A diagnostic code named anywhere in the prose, inside backticks.
 *
 * `DIAGNOSTIC_ROW` is anchored to `^|`, so it sees only the registry tables. A
 * code named in a sentence is the same promise to an implementer and was
 * matched by nothing. See `checkProseCodes`.
 */
const PROSE_CODE = /`((?:ERR|WARN)_[A-Z0-9_]+)`/g
/** An ATX heading: its marks, and its text. */
const MARKDOWN_HEADING = /^(#{1,6})\s+(.*)$/
/** A heading whose section maps a previous major version's names onto this one's. */
const MIGRATION_HEADING = /\bMigration from v\d+\s*$/

/** A row of a diagnostics table: an ERROR code and every phase that may report it. */
export interface ErrorCodeRow {
  readonly code: string
  readonly phases: readonly Phase[]
  readonly meaning: string
}
/** A row of a Warnings table: a WARN_ code, the requirement it reports, and its phases. */
export interface WarningCodeRow {
  readonly code: string
  readonly requirement: string
  readonly phases: readonly Phase[]
  readonly meaning: string
}

/** What a Warnings table declares of one WARN_ code. */
export interface DeclaredWarning {
  readonly requirement: string
  readonly phases: readonly Phase[]
}

function phasesOfCell(cell: string): Phase[] {
  return [...cell.matchAll(/`([a-z]+)`/g)]
    .map((m) => m[1] as Phase)
    .filter((phase) => REGISTRY_PHASES.includes(phase))
}

/**
 * Read the diagnostic registry tables of one spec.md (core v2 §7).
 *
 * `| Code | Phase | Meaning |` rows declare ERR_ codes wherever they appear.
 * `| Code | Requirement | Phase | Meaning |` rows declare WARN_ codes, and count only
 * under a heading whose text contains "Warnings". Both patterns are anchored to
 * `^|`, so a code named in a sentence is never a declaration.
 */
export function readDiagnosticTables(source: string): {
  readonly errors: ErrorCodeRow[]
  readonly warnings: WarningCodeRow[]
} {
  const errors: ErrorCodeRow[] = []
  const warnings: WarningCodeRow[] = []
  let underWarnings = false
  for (const line of source.split('\n')) {
    const heading = MARKDOWN_HEADING.exec(line)
    if (heading !== null) {
      underWarnings = WARNINGS_HEADING.test(heading[2] ?? '')
      continue
    }
    const row = DIAGNOSTIC_ROW.exec(line)
    if (row?.[1] !== undefined && row[2] !== undefined) {
      errors.push({
        code: row[1],
        phases: phasesOfCell(row[2]),
        meaning: (row[3] ?? '').trim(),
      })
      continue
    }
    const warning = underWarnings ? WARNING_ROW.exec(line) : null
    if (warning?.[1] !== undefined && warning[2] !== undefined && warning[3] !== undefined)
      warnings.push({
        code: warning[1],
        requirement: warning[2],
        phases: phasesOfCell(warning[3]),
        meaning: (warning[4] ?? '').trim(),
      })
  }
  return { errors, warnings }
}

interface SpecIndex {
  /** Diagnostic code to the phase the prose assigns it. */
  readonly codes: ReadonlyMap<string, readonly Phase[]>
  /** WARN_ code to the requirement and phases its Warnings table names. */
  readonly warnings: ReadonlyMap<string, DeclaredWarning>
  readonly anchors: ReadonlySet<string>
  /** Sections and the section each requirement is declared under. */
  readonly outline: Outline
}

const specIndexCache = new Map<string, SpecIndex | undefined>()

/** Index one spec.md, or `undefined` when there is no such file. */
function specIndex(path: string): SpecIndex | undefined {
  const cached = specIndexCache.get(path)
  if (cached !== undefined || specIndexCache.has(path)) return cached

  let index: SpecIndex | undefined
  if (existsSync(path)) {
    const source = readFileSync(path, 'utf8')
    const tables = readDiagnosticTables(source)
    const codes = new Map<string, readonly Phase[]>(tables.errors.map((r) => [r.code, r.phases]))
    const warnings = new Map<string, DeclaredWarning>(
      tables.warnings.map((r) => [r.code, { requirement: r.requirement, phases: r.phases }]),
    )
    const anchors = new Set<string>()
    for (const match of source.matchAll(SPEC_ANCHOR)) {
      if (match[1] !== undefined) anchors.add(match[1])
    }
    index = { codes, warnings, anchors, outline: readOutline(source) }
  }
  specIndexCache.set(path, index)
  return index
}

/** The codes one spec.md's diagnostics table declares; empty when it has none. */
function codesOf(specPath: string): ReadonlyMap<string, readonly Phase[]> {
  return specIndex(specPath)?.codes ?? new Map()
}

/** The WARN_ codes one spec.md's Warnings tables declare; empty when it has none. */
function warningsOf(specPath: string): ReadonlyMap<string, DeclaredWarning> {
  return specIndex(specPath)?.warnings ?? new Map()
}

/**
 * Every requirement ID declared across the specifications, mapped to the
 * document that declares it.
 *
 * IDs are global rather than per-family on purpose: a component fixture cites
 * core's envelope requirements, and the prefix already says which document to
 * open. Two documents declaring the same ID is a defect: the same name would
 * mean two rules.
 */
function requirementIndex(families: readonly Family[]): Map<string, string> {
  const index = new Map<string, string>()
  for (const family of families) {
    const anchors = specIndex(family.specPath)?.anchors ?? new Set<string>()
    for (const anchor of anchors) {
      if (!REQUIREMENT_ID.test(anchor)) continue
      const previous = index.get(anchor)
      if (previous !== undefined && previous !== family.specPath) {
        throw new Error(
          `${anchor} is declared in both ${relativeToRepo(previous)} and ` +
            `${relativeToRepo(family.specPath)}; one ID names one rule`,
        )
      }
      index.set(anchor, family.specPath)
    }
  }
  return index
}

/** What a corpus may draw on: the codes it may declare, and the specs it may cite. */
export interface Reach {
  /** Every diagnostic code a case in this corpus may declare, with its phase. */
  readonly registry: ReadonlyMap<string, readonly Phase[]>
  /** Every WARN_ code a case may expect at WARNING, with its requirement and phases. */
  readonly warnings: ReadonlyMap<string, DeclaredWarning>
  /**
   * Absolute paths of every spec.md a case in this corpus may cite: the
   * family's own, core's, and each normative dependency its §2 declares.
   */
  readonly specs: ReadonlySet<string>
}

/** Everything the per-case checks read, resolved once for the whole tree. */
export interface Context {
  readonly repoRoot: string
  readonly families: readonly Family[]
  /** Requirement ID to the absolute path of the spec.md declaring it. */
  readonly requirements: ReadonlyMap<string, string>
  /** Keyed `<name>/<major>`. */
  readonly reach: ReadonlyMap<string, Reach>
}

export function familyKey(family: { readonly name: string; readonly major: string }): string {
  return `${family.name}/${family.major}`
}

/**
 * Resolve what one family's corpus may draw on.
 *
 * Core's registry is core §7 alone: it depends on nothing. A kind family's is
 * its own table, core's, and the table of each family its §2 "Normative
 * dependencies" table names. Blueprint lists component, which is why a
 * blueprint fixture may declare `ERR_UNKNOWN_ENDPOINT` and a listing one may
 * not. A family that names no dependencies has no route to core's codes, so it
 * fails here rather than failing every case one at a time.
 *
 * Core §7 also says a family table adds codes and MUST NOT declare a core code
 * again: two rows for one code can carry two meanings, and two families once
 * declared one item-identity code apiece with the rows saying different things.
 * ADR 0022 records that instance; the code it names has since been withdrawn,
 * which is why the hazard is described here rather than spelled.
 */
export function resolveReach(
  family: Family,
  families: readonly Family[],
  failures: Failures,
): Reach {
  const own = codesOf(family.specPath)
  const ownOnly: Reach = {
    registry: own,
    warnings: warningsOf(family.specPath),
    specs: new Set([family.specPath]),
  }
  if (family.role === 'core') return ownOnly

  const where = `${familyKey(family)} spec.md §2`
  let bindings: ReturnType<typeof readBindings>
  try {
    bindings = readBindings(family)
  } catch (error) {
    if (!(error instanceof BindingsError)) throw error
    failures.add(`${error.message}. Its diagnostic registry cannot be resolved.`)
    return ownOnly
  }
  if (bindings === null) {
    failures.add(
      `${where} declares no normative dependencies. A kind family is built on core and ` +
        'MUST list it (core v2 §1.1), or no core diagnostic code is reachable from its corpus.',
    )
    return ownOnly
  }

  const dependencies: Family[] = []
  for (const dependency of bindings.dependencies) {
    const found = families.find((f) => f.name === dependency.family && f.major === dependency.line)
    if (found === undefined) {
      failures.add(
        `${where} depends on ${dependency.family} ${dependency.line}, which is not a family ` +
          'version in this tree',
      )
      continue
    }
    dependencies.push(found)
  }

  const core = dependencies.find((d) => d.role === 'core')
  if (!bindings.dependencies.some((d) => d.family === CORE_FAMILY)) {
    failures.add(
      `${where} does not list core among its normative dependencies. Every kind family is ` +
        'built on core and MUST declare the core major version it applies (core v2 §1.1).',
    )
  }

  if (core !== undefined) {
    const coreCodes = codesOf(core.specPath)
    for (const code of own.keys()) {
      if (!coreCodes.has(code)) continue
      failures.add(
        `${relativeToRepo(family.specPath)}: ${code} is declared in ` +
          `${relativeToRepo(core.specPath)} §7 and again in this family's diagnostics table. ` +
          'A family adds codes to core’s and MUST NOT declare one of them again (core v2 §7).',
      )
    }
  }

  // Core first, then the other dependencies in table order, then the family's
  // own rows, so a re-declaration, already reported above, cannot also
  // silently change the phase a case is checked against.
  const ordered = [
    ...dependencies.filter((d) => d.role === 'core'),
    ...dependencies.filter((d) => d.role !== 'core'),
  ]
  const registry = new Map<string, readonly Phase[]>()
  for (const dependency of ordered) {
    for (const [code, phase] of codesOf(dependency.specPath)) registry.set(code, phase)
  }
  for (const [code, phase] of own) if (!registry.has(code)) registry.set(code, phase)
  const warnings = new Map<string, DeclaredWarning>()
  for (const specPath of [...ordered.map((d) => d.specPath), family.specPath])
    for (const [code, warning] of warningsOf(specPath)) warnings.set(code, warning)

  return {
    registry,
    warnings,
    specs: new Set([family.specPath, ...dependencies.map((d) => d.specPath)]),
  }
}

/**
 * Resolve every family's reach and the global requirement index.
 *
 * Resolution problems (a kind family with no core dependency, a re-declared
 * core code) are reported once here, not once per case.
 */
export function loadContext(repoRoot: string, failures: Failures): Context {
  const families = discoverFamilies(repoRoot)
  const reach = new Map<string, Reach>()
  for (const family of families)
    reach.set(familyKey(family), resolveReach(family, families, failures))
  return { repoRoot, families, requirements: requirementIndex(families), reach }
}

function reachOf(context: Context, family: Family): Reach {
  return (
    context.reach.get(familyKey(family)) ?? {
      registry: codesOf(family.specPath),
      warnings: warningsOf(family.specPath),
      specs: new Set([family.specPath]),
    }
  )
}

/**
 * Every code any registry declares.
 *
 * Deliberately global rather than a corpus's reach. A family's prose
 * legitimately names another family's code (component §10 names blueprint's
 * `ERR_UNKNOWN_COMPONENT`, listing §3 names `ERR_UNREFERENCED_COMPONENT`), and
 * those are citations, not declarations. What `checkProseCodes` asks is whether
 * the code exists at all.
 */
function declaredCodes(families: readonly Family[]): ReadonlySet<string> {
  const codes = new Set<string>()
  for (const family of families) {
    for (const code of codesOf(family.specPath).keys()) codes.add(code)
    for (const code of warningsOf(family.specPath).keys()) codes.add(code)
  }
  return codes
}

function loadIndex(family: Family, failures: Failures): CaseIndexEntry[] {
  const indexPath = join(family.conformanceDir, CASE_INDEX_FILE)
  if (!existsSync(indexPath)) return []

  const index = readJson(indexPath)
  if (!isObject(index) || !Array.isArray(index.cases)) {
    failures.add(`${relativeToRepo(indexPath)}: must be an object with a "cases" array`)
    return []
  }
  // The index says which corpus it is. A core index that said `component` would
  // be read by an adapter as a family corpus, and run through a bundle.
  if (index.family !== undefined && index.family !== family.name) {
    failures.add(
      `${relativeToRepo(indexPath)}: "family" is ${JSON.stringify(index.family)} but the ` +
        `corpus lives under ${familyKey(family)}`,
    )
  }

  const entries: CaseIndexEntry[] = []
  for (const raw of index.cases as Json[]) {
    if (!isObject(raw) || typeof raw.id !== 'string' || typeof raw.path !== 'string') {
      failures.add(`${relativeToRepo(indexPath)}: every case needs string "id" and "path"`)
      continue
    }
    entries.push({ id: raw.id, phase: raw.phase as Phase, path: raw.path })
  }
  return entries
}

/**
 * A path is safe to join onto a materialised tree when it is relative and stays
 * inside it. Link *targets* are exempt (escaping is the thing some of them test),
 * but the link's own location is not.
 */
function isContainedRelative(path: string): boolean {
  return !isAbsolute(path) && !normalize(path).startsWith('..')
}

/**
 * ADR 0002: a case declares its subject as exactly one of `case.yaml` (a
 * document with no item root) or `tree/` (a document inside one). Declaring both
 * would leave it ambiguous which one the diagnostics describe; declaring neither
 * leaves nothing to validate.
 */
function checkCaseSubject(
  caseDir: string,
  label: string,
  metadata: CaseMetadata,
  failures: Failures,
): boolean {
  const hasDocument = existsSync(join(caseDir, 'case.yaml'))
  const hasTree = existsSync(join(caseDir, 'tree'))

  if (hasDocument === hasTree) {
    failures.add(
      `${label}: a case declares exactly one of case.yaml or tree/, not ${hasTree ? 'both' : 'neither'}`,
    )
    return false
  }

  if (!hasTree) {
    if (metadata.document !== undefined || metadata.symlinks !== undefined) {
      failures.add(`${label}: "document" and "symlinks" belong to a tree case`)
      return false
    }
    return true
  }

  let ok = true
  if (metadata.document === undefined) {
    failures.add(`${label}: a tree case must name its "document" relative to tree/`)
    return false
  }
  if (!isContainedRelative(metadata.document)) {
    failures.add(`${label}: "document" must be a relative path inside tree/`)
    return false
  }
  if (!existsSync(join(caseDir, 'tree', metadata.document))) {
    failures.add(`${label}: "document" names ${metadata.document}, which is not in tree/`)
    ok = false
  }
  // tree/ is the *parent* of the item root, so that the item directory has a
  // name a fixture can test ERR_SLUG_MISMATCH against (ADR 0002 §1).
  if (dirname(metadata.document) === '.') {
    failures.add(`${label}: "document" must sit inside an item directory under tree/`)
    ok = false
  }
  for (const link of Object.keys(metadata.symlinks ?? {})) {
    if (!isContainedRelative(link)) {
      failures.add(`${label}: symlink "${link}" must be a relative path inside tree/`)
      ok = false
    }
  }
  return ok
}

/**
 * The shape a core case has beyond every case's (core v2 §8.1): a `case.yaml`
 * and never a `tree/`, because a case about an item needs a document of some
 * family inside a directory; and no `effective` map, because the parser alone
 * decides nothing about what a document means. The phase is checked with the
 * citations, in `checkClauseConsistency`.
 */
function checkCoreCase(caseDir: string, label: string, metadata: CaseMetadata, failures: Failures) {
  let ok = true
  if (existsSync(join(caseDir, 'tree'))) {
    failures.add(
      `${label}: a core case is a case.yaml, never a tree/; a case about an item needs a ` +
        'document of some family (core v2 §8.1)',
    )
    ok = false
  }
  if (metadata.effective !== undefined) {
    failures.add(
      `${label}: a core case runs through the parser alone and declares no "effective" ` +
        'values (core v2 §8.1)',
    )
    ok = false
  }
  return ok
}

/** A `clause` split into the specification it cites and the anchor within it. */
interface Clause {
  /** Absolute path of the cited family's spec.md. */
  readonly specPath: string
  /** The family as the case wrote it, for messages. */
  readonly written: string
  readonly fragment: string
}

/** `core#envelope`: a family and an anchor in its spec.md (docs/conformance.md). */
const CLAUSE = /^([a-z][a-z0-9-]*)#([A-Za-z0-9._-]+)$/

/**
 * Read a `clause`, or say why it cannot be read. It names a family and never a
 * path: a case ships in a release archive, where this repository's paths mean
 * nothing (docs/adr/0089 §1).
 */
function parseClause(context: Context, clause: string): Clause | string {
  const match = CLAUSE.exec(clause)
  const written = match?.[1]
  const fragment = match?.[2]
  if (written === undefined || fragment === undefined)
    return `clause "${clause}" is not <family>#<anchor>, such as core#envelope`
  const family = context.families.find((f) => f.name === written)
  if (family === undefined) return `clause cites ${written}, which is not a family here`
  return { specPath: family.specPath, written, fragment }
}

/**
 * A case's `clause` and its `requirements` point at the same rules.
 *
 * Each is checked alone elsewhere (the clause resolves to an anchor, every ID
 * resolves to a declaration), and both can pass while the case says two
 * different things: twelve parser cases once cited `#envelope` while pinning a
 * YAML-profile rule declared somewhere else. For a case in corpus F, with D the
 * specs declaring its requirements (docs/conformance.md, the `clause` row):
 *
 * - (a) every spec in D is F's own, core's, or a normative dependency F's §2
 *   declares: a corpus pins only rules its family applies;
 * - (b) `clause` cites F's spec or a spec in D; with no requirements, a spec F
 *   may cite at all;
 * - (c) where `clause` cites a spec in D, its anchor is the section declaring
 *   each requirement that spec declares, or a section enclosing it;
 * - (d) a core case is a `parser` case and cites core only.
 */
export function checkClauseConsistency(
  context: Context,
  family: Family,
  label: string,
  metadata: Pick<CaseMetadata, 'phase' | 'clause' | 'requirements'>,
  failures: Failures,
): boolean {
  let ok = true
  const fail = (message: string) => {
    failures.add(`${label}: ${message}`)
    ok = false
  }
  const reach = reachOf(context, family)
  const own = family.specPath

  // Requirement to declaring spec. An ID that resolves nowhere is reported by
  // `checkCaseShape`; it constrains nothing here.
  const declaring = new Map<string, string>()
  for (const requirement of metadata.requirements ?? []) {
    const specPath = context.requirements.get(requirement)
    if (specPath !== undefined) declaring.set(requirement, specPath)
  }
  // A clause that cannot be read is reported by `checkCaseShape`.
  const parsed = metadata.clause === undefined ? undefined : parseClause(context, metadata.clause)
  const clause = typeof parsed === 'string' ? undefined : parsed
  const rel = (path: string) => relativeToRepo(path).replace(`${context.repoRoot}/`, '')

  if (family.role === 'core') {
    // (d)
    if (metadata.phase !== 'parser') {
      fail(
        `a core case is a parser case, not ${metadata.phase}; core publishes no schema, and ` +
          'an adapter runs a core case through its parser alone (core v2 §8.1)',
      )
    }
    if (clause !== undefined && clause.specPath !== own) {
      fail(`a core case cites core only, but clause cites ${clause.written}`)
    }
    for (const [requirement, specPath] of declaring) {
      if (specPath !== own) {
        fail(`a core case cites core only, but ${requirement} is declared in ${rel(specPath)}`)
      }
    }
  } else {
    // (a)
    for (const [requirement, specPath] of declaring) {
      if (reach.specs.has(specPath)) continue
      fail(
        `${requirement} is declared in ${rel(specPath)}, which is neither ` +
          `${rel(own)}, core, nor a normative dependency ${familyKey(family)} §2 declares`,
      )
    }
    // (b)
    if (clause !== undefined) {
      const cited = new Set(declaring.values())
      if (cited.size > 0 && clause.specPath !== own && !cited.has(clause.specPath)) {
        fail(
          `clause cites ${clause.written}, which declares none of this case's requirements ` +
            `and is not ${rel(own)}`,
        )
      } else if (cited.size === 0 && !reach.specs.has(clause.specPath)) {
        fail(
          `clause cites ${clause.written}, which is neither ${rel(own)}, core, nor a ` +
            `normative dependency ${familyKey(family)} §2 declares`,
        )
      }
    }
  }

  // (c)
  if (clause !== undefined) {
    const outline = specIndex(clause.specPath)?.outline
    for (const [requirement, specPath] of declaring) {
      if (outline === undefined || specPath !== clause.specPath) continue
      const enclosing = enclosingSections(outline, requirement)
      if (enclosing.includes(clause.fragment)) continue
      fail(
        `clause cites #${clause.fragment}, but ${requirement} is declared under ` +
          `${enclosing.map((id) => `#${id}`).join(' within ') || 'no section'} of ` +
          `${clause.written}. Cite that section or one enclosing it.`,
      )
    }
  }

  return ok
}

/**
 * Copy a case's `tree/` somewhere writable and create its declared symlinks.
 * Returns the scratch root; the caller removes it.
 *
 * Links are made here rather than committed because a committed one does not
 * survive a checkout without `core.symlinks`, is invisible in a diff, and would
 * ship inside a release tarball pointing outside the archive (ADR 0002 §3).
 */
function materialiseTree(caseDir: string, metadata: CaseMetadata): string {
  const scratch = mkdtempSync(join(tmpdir(), 'musher-conformance-'))
  cpSync(join(caseDir, 'tree'), scratch, { recursive: true })
  for (const [link, target] of Object.entries(metadata.symlinks ?? {})) {
    const path = join(scratch, link)
    mkdirSync(dirname(path), { recursive: true })
    rmSync(path, { force: true })
    symlinkSync(target, path)
  }
  return scratch
}

/**
 * Check the parts of a case that hold whether or not the phase runs here: the
 * declared outcome, the clause it traces to, and the codes it names.
 *
 * Returns the declared diagnostics so the executing half does not re-read them,
 * or `null` when the case is malformed.
 */
function checkCaseShape(
  context: Context,
  family: Family,
  entry: CaseIndexEntry,
  caseDir: string,
  label: string,
  metadata: CaseMetadata,
  failures: Failures,
): DeclaredDiagnostic[] | null {
  let ok = true

  if (!CASE_PHASES.includes(metadata.phase)) {
    failures.add(
      `${label}: phase "${metadata.phase}" is not one of ${CASE_PHASES.join(', ')}. ` +
        'A resolution-phase diagnostic is pinned in behavior.json, never in a document case.',
    )
    return null
  }
  if (entry.phase !== metadata.phase) {
    failures.add(
      `${label}: cases.json says phase "${entry.phase}" but metadata.json says "${metadata.phase}"`,
    )
    ok = false
  }
  if (!metadata.id.startsWith(`${metadata.phase}-`)) {
    failures.add(`${label}: id must follow <phase>-<NNN>-<description> and lead with the phase`)
    ok = false
  }
  if (!checkCaseSubject(caseDir, label, metadata, failures)) ok = false
  if (family.role === 'core' && !checkCoreCase(caseDir, label, metadata, failures)) ok = false

  // Every case should trace to prose: a fixture that cites nothing is an
  // assertion about an implementation, not about the specification.
  if (metadata.clause !== undefined) {
    const clause = parseClause(context, metadata.clause)
    if (typeof clause === 'string') {
      failures.add(`${label}: ${clause}`)
      ok = false
    } else if (!specIndex(clause.specPath)?.anchors.has(clause.fragment)) {
      failures.add(
        `${label}: clause anchor #${clause.fragment} is not declared in ${clause.written}`,
      )
      ok = false
    }
  }

  // A requirement ID must resolve to an anchor in a spec.md, exactly as a
  // clause does. An ID that resolves nowhere is worse than no ID: it reads as
  // traceability and provides none.
  for (const requirement of metadata.requirements ?? []) {
    if (!REQUIREMENT_ID.test(requirement)) {
      failures.add(`${label}: "${requirement}" is not a requirement ID (<FAM>-<SECTION>-<NNN>)`)
      ok = false
      continue
    }
    if (!reachOf(context, family).specs.has(context.requirements.get(requirement) ?? '')) {
      failures.add(
        `${label}: requirement ${requirement} is not declared in any spec.md. ` +
          'Declare it beside the rule it names, or cite one that exists.',
      )
      ok = false
    }
  }

  if (!checkClauseConsistency(context, family, label, metadata, failures)) ok = false

  // An `effective` map pins what a document means where it says nothing, which
  // is only a question about a document that was accepted.
  if (metadata.effective !== undefined) {
    if (!isObject(metadata.effective as Json)) {
      failures.add(`${label}: metadata.effective must be an object keyed by JSON Pointer`)
      ok = false
    } else if (metadata.expected !== 'pass') {
      failures.add(
        `${label}: metadata.effective is for a passing case. A rejected document has no ` +
          'effective values. It has diagnostics.',
      )
      ok = false
    } else {
      for (const pointer of Object.keys(metadata.effective)) {
        if (pointer === '' || !pointer.startsWith('/')) {
          failures.add(`${label}: metadata.effective key "${pointer}" is not a JSON Pointer`)
          ok = false
        }
      }
    }
  }

  if (metadata.expected !== 'fail') return ok ? [] : null

  const diagnosticsPath = join(caseDir, CASE_DIAGNOSTICS_FILE)
  if (!existsSync(diagnosticsPath)) {
    failures.add(`${label}: a failing case must declare diagnostics.json`)
    return null
  }
  const declared = readJson(diagnosticsPath)
  if (!Array.isArray(declared) || declared.length === 0) {
    failures.add(`${label}: diagnostics.json must be a non-empty array`)
    return null
  }

  const { registry, warnings } = reachOf(context, family)
  const { expectedDiagnostic } = resultSchema(context.repoRoot, family.major)
  const diagnostics: DeclaredDiagnostic[] = []
  for (const item of declared as Json[]) {
    if (!isObject(item) || typeof item.code !== 'string' || typeof item.path !== 'string') {
      failures.add(`${label}: every diagnostic needs string "code" and "path"`)
      return null
    }
    // The fixture subset of core's validation result schema (docs/conformance.md).
    if (!(expectedDiagnostic(item) as boolean)) {
      failures.add(
        `${label}: ${item.code} is not an expected diagnostic: ${schemaErrors(expectedDiagnostic)}`,
      )
      return null
    }
    const severity: Severity = item.severity === 'WARNING' ? 'WARNING' : 'ERROR'
    const declaredPhase = registry.get(item.code)
    const warning = warnings.get(item.code)
    if (warning !== undefined) {
      if (severity !== 'WARNING') {
        failures.add(
          `${label}: ${item.code} is a warning code and is only ever expected at WARNING`,
        )
        ok = false
      } else if (!warning.phases.includes(metadata.phase)) {
        failures.add(
          `${label}: ${item.code} is a ${warning.phases.join(', ')}-phase warning but the case declares ` +
            `${metadata.phase}`,
        )
        ok = false
      }
    } else if (declaredPhase === undefined) {
      failures.add(
        `${label}: ${item.code} is declared by no diagnostics table reachable from ` +
          `${relativeToRepo(family.specPath)}`,
      )
      ok = false
    } else if (!declaredPhase.includes(metadata.phase)) {
      failures.add(
        `${label}: ${item.code} is a ${declaredPhase}-phase code but the case declares ` +
          `${metadata.phase}`,
      )
      ok = false
    }
    diagnostics.push({ code: item.code, path: item.path, severity })
  }

  return ok ? diagnostics : null
}

/**
 * Every pinned effective value is the one the contract actually yields.
 *
 * ADR 0008. The map is the normative claim; this checks it against the bundle
 * and the document so a fixture cannot pin a default the schema does not
 * declare, or contradict a value the author wrote down.
 */
function checkEffective(
  family: Family,
  caseDir: string,
  label: string,
  metadata: CaseMetadata,
  failures: Failures,
): boolean {
  const pinned = metadata.effective
  if (pinned === undefined || Object.keys(pinned).length === 0) return true

  const source =
    metadata.document === undefined
      ? readFileSync(join(caseDir, 'case.yaml'), 'utf8')
      : readFileSync(join(caseDir, 'tree', metadata.document), 'utf8')

  const parsed = parseDocument(source)
  if ('errors' in parsed) {
    failures.add(`${label}: effective values declared on a document that does not parse`)
    return false
  }

  const bundle = JSON.parse(familyBundle(family) ?? 'null') as Json
  let ok = true

  for (const [pointer, expected] of Object.entries(pinned)) {
    let resolution: ReturnType<typeof effectiveValue>
    try {
      pointerSegments(pointer)
      resolution = effectiveValue(bundle, parsed.value, pointer)
    } catch (error) {
      failures.add(`${label}: ${pointer} could not be resolved: ${(error as Error).message}`)
      ok = false
      continue
    }

    if (resolution.kind === 'absent') {
      failures.add(`${label}: ${pointer} pins an effective value but ${resolution.reason}`)
      ok = false
      continue
    }

    if (canonicalJson(resolution.value) !== canonicalJson(expected)) {
      const from = resolution.kind === 'written' ? 'the document' : 'the schema default'
      failures.add(
        `${label}: ${pointer} is pinned as ${JSON.stringify(expected)} but ${from} says ` +
          `${JSON.stringify(resolution.value)}`,
      )
      ok = false
    }
  }

  return ok
}

/**
 * The validation scope a document case runs at (docs/conformance.md, Validation
 * coverage): a `structural` case at `structural`, every later one at `document`.
 * `admission` cases do not run here.
 */
function scopeOfCase(metadata: CaseMetadata): ValidationScope {
  return metadata.phase === 'structural' ? 'structural' : 'document'
}

/**
 * Validate a case's subject, supplying an item root only when the case declares
 * one. A `case.yaml` deliberately supplies none: core v2 §4.1 says a document
 * arriving without a directory has no item root, and the rules measured against
 * one MUST NOT be reported for it.
 */
export function runValidation(family: Family, caseDir: string, metadata: CaseMetadata) {
  if (metadata.document === undefined) {
    return validateDocument(family, readFileSync(join(caseDir, 'case.yaml')), {
      validationScope: scopeOfCase(metadata),
    })
  }

  const scratch = materialiseTree(caseDir, metadata)
  try {
    const documentPath = join(scratch, metadata.document)
    return validateDocument(family, readFileSync(documentPath), {
      validationScope: scopeOfCase(metadata),
      itemRoot: dirname(documentPath),
      documentPath,
    })
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

/**
 * Run a core case the way core v2 §8.1 says an adapter does: through the parser
 * alone. No bundle is read, no later phase is entered, and nothing looks at the
 * document's `kind`: the parser runs before a family is chosen, so there is no
 * family to choose.
 */
function runParserOnly(caseDir: string): {
  readonly ok: boolean
  readonly status?: string
  readonly phase: Phase
  readonly diagnostics: Diagnostic[]
} {
  const parsed = parseDocumentBytes(readFileSync(join(caseDir, 'case.yaml')))
  return 'errors' in parsed
    ? { ok: false, phase: 'parser', diagnostics: parsed.errors }
    : { ok: true, phase: 'parser', diagnostics: [] }
}

export type Log = (line: string) => void

export function runCase(
  context: Context,
  family: Family,
  entry: CaseIndexEntry,
  failures: Failures,
  /** Collects every code the corpus declares, for the coverage check. */
  exercised: Set<string>,
  /** Collects every requirement ID the corpus cites, for the same reason. */
  citedRequirements: Set<string>,
  log: Log,
  /**
   * Also hold each kind family result to core's validation result schema (core
   * v2 §6.1 and §7). `check:conformance` asks for it; a historical replay does
   * not, so `check:compat` proves what it always has.
   */
  options: { readonly checkResults?: boolean } = {},
): 'ran' | 'skipped' | 'failed' {
  const caseDir = join(family.conformanceDir, entry.path)
  const label = `${familyKey(family)}/${entry.id}`

  const metadataPath = join(caseDir, CASE_METADATA_FILE)
  if (!existsSync(metadataPath)) {
    failures.add(`${label}: missing ${relativeToRepo(metadataPath)}`)
    return 'failed'
  }

  const metadata = readJson(metadataPath) as unknown as CaseMetadata
  if (metadata.id !== entry.id) {
    failures.add(`${label}: metadata.json id is "${metadata.id}" but cases.json says "${entry.id}"`)
    return 'failed'
  }
  if (
    metadata.expected !== 'pass' &&
    metadata.expected !== 'fail' &&
    metadata.expected !== 'incomplete'
  ) {
    failures.add(`${label}: metadata.expected must be "pass" or "fail"`)
    return 'failed'
  }

  const declared = checkCaseShape(context, family, entry, caseDir, label, metadata, failures)
  if (declared === null) return 'failed'
  for (const item of declared) exercised.add(item.code)
  for (const requirement of metadata.requirements ?? []) citedRequirements.add(requirement)

  if (!IMPLEMENTED_PHASES.has(metadata.phase)) {
    log(`  · ${label}: ${metadata.phase} phase not implemented here, skipped`)
    return 'skipped'
  }

  let result: ReturnType<typeof runParserOnly>
  if (family.role === 'core') {
    result = runParserOnly(caseDir)
  } else {
    if (familyBundle(family) === null) {
      failures.add(`${label}: no schema modules authored to validate against`)
      return 'failed'
    }
    result = runValidation(family, caseDir, metadata)
    if (options.checkResults) {
      const problem = resultProblem(resultSchema(context.repoRoot, family.major), result)
      if (problem !== null) {
        failures.add(`${label}: the result is not one core's result schema accepts: ${problem}`)
        return 'failed'
      }
    }
  }

  if (metadata.expected === 'incomplete') {
    if (result.status === 'INCOMPLETE') {
      log(`  ✓ ${label} (incomplete as declared)`)
      return 'ran'
    }
    failures.add(
      `${label}: expected INCOMPLETE, got ${result.status ?? (result.ok ? 'VALID' : 'INVALID')}`,
    )
    return 'failed'
  }
  if (metadata.expected === 'pass') {
    if (result.ok) {
      if (family.role !== 'core' && !checkEffective(family, caseDir, label, metadata, failures)) {
        return 'failed'
      }
      log(`  ✓ ${label}`)
      return 'ran'
    }
    const detail = result.diagnostics.map((d) => `        ${d.code} at ${d.path || '/'}`).join('\n')
    failures.add(`${label}: expected to pass but failed in ${result.phase}:\n${detail}`)
    return 'failed'
  }

  if (result.ok) {
    failures.add(
      family.role === 'core'
        ? `${label}: expected the parser to reject it, but the parser accepted it`
        : `${label}: expected to fail but validated cleanly`,
    )
    return 'failed'
  }
  if (result.phase !== metadata.phase) {
    failures.add(`${label}: expected failure in the ${metadata.phase} phase, got ${result.phase}`)
    return 'failed'
  }

  // Diagnostic codes and the failing phase are normative; message text is not.
  // An expectation matches a produced diagnostic of its own severity only, so
  // a warning beside the declared errors neither satisfies nor upsets one.
  const severityOf = (d: Diagnostic): Severity => (d.severity === 'WARNING' ? 'WARNING' : 'ERROR')
  const produced = new Set(result.diagnostics.map((d) => `${severityOf(d)}:${d.code}@${d.path}`))
  for (const item of declared) {
    if (!produced.has(`${item.severity}:${item.code}@${item.path}`)) {
      failures.add(
        `${label}: declared diagnostic ${item.code} at ${item.path || '/'} was not produced.\n` +
          `      produced: ${[...produced].join(', ') || '(none)'}`,
      )
      return 'failed'
    }
  }

  log(`  ✓ ${label} (fails as declared)`)
  return 'ran'
}

/**
 * Diagnostic codes deliberately left without a fixture, and why. Every entry is
 * a claim a reviewer can check; the list is short on purpose.
 */
const UNCOVERED: ReadonlyMap<string, string> = new Map()

/**
 * The reverse of `checkCaseShape`'s registry check.
 *
 * That one asks whether every code a fixture *declares* is defined by the prose.
 * This one asks whether every code the prose *defines* is exercised by a
 * fixture: the direction nothing enforced, and the direction ten codes reached
 * `main` untested in with CI green.
 *
 * A code goes uncovered only by someone adding it to `UNCOVERED` with a reason,
 * in a diff a reviewer sees.
 *
 * For a kind family, `exercised` is its own corpus's codes, and only the
 * family's own additions are asked about: demanding that every family fixture
 * every code it reaches would make each one restate the envelope suite. For
 * core, `exercised` is every corpus's: core's corpus is parser-only, so its
 * structural and item codes are fixtured in the family corpora that apply them.
 */
function checkCoverage(family: Family, exercised: ReadonlySet<string>, failures: Failures): void {
  const where = family.role === 'core' ? 'no indexed case in any corpus' : 'no indexed case'
  for (const code of [...codesOf(family.specPath).keys(), ...warningsOf(family.specPath).keys()]) {
    if (exercised.has(code) || UNCOVERED.has(code)) continue
    failures.add(
      `${familyKey(family)}: ${code} is declared in ${relativeToRepo(family.specPath)} ` +
        `but ${where} exercises it. Add a fixture, or record it in UNCOVERED with a reason.`,
    )
  }
}

/**
 * Requirements no fixture pins, and why that is allowed.
 *
 * The same shape as `UNCOVERED` and for the same reason: a requirement without
 * a fixture goes untested only when someone writes down why, in a diff a
 * reviewer sees. Most entries here are rules about what an *implementation*
 * does (network access, what it prints), which a document cannot exercise.
 * docs/traceability.md shows each reason where a pinned rule shows its cases.
 */
export const UNPINNED: ReadonlyMap<string, string> = new Map([
  [
    'AGENT-CHARTER-001',
    'Which charter is in effect is decided by whoever reads the two, from free text; no ' +
      'validation phase or behavioural operation reads two charters together',
  ],
  [
    'AGENT-CHARTER-002',
    'Which of two limits is stricter is a judgement about free text, and whether an agent ' +
      'keeps to it shows only in what it does; no validation phase or behavioural operation ' +
      'observes either',
  ],
  [
    'AGENT-CHARTER-003',
    'What a host or a harness hands an agent is text to a model, which no validation phase or ' +
      'behavioural operation observes. That a briefing holds both charters, each in its own ' +
      'member, is pinned by tests/specifications/briefing.test.ts',
  ],
  [
    'COMPUTER-SEC-001',
    'That a template holds no credential binds its author. The schema has no field for one, and ' +
      'whether text in a name, a description or a path is a credential is a judgement no ' +
      'validation phase makes',
  ],
  [
    'DESK-ITEM-014',
    'Returning or closing the work of an agent that was removed or no longer staffs the desk, or ' +
      'of a closed desk, is an act of the host, decided from the identity it authenticated; the ' +
      'worklist operation applies actions by agents only and observes none of these',
  ],
  [
    'DESK-LIST-010',
    'Which agent may write a copy is decided by the host from the agent it authenticated; the ' +
      'worklist operation applies actions to one list and has no writer, number or send',
  ],
  [
    'DESK-LIST-011',
    'Becoming, replacing and ending a writer are acts between an agent and a host, and that no ' +
      'time limit ends one is the absence of an act; the worklist operation observes neither',
  ],
  [
    'DESK-LIST-012',
    'What a copy takes from a send joins two lists; the worklist operation applies actions to ' +
      'one list and observes no second one',
  ],
  [
    'DESK-LIST-013',
    'That a send leaves a closed item as it is joins two lists; the worklist operation ' +
      'applies actions to one list and observes no second one. An action on a closed item in ' +
      'one list is pinned by DESK-ITEM-011 and DESK-ITEM-012',
  ],
  ['DESK-LIST-014', 'A repeated send needs a send, which the worklist operation does not have'],
  [
    'DESK-LIST-015',
    'What the host changed itself, and what it tells the writer, are in no observation of the ' +
      'worklist operation',
  ],
  [
    'DESK-LIST-016',
    'Which item yields is decided between two lists; the worklist operation applies actions to ' +
      'one list and observes no second one. That one list holds a source or a ref once is ' +
      'pinned by DESK-LIST-001',
  ],
  [
    'COMP-JOB-001',
    'When an unscheduled JOB runs (once per rollout, ordered against nothing), that its ' +
      'outcome is recorded, that it is not retried and that its failure blocks no other ' +
      "node's rollout are runtime obligations of the platform; no document phase or " +
      'behavioural operation observes a rollout',
  ],
  [
    'COMP-EP-007',
    "How the platform verifies an endpoint's certificate, that forwarded traffic and " +
      'probes share one policy and that it never falls back to a weaker one are runtime ' +
      'obligations of the proxy and the prober; no document phase or behavioural operation ' +
      'opens a connection',
  ],
  [
    'COMP-EP-011',
    'That probe credentials ride on probe requests and never on forwarded traffic is a ' +
      'runtime obligation of the proxy and the prober; no document phase or behavioural ' +
      'operation observes a request',
  ],
  [
    'COMP-JOB-004',
    'Skipping a run due while the previous one executes is a runtime obligation of the ' +
      'scheduler; no document phase or behavioural operation observes a run',
  ],
  [
    'COMP-JOB-008',
    "Counting a run's time limit from its command's start, stopping a run still executing " +
      "when it passes with the image's stop signal and at least 10 seconds before a forced " +
      'end, and recording it as failed whatever it then exits with, are runtime obligations ' +
      'of the platform; no document phase or behavioural operation observes a run. The limit ' +
      'it enforces is pinned where a document can break it (COMP-JOB-005, COMP-JOB-006)',
  ],
  [
    'BP-ACCESS-002',
    'Authenticating and authorizing a viewer before forwarding, and refusing when that ' +
      'state is unavailable, are runtime obligations of the platform edge; no document ' +
      'phase or behavioural operation observes a request',
  ],
  [
    'BP-ACCESS-003',
    'Removing inbound identity and forwarding headers, setting the identity header and ' +
      'preserving Host, Origin, Authorization and application cookies are runtime ' +
      'obligations of the proxy; no document phase or behavioural operation observes a request',
  ],
  [
    'BP-ACCESS-004',
    'That the trusted proxy CIDRs cover the observed peer and no other origin is a fact ' +
      "of the platform's network; resolution checks their grammar (BP-ACCESS-001) but no " +
      'operation observes a connection',
  ],
  [
    'BP-ACCESS-005',
    'Bounding how long an admitted connection outlives its authorization is a runtime ' +
      'obligation of the platform; no document phase or behavioural operation observes a ' +
      'connection',
  ],
  [
    'BP-ACCESS-006',
    "That one person has one subject across a deployment's identity modes and its " +
      'creator facts, and that a released email is verified, are facts of the platform ' +
      'identity service; resolution reads the facts it is given but cannot observe a person',
  ],
  [
    'BP-ACCESS-007',
    "Signing, audience and lifetime of a viewer assertion and the key set's retention are " +
      'runtime obligations of the platform edge; no document phase or behavioural operation ' +
      'observes a request or a key set',
  ],
  [
    'BP-ACCESS-008',
    'Registering redirect URIs, the authorization code flow, admission at the issuer and ' +
      'client revocation are runtime obligations of the platform OpenID Connect issuer; ' +
      'resolution checks the client registration it is given (BP-ACCESS-001) but no ' +
      'operation observes the issuer',
  ],
  [
    'BP-ACCESS-009',
    'Matching a request path against exempt paths, decoded once, and refusing to exempt one it ' +
      'could read two ways, an encoded % included, is a runtime obligation of the platform ' +
      'edge; the path grammar is pinned by component cases (COMP-EP-016), but no operation ' +
      'observes a request',
  ],
  [
    'BP-ACCESS-010',
    'Forwarding a bearer request without a viewer session, and identifying one with a ' +
      'session, is a runtime obligation of the platform edge; no document phase or ' +
      'behavioural operation observes a request',
  ],
  [
    'BP-ACCESS-011',
    'That a PRIVATE endpoint is reachable only from nodes of its own deployment, the ' +
      "platform's probing host and the consumers an export grant admits to it, at the " +
      'network level whatever DNS resolves, is a fact of the platform network; no document ' +
      'phase or behavioural operation opens a network connection',
  ],
  [
    'BP-EXPORT-006',
    "Admitting a granted consumer's traffic only to the exported endpoint, and refusing its " +
      'new connections within 4 seconds of a revoked grant or a withdrawn export, are facts ' +
      'of the platform network; no document phase or behavioural operation opens a network ' +
      'connection. What a resolution shows of a grant is pinned by BP-EXPORT-005',
  ],
  [
    'BP-EXPORT-007',
    "That a consumer keeps its import's facts until its own next rollout, and that an " +
      "exporter's rollout never changes a consumer's inputs, are runtime obligations of the " +
      'platform across two deployments; a behavioural operation resolves one deployment and ' +
      'observes no rollout',
  ],
  [
    'BP-EXPORT-008',
    'Refusing to delete an exporter whose export is imported unless forced, and withdrawing ' +
      'its exports when forced, are obligations of the platform API; no document phase or ' +
      'behavioural operation deletes a deployment. The withdrawn import a consumer then ' +
      'resolves is pinned by BP-EXPORT-005',
  ],
  [
    'BP-ACCESS-012',
    'That an exempt path takes effect only once a rollout that exempts it is active, or, ' +
      'without startAfter, once the node that exposes it is ready, and that exempt requests ' +
      'require sign-in until then, is a runtime obligation of the platform edge; no document ' +
      'phase or behavioural operation observes a request or a rollout',
  ],
  [
    'BP-ACCESS-014',
    'Issuing musher_role and musher_deployment_creator in a viewer assertion, an ID token and ' +
      'user information is a runtime obligation of the platform edge and its OpenID Connect ' +
      'issuer; no document phase or behavioural operation observes a token',
  ],
  [
    'BP-ACCESS-015',
    'Applying a rotated OIDC client secret as a rollout, and accepting the previous secret until ' +
      'it completes, are runtime obligations of the platform; no document phase or behavioural ' +
      'operation observes a rollout or the issuer',
  ],
  [
    'BP-ACCESS-017',
    'Matching a normalised request path exactly or by segment-bounded prefix, ' +
      'case-sensitively and without the query, is a runtime obligation of the platform edge; ' +
      'the exempt path forms are pinned by component cases (COMP-EP-021), but no operation ' +
      'observes a request',
  ],
  [
    'BP-ACCESS-018',
    'Checking a bearer token against the API key and its previous generation in constant time ' +
      'once the rollout is active, forwarding a match without identity headers, removing a ' +
      'matching Authorization header from every request and refusing any other request without ' +
      'a session, are runtime obligations of the platform edge; the apiKey declaration is pinned ' +
      'by blueprint cases (BP-ACCESS-016), but no operation observes a request',
  ],
  [
    'BP-HOST-001',
    'That every unmounted PUBLIC endpoint is allocated a hostname of its own is a fact of ' +
      'the platform edge; resolution reads the allocations it is given but no operation ' +
      'allocates one',
  ],
  [
    'BP-HOST-004',
    "Forwarding a request under a mount's normalised path to the mounted endpoint, path " +
      'unchanged, is a ' +
      'runtime obligation of the platform edge; the semantic phase pins what a mount may name ' +
      '(BP-HOST-003), but no operation observes a request',
  ],
  [
    'BP-HOST-005',
    "That one sign-in holds across a deployment's public hosts, and no other deployment's, and " +
      "reaches a cross-origin request only from the deployment's own origins, is " +
      'a runtime obligation of the platform edge; no document phase or behavioural operation ' +
      'observes a session',
  ],
  [
    'BP-ORDER-004',
    'Holding a node until the conditions its startAfter names hold, ending every wait when ' +
      'what it waits on succeeds, becomes ready or fails, reporting a node as waiting with ' +
      'what it waits on, and failing a rollout whose condition cannot hold are runtime ' +
      'obligations of the platform; the semantic phase pins what a document may name ' +
      '(BP-ORDER-002, BP-ORDER-003), but no operation observes a rollout',
  ],
  [
    'BP-ORDER-005',
    'When a rollout becomes active, every SERVICE and WORKER ready and every ordered or named ' +
      'job succeeded, that one whose job fails has failed and is never active, and that the ' +
      'previous rollout serves until then, are runtime observations of the platform; no ' +
      'document phase or behavioural operation observes a rollout',
  ],
  [
    'BP-PARAM-015',
    'That a deployment an organization API key creates takes the user who created the key ' +
      'as its creator, records the key, and refuses a key whose creator holds no role, is a fact ' +
      'of the platform identity service; resolution and validation ' +
      'read the creator facts they are given (BP-PARAM-011, BP-PARAM-016) but no operation ' +
      'observes a key',
  ],
  [
    'COMP-VOL-002',
    'That a non-shared volume is mounted into at most one replica at a time is a runtime ' +
      'obligation of the platform; no document phase or behavioural operation observes a mount',
  ],
  [
    'COMP-SEC-001',
    'That a workload trusts viewer identity headers only from a peer inside ' +
      'trustedProxyCIDRs is an obligation of the workload; no document phase or behavioural ' +
      'operation observes a workload',
  ],
  [
    'COMP-SEC-002',
    'That a workload verifies a viewer assertion before trusting it is an obligation of the ' +
      'workload; no document phase or behavioural operation observes a workload',
  ],
  [
    'COMP-SRC-007',
    'Which upload archives the platform extracts, and which it rejects for an absolute or ' +
      'parent path, a duplicate entry, a device, FIFO or hard link, or a symbolic link out of ' +
      'the archive root, is a runtime obligation of the extractor; a fixture carries no ' +
      'archive bytes, so the sources stage is pinned only on the digest (BP-RESOLVE-001)',
  ],
  [
    'COMP-BUILD-005',
    'That a build reads nothing of the source outside its context, symbolic links included, ' +
      'is a runtime obligation of the builder; the context grammar is pinned by component ' +
      'cases (COMP-BUILD-002), but no document phase or behavioural operation runs a build',
  ],
  [
    'COMP-BUILD-006',
    'How a build secret reaches a Dockerfile or buildpacks build, and that its value never ' +
      'reaches an image layer, provenance, the build log, the launch environment or the ' +
      'record, are runtime obligations of the builder; no document phase or behavioural ' +
      'operation runs a build',
  ],
  [
    'COMP-HEALTH-001',
    'When a replica has started and is ready, that no port but a declared endpoint is ' +
      'checked for binding, and that such a check is no stricter than the declared startup ' +
      'and readiness probes, are runtime obligations of the host agent; no document phase or ' +
      'behavioural operation observes a running process. The runtime test home is the host ' +
      "agent's integration suite (platform-api#1440); structural cases show an endpoint-less " +
      'WORKER is valid',
  ],
  [
    'COMP-ENVVAR-005',
    "That a workload starts with its image's environment overlaid by its input targets, and " +
      'that the runtime adds nothing but PATH, HOME or HOSTNAME where neither sets them, is a ' +
      'runtime obligation; a fixture carries no image, so resolution observes only the input ' +
      'targets (platform-api#1443)',
  ],
  [
    'COMP-PROBE-006',
    'How the prober runs a TCP, gRPC or exec probe, that it ends every process of an exec ' +
      'probe past its timeout and never overlaps two runs of one probe, that exec output and ' +
      'a header from a sensitive input stay sensitive, that probe headers ride on probes ' +
      'only, and that a header holding CR, LF or NUL or named as a viewer identity header is ' +
      'never sent are runtime obligations of the prober; viewer identity header names are ' +
      'the platform choice, so no document phase sees them, and no behavioural operation ' +
      'sends a request or runs a command',
  ],
  [
    'COMP-FILE-004',
    "A file's bytes, mode, owner, its placement afresh at every start as an overlay that " +
      'never writes into volume data, the owner and mode of the parent directories it ' +
      'creates, and its sensitivity are runtime obligations of the platform; no document ' +
      'phase or behavioural operation observes a container filesystem',
  ],
  [
    'COMP-DIR-004',
    "That a directory holds exactly its archive's content, extracted under the upload " +
      'archive rules, mounted read-only and afresh at every start as an overlay that never ' +
      'writes into volume data, with the owner and mode of the parent directories it ' +
      'creates, is a runtime obligation of the platform; a fixture carries no archive ' +
      'bytes, so the sources stage is pinned only on the digest (BP-RESOLVE-001)',
  ],
  [
    'COMP-COMPUTE-003',
    "That the platform never runs a workload on a profile below the component's minimum is " +
      "a platform obligation; the admission context's platform.computeProfiles carries no " +
      'compute figures and blueprint has no rule judging a node against them, so no document ' +
      'phase decides it',
  ],
  [
    'COMP-SECURITY-005',
    'Applying the admitted security settings, never running privileged, setting ' +
      'no-new-privileges and the default seccomp profile, running unconfined only where ' +
      'the runtime isolates the workload by other means, and the default capability set ' +
      'are runtime obligations of the platform; no document phase or behavioural operation ' +
      'observes a container',
  ],
  [
    'COMP-EP-017',
    'That an HTTP probe carries no viewer identity, carries Forwarded and X-Forwarded-For ' +
      'naming one non-loopback address of the probing host, that a gRPC probe carries no ' +
      'viewer identity, and that under HEADER either arrives from a peer inside ' +
      'trustedProxyCIDRs is a runtime obligation of the prober; no document phase or ' +
      'behavioural operation observes a request',
  ],
])

/**
 * Every declared requirement is pinned by a fixture, or excused in `UNPINNED`.
 *
 * This is the same bidirectional gate `checkCoverage` applies to diagnostic
 * codes, for the same reason: without it, a rule can be written into the
 * specification and never tested, and CI stays green because nothing asked.
 * A `CORE-*` ID counts as pinned when a case in any corpus cites it.
 */
function checkRequirementCoverage(
  requirements: ReadonlyMap<string, string>,
  cited: ReadonlySet<string>,
  failures: Failures,
): void {
  for (const [requirement, specPath] of requirements) {
    if (cited.has(requirement) || UNPINNED.has(requirement)) continue
    failures.add(
      `${requirement} is declared in ${relativeToRepo(specPath)} but no case cites it. ` +
        'Add "requirements" to a fixture, or record it in UNPINNED with a reason.',
    )
  }
}

/**
 * Codes the prose names on purpose without declaring them, and why.
 *
 * The same shape as `UNCOVERED` and `UNPINNED`, for the same reason. An entry
 * here is a claim a reviewer can check, and the list should stay near empty:
 * naming a code that does not exist is how a withdrawn rule survives.
 */
const HYPOTHETICAL: ReadonlyMap<string, string> = new Map([
  [
    'ERR_SCHEMA_TOO_OLD',
    'core §3 names it as a code that deliberately does not exist, to explain why a field from a newer release is reported as ERR_UNKNOWN_FIELD: a validator holding neither definition cannot tell that case from a misspelling',
  ],
])

/**
 * Every diagnostic code the prose names is declared by a registry.
 *
 * The third direction, and the one nothing checked. `checkCaseShape` asks
 * whether a code a *fixture* declares exists; `checkCoverage` asks whether a
 * code a *registry* declares is fixtured. Neither looks at a code named in a
 * sentence, which is how blueprint §10 came to reject a cycle §4.2 permits,
 * with `ERR_CONNECTION_CYCLE`, a code no table has ever defined, and CI green.
 *
 * Scoped to the spec.md files. An ADR is immutable and records withdrawn codes
 * as history, so a code that no longer exists is correct there; a named code is
 * a promise only in a normative document.
 *
 * One place in a spec.md is history too: the first column of a table under a
 * "Migration from v<N>" heading names what the previous major version called a
 * thing, and a withdrawn code is correct there. Only that column is exempt; the
 * column naming the new form is checked like any other prose.
 */
function checkProseCodes(families: readonly Family[], failures: Failures): void {
  const declared = declaredCodes(families)
  for (const family of families) {
    if (!existsSync(family.specPath)) continue
    const lines = readFileSync(family.specPath, 'utf8').split('\n')
    let migrationLevel: number | null = null
    for (const [offset, line] of lines.entries()) {
      const heading = MARKDOWN_HEADING.exec(line)
      if (heading?.[1] !== undefined) {
        const level = heading[1].length
        if (migrationLevel !== null && level <= migrationLevel) migrationLevel = null
        if (MIGRATION_HEADING.test(heading[2] ?? '')) migrationLevel = level
      }
      const history =
        migrationLevel !== null && line.trimStart().startsWith('|')
          ? (line.trim().slice(1).split('|')[0] ?? '')
          : ''
      for (const match of line.matchAll(PROSE_CODE)) {
        const code = match[1]
        if (code === undefined || declared.has(code) || HYPOTHETICAL.has(code)) continue
        if (history.includes(`\`${code}\``)) continue
        failures.add(
          `${relativeToRepo(family.specPath)}:${offset + 1}: ${code} is named in the prose but ` +
            'is declared by no diagnostics table. Add it to a registry, or record it in ' +
            'HYPOTHETICAL with a reason.',
        )
      }
    }
  }
}

/**
 * Case directories that no `cases.json` entry names. The index is the contract
 * and the runner never walks the filesystem, so an unindexed directory is not a
 * failing fixture; it is an invisible one, which is worse.
 */
function checkOrphans(family: Family, entries: CaseIndexEntry[], failures: Failures): void {
  const indexed = new Set(entries.map((entry) => normalize(entry.path)))
  for (const phase of CASE_PHASES) {
    const phaseDir = join(family.conformanceDir, phase)
    if (!existsSync(phaseDir)) continue
    for (const name of readdirSync(phaseDir)) {
      if (!statSync(join(phaseDir, name)).isDirectory()) continue
      if (indexed.has(normalize(join(phase, name)))) continue
      failures.add(
        `${familyKey(family)}: ${phase}/${name} is not indexed in cases.json and runs nowhere`,
      )
    }
  }
}

export interface ConformanceResult {
  readonly failures: Failures
  readonly ran: number
  readonly skipped: number
  /** Indexed cases per corpus, keyed `<name>/<major>`, in discovery order. */
  readonly corpora: ReadonlyMap<string, number>
  /** Declared requirement IDs cited by at least one case. */
  readonly pinned: number
  readonly requirements: number
}

/** Run every corpus under `repoRoot`, collecting failures rather than exiting. */
export function runConformance(
  repoRoot: string = REPO_ROOT,
  log: Log = console.log,
): ConformanceResult {
  const failures = new Failures()
  const context = loadContext(repoRoot, failures)
  let ran = 0
  let skipped = 0
  const corpora = new Map<string, number>()

  // Requirement IDs are global, so coverage is answered across the whole corpus
  // rather than per family: a blueprint fixture may be the only thing pinning a
  // component rule, and every core structural rule is pinned in a family corpus.
  const cited = new Set<string>()
  const exercisedAnywhere = new Set<string>()

  for (const family of context.families) {
    const entries = loadIndex(family, failures)
    corpora.set(familyKey(family), entries.length)
    if (entries.length === 0) {
      log(`  · ${familyKey(family)}: no conformance cases indexed`)
      continue
    }

    const exercised = new Set<string>()
    for (const entry of entries) {
      const outcome = runCase(context, family, entry, failures, exercised, cited, log, {
        checkResults: true,
      })
      if (outcome === 'ran') ran += 1
      if (outcome === 'skipped') skipped += 1
    }
    const behavior = runBehaviorCases(family, log, { checkResults: true })
    ran += behavior.ran
    for (const failure of behavior.failures) failures.add(failure)
    for (const requirement of behavior.requirements) {
      if (!context.requirements.has(requirement))
        failures.add(`unknown behavioural requirement ${requirement}`)
      cited.add(requirement)
    }
    const { registry, warnings } = reachOf(context, family)
    for (const code of behavior.codes) {
      if (!registry.has(code) && !warnings.has(code))
        failures.add(`unknown behavioural diagnostic ${code}`)
      exercised.add(code)
    }
    // A behavioural diagnostic's phase is checked against the registry exactly
    // as a document case's is: one code, the phases its table lists. A WARN_
    // code's Warnings table lists its phases too, and it is only ever expected
    // at WARNING.
    for (const { code, severity, phase } of behavior.phases) {
      const warning = warnings.get(code)
      if (warning !== undefined) {
        if (severity !== 'WARNING')
          failures.add(
            `${familyKey(family)} behavior.json: ${code} is a warning code and is only ever ` +
              'expected at WARNING',
          )
        else if (!warning.phases.includes(phase))
          failures.add(
            `${familyKey(family)} behavior.json: ${code} is a ${warning.phases.join(', ')}-phase ` +
              `warning but a case declares it in the ${phase} phase`,
          )
        continue
      }
      const phases = registry.get(code)
      if (phases !== undefined && !phases.includes(phase))
        failures.add(
          `${familyKey(family)} behavior.json: ${code} is a ${phases.join(', ')}-phase code but ` +
            `a case declares it in the ${phase} phase`,
        )
    }
    for (const code of exercised) exercisedAnywhere.add(code)

    checkOrphans(family, entries, failures)
  }

  // Core's codes are covered by any corpus, so they are asked about only once
  // every corpus has run.
  for (const family of context.families) {
    checkCoverage(family, exercisedAnywhere, failures)
  }

  checkRequirementCoverage(context.requirements, cited, failures)
  checkProseCodes(context.families, failures)

  let pinned = 0
  for (const requirement of context.requirements.keys()) if (cited.has(requirement)) pinned += 1

  return {
    failures,
    ran,
    skipped,
    corpora,
    pinned,
    requirements: context.requirements.size,
  }
}
