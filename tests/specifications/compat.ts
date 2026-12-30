/** Historical acceptance, effective values and observable behavior under pinned context. */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative } from 'node:path'
import { runBehaviorCases } from '../../tools/src/conformance/behavior.ts'
import {
  type CaseIndexEntry,
  type CaseMetadata,
  familyKey,
  IMPLEMENTED_PHASES,
  loadContext,
  runCase,
} from '../../tools/src/conformance/conformance.ts'
import { RELAXED } from '../../tools/src/conformance/exemptions.ts'
import { listTreeFiles, readTreeAtRef } from '../../tools/src/lib/git.ts'
import {
  BEHAVIOR_FILE,
  CASE_DIAGNOSTICS_FILE,
  CASE_INDEX_FILE,
  CASE_METADATA_FILE,
  discoverFamilies,
  Failures,
  type Family,
  failCli,
  hasPart,
  isExampleFile,
  isObject,
  isRetiredMajor,
  type Json,
  LayoutError,
  REPO_ROOT,
  releaseDirPaths,
  requireTreeAtRef,
} from '../../tools/src/lib/layout.ts'
import {
  type RecordedRelease,
  readLedger,
  taggedEntries,
} from '../../tools/src/publication/ledger.ts'
import { parsePackTag, type Release } from '../../tools/src/publication/releases.ts'
import { parseDocumentBytes } from '../../tools/src/validation/document.ts'
import { compileFamily } from '../../tools/src/validation/validator.ts'

/**
 * What a report, and a relaxation, calls one release: its tag, which names the
 * specification, and for a part of a pack the specification after it, because
 * the tag is the same for all of them.
 */
export function releaseName(release: Release): string {
  return parsePackTag(release.tag) === null ? release.tag : `${release.tag} ${release.family}`
}

/**
 * Documents a release asserted were valid: its examples, and every conformance
 * case it declared `expected: "pass"`.
 *
 * Both are required at the tag. Reading an empty set there would replay nothing
 * and report the release as not having regressed, which is the one answer this
 * gate must never give by accident.
 */
function partFiles(
  repoRoot: string,
  { release, entry }: RecordedRelease,
  part: 'examples' | 'conformance',
): string[] {
  const path = releaseDirPaths(entry.path)[part]
  return hasPart(release.family, release.major, part)
    ? requireTreeAtRef(repoRoot, release.tag, path, `${release.family}/${release.major} ${part}`)
    : listTreeFiles(repoRoot, release.tag, path)
}

/**
 * Apply a declared relaxation to the reconstructed case, in the scratch corpus.
 *
 * Rewriting the historical `metadata.json` is the whole of it: the document,
 * its tree and every other fixture file stay as the tag wrote them.
 */
function relax(
  scratch: string,
  release: string,
  caseDir: string,
  metadata: CaseMetadata,
  relaxed: ReadonlyMap<string, string>,
): void {
  if (!relaxed.has(`${release}:${metadata.id}`)) return
  if (metadata.expected !== 'fail')
    throw new LayoutError(
      `${release} relaxes ${metadata.id}, which it did not reject. A relaxation only ` +
        'moves a verdict from fail to pass',
    )
  const dir = join(scratch, caseDir)
  writeFileSync(
    join(dir, CASE_METADATA_FILE),
    `${JSON.stringify({ ...metadata, expected: 'pass' }, null, 2)}\n`,
  )
  const diagnostics = join(dir, CASE_DIAGNOSTICS_FILE)
  if (existsSync(diagnostics)) rmSync(diagnostics)
}

/** A clause as cases cited it before docs/adr/0089 §1: a path to a spec.md at the tag. */
const PATH_CLAUSE = /^specifications\/([a-z][a-z0-9-]*)\/v\d+\/spec\.md#/

/**
 * Write a released case's older `clause` the way cases cite one now.
 *
 * Only a replay reads the older form. What the clause points at is the same,
 * and it decides no verdict. A case that cites one the new way is left alone.
 */
export function restateClause(metadata: CaseMetadata): CaseMetadata {
  if (metadata.clause === undefined || !PATH_CLAUSE.test(metadata.clause)) return metadata
  return { ...metadata, clause: metadata.clause.replace(PATH_CLAUSE, '$1#') }
}

/**
 * Every file of one part at the release's tag, with its bytes, read in one
 * batch: `partFiles` decides which files there must be, and this reads them.
 */
function partSnapshot(
  repoRoot: string,
  recorded: RecordedRelease,
  part: 'examples' | 'conformance',
): { readonly files: string[]; readonly bytes: ReadonlyMap<string, Buffer> } {
  const files = partFiles(repoRoot, recorded, part)
  const path = releaseDirPaths(recorded.entry.path)[part]
  return {
    files,
    bytes: files.length === 0 ? new Map() : readTreeAtRef(repoRoot, recorded.release.tag, path),
  }
}

/** Missing or malformed historical evidence cannot silently become zero checks. */
function requiredBlob(
  snapshot: ReadonlyMap<string, Buffer>,
  release: string,
  path: string,
): Buffer {
  const bytes = snapshot.get(path)
  if (bytes === undefined)
    throw new LayoutError(`${release} is missing historical evidence ${path}`)
  return bytes
}

/** What replaying one case, behavioural case or example said, whichever tag holds it. */
interface Verdict {
  readonly outcome: 'ran' | 'skipped' | 'failed'
  readonly failures: readonly string[]
  /** How many documents it counts as: one, or none for a behavioural case that failed. */
  readonly count: number
}

/**
 * One family's candidate, and every verdict it has given.
 *
 * Releases of a family carry mostly the same documents: a case written for
 * 2.0.0 is byte for byte in every release after it. The candidate is one
 * working tree, so the same bytes always get the same verdict, and each distinct
 * input is evaluated once and its verdict counted for every tag that holds it.
 * What identifies an input is everything its evaluation reads: each file's path
 * and bytes, and, for a case, its index entry and whether it is relaxed.
 */
export class Candidate {
  readonly #verdicts = new Map<string, Verdict>()
  #context: ReturnType<typeof loadContext> | null = null
  #validate: ReturnType<typeof compileFamily> | null = null

  constructor(
    readonly repoRoot: string,
    readonly family: Family,
  ) {}

  /** Distinct inputs evaluated so far. */
  get evaluated(): number {
    return this.#verdicts.size
  }

  context(failures: Failures): ReturnType<typeof loadContext> {
    this.#context ??= loadContext(this.repoRoot, failures)
    return this.#context
  }

  accepts(document: Json): boolean {
    this.#validate ??= compileFamily(this.family)
    return this.#validate(document) as boolean
  }

  verdict(input: readonly (string | Buffer)[], evaluate: () => Verdict): Verdict {
    const hash = createHash('sha256')
    // Each part's length first, so no two inputs run together into one.
    for (const part of input) hash.update(`${Buffer.byteLength(part)}:`).update(part)
    const key = hash.digest('hex')
    const known = this.#verdicts.get(key)
    if (known !== undefined) return known
    const verdict = evaluate()
    this.#verdicts.set(key, verdict)
    return verdict
  }
}

/** What replaying one release checked, and what it could not run here. */
export interface ReplayCount {
  /** Documents and cases replayed against the candidate. */
  readonly count: number
  /**
   * Cases in a phase this repository cannot run (admission needs a server).
   * The release's own conformance run never executed them either, so they are
   * counted and reported, never silently dropped and never a failure.
   */
  readonly unrunnable: number
}

/**
 * Reconstruct the release's own corpus, including item trees and binary parser
 * subjects. Evaluate it with candidate semantics and schemas. Never execute
 * historical tooling, and never substitute today's fixture contents.
 *
 * `relaxed` is the set of declared relaxations, keyed as `RELAXED` is. Only a
 * test passes another. `candidate` carries verdicts from one release of the
 * family to the next.
 */
export function replayRelease(
  repoRoot: string,
  family: Family,
  recorded: RecordedRelease,
  failures: Failures,
  relaxed: ReadonlyMap<string, string> = RELAXED,
  candidate: Candidate = new Candidate(repoRoot, family),
): ReplayCount {
  const { entry } = recorded
  const name = releaseName(recorded.release)
  const scratch = mkdtempSync(join(tmpdir(), 'musher-compat-'))
  let count = 0
  let unrunnable = 0
  try {
    const corpusPath = releaseDirPaths(entry.path).conformance
    const corpus = partSnapshot(repoRoot, recorded, 'conformance')
    // Each case's own files, by its directory; a case reads no others.
    const filesUnder = new Map<string, { readonly rel: string; readonly bytes: Buffer }[]>()
    for (const path of corpus.files) {
      const rel = relative(corpusPath, path)
      if (rel === '..' || rel.startsWith('../') || isAbsolute(rel))
        throw new LayoutError('historical fixture escapes corpus')
      const file = { rel, bytes: requiredBlob(corpus.bytes, name, path) }
      for (let dir = dirname(rel); dir !== '.'; dir = dirname(dir)) {
        const files = filesUnder.get(dir)
        if (files === undefined) filesUnder.set(dir, [file])
        else files.push(file)
      }
    }
    const write = (rel: string, bytes: Buffer): void => {
      const target = join(scratch, rel)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, bytes)
    }
    const index = JSON.parse(
      requiredBlob(corpus.bytes, name, `${corpusPath}/${CASE_INDEX_FILE}`).toString('utf8'),
    ) as Json
    if (!isObject(index) || !Array.isArray(index.cases))
      throw new LayoutError(`${name} has an invalid conformance index`)
    const context = candidate.context(failures)
    const historical = { ...family, conformanceDir: scratch }
    for (const raw of index.cases) {
      if (
        !isObject(raw) ||
        typeof raw.path !== 'string' ||
        typeof raw.id !== 'string' ||
        typeof raw.phase !== 'string'
      )
        throw new LayoutError(`${name} has an invalid case entry`)
      const { path: casePath } = raw
      if (casePath.split('/').some((p) => p === '..') || isAbsolute(casePath))
        throw new LayoutError('historical case escapes corpus')
      const files = filesUnder.get(join(casePath)) ?? []
      const metadata = JSON.parse(
        requiredBlob(
          corpus.bytes,
          name,
          `${corpusPath}/${join(casePath)}/${CASE_METADATA_FILE}`,
        ).toString('utf8'),
      ) as CaseMetadata
      const input = [
        'case',
        JSON.stringify(raw),
        String(relaxed.has(`${name}:${metadata.id}`)),
        ...files.flatMap((file) => [file.rel, file.bytes]),
      ]
      // Rejections also pin observable meaning; replay all implemented cases.
      const { outcome, failures: found } = candidate.verdict(input, () => {
        for (const file of files) write(file.rel, file.bytes)
        const restated = restateClause(metadata)
        if (restated !== metadata)
          write(join(casePath, CASE_METADATA_FILE), Buffer.from(JSON.stringify(restated)))
        relax(scratch, name, casePath, restated, relaxed)
        const own = new Failures()
        const outcome = runCase(
          context,
          historical,
          raw as unknown as CaseIndexEntry,
          own,
          new Set(),
          new Set(),
          () => {},
        )
        return { outcome, failures: own.messages, count: 1 }
      })
      for (const message of found) failures.add(`${name}: ${message}`)
      if (outcome !== 'skipped') count++
      else if (IMPLEMENTED_PHASES.has(metadata.phase))
        failures.add(`${name} historical obligation cannot be checked: ${metadata.id}`)
      else unrunnable++
    }
    const behaviorFile = corpus.bytes.get(`${corpusPath}/${BEHAVIOR_FILE}`)
    if (behaviorFile !== undefined) {
      const cases = JSON.parse(behaviorFile.toString('utf8')) as Json
      if (!Array.isArray(cases)) throw new LayoutError(`${name} has an invalid ${BEHAVIOR_FILE}`)
      // Each case is observed on its own, so one is its own input. That ids are
      // unique is the one thing the file says as a whole.
      const ids = cases.map((c) => (isObject(c) ? c.id : undefined))
      if (new Set(ids).size !== ids.length)
        failures.add(`${name} behavioural regression: ${BEHAVIOR_FILE} repeats a case id`)
      for (const behaviorCase of cases) {
        const alone = JSON.stringify([behaviorCase])
        const verdict = candidate.verdict(['behavior', alone], () => {
          write(BEHAVIOR_FILE, Buffer.from(alone))
          const { ran, failures: found } = runBehaviorCases(historical, () => {})
          return { outcome: found.length === 0 ? 'ran' : 'failed', failures: found, count: ran }
        })
        count += verdict.count
        for (const failure of verdict.failures)
          failures.add(`${name} behavioural regression: ${failure}`)
      }
    }
    if (family.role !== 'core') {
      const examples = partSnapshot(repoRoot, recorded, 'examples')
      for (const path of examples.files) {
        if (!isExampleFile(path)) continue
        const bytes = requiredBlob(examples.bytes, name, path)
        const { failures: found } = candidate.verdict(['example', bytes], () => {
          const parsed = parseDocumentBytes(bytes)
          const problem =
            'errors' in parsed
              ? ['parser rejects it']
              : candidate.accepts(parsed.value)
                ? []
                : ['schema rejects it']
          return { outcome: problem.length === 0 ? 'ran' : 'failed', failures: problem, count: 1 }
        })
        count++
        for (const problem of found)
          failures.add(`${name} accepted ${path}, but the candidate ${problem}`)
      }
    }
    return { count, unrunnable }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

/** A release to replay, or the reason it is not replayed. */
type Planned =
  | { readonly replay: true; readonly recorded: RecordedRelease; readonly family: Family }
  | { readonly replay: false; readonly note: string; readonly failure?: true }

/**
 * Decide, for every tagged release, whether it is replayed and against which family.
 *
 * A pack brings every specification, and most are what they were in the pack
 * before. Its tree is all a replay reads from the tag (`check:published` holds
 * the tag to it), so a tree already replayed gives the same verdicts, and is not
 * replayed again. A release with a relaxation always is, and never stands for
 * another, because a relaxation names one release.
 */
function plan(repoRoot: string, relaxed: ReadonlyMap<string, string> = RELAXED): Planned[] {
  const families = new Map(discoverFamilies(repoRoot).map((f) => [familyKey(f), f]))
  const relaxing = [...relaxed.keys()]
  const replayedTrees = new Map<string, string>()
  return taggedEntries(repoRoot, readLedger(repoRoot)).map((recorded): Planned => {
    const { release, entry } = recorded
    const name = releaseName(release)
    const key = `${release.family}/${release.major}`
    const family = families.get(key)
    // A retired major still has published versions, but no working tree to
    // replay them against; its releases are verified from their tags instead.
    // Any other major missing from the tree is a layout fault, never clean.
    if (family === undefined)
      return isRetiredMajor(release.family, release.major)
        ? {
            replay: false,
            note:
              `${name}: retired major: verified from tags by check:published and ` +
              'site:fetch, not replayed',
          }
        : {
            replay: false,
            failure: true,
            note:
              `${name}: no ${key} in the working tree, and ` +
              `${release.major} is not a retired major in tools/src/lib/layout.ts`,
          }
    if (!relaxing.some((relaxation) => relaxation.startsWith(`${name}:`))) {
      const contents = `${key} ${entry.path} ${entry.tree}`
      const same = replayedTrees.get(contents)
      if (same !== undefined)
        return { replay: false, note: `${name}: skipped, its files are those of ${same}` }
      replayedTrees.set(contents, name)
    }
    return { replay: true, recorded, family }
  })
}

/**
 * Replay every release against the working tree's schemas.
 *
 * Core's historical parser corpus is replayed as well. Context-dependent
 * observations come from the release's case trees and supplied context.
 */
export function replayAll(
  repoRoot: string,
  failures: Failures,
  relaxed: ReadonlyMap<string, string> = RELAXED,
): { replayed: number; checked: number } {
  let replayed = 0
  let checked = 0
  const candidates = new Map<Family, Candidate>()
  for (const planned of plan(repoRoot, relaxed)) {
    if (!planned.replay) {
      if (planned.failure) failures.add(planned.note)
      else console.log(`  · ${planned.note}`)
      continue
    }
    const { family, recorded } = planned
    const candidate = candidates.get(family) ?? new Candidate(repoRoot, family)
    candidates.set(family, candidate)
    const result = replayRelease(repoRoot, family, recorded, failures, relaxed, candidate)
    console.log(`  ✓ ${replayedLine(releaseName(recorded.release), result)}`)
    replayed += result.count
    checked += 1
  }
  return { replayed, checked }
}

/** The line `check:compat` prints for one replayed release. */
function replayedLine(name: string, result: ReplayCount): string {
  const line = `${name}: ${result.count} document(s) replayed`
  return result.unrunnable === 0
    ? line
    : `${line}; ${result.unrunnable} admission case(s) need a server and are not replayed`
}

/** What one release's replay reports back to the process that asked for it. */
interface Replayed extends ReplayCount {
  /** As `releaseName` gives it: the parts of a pack share a tag. */
  readonly name: string
  readonly failures: readonly string[]
  readonly layoutError?: string
}

const FAMILY_FLAG = '--family'
const ROOT_FLAG = '--root'

/** Replay one family version's releases in this process, printing a line of JSON for each. */
function replayFamily(repoRoot: string, key: string): void {
  const releases = plan(repoRoot).filter((p) => p.replay && familyKey(p.family) === key)
  let candidate: Candidate | null = null
  for (const planned of releases) {
    if (!planned.replay) continue
    const { family, recorded } = planned
    const name = releaseName(recorded.release)
    candidate ??= new Candidate(repoRoot, family)
    const failures = new Failures()
    let result: Replayed
    try {
      const replayed = replayRelease(repoRoot, family, recorded, failures, RELAXED, candidate)
      result = { name, ...replayed, failures: failures.messages }
    } catch (error) {
      if (!(error instanceof LayoutError)) throw error
      result = { name, count: 0, unrunnable: 0, failures: [], layoutError: error.message }
    }
    console.log(JSON.stringify(result))
  }
}

/** Replay one family version in a process of its own. */
function askFamily(repoRoot: string, key: string): Promise<Replayed[]> {
  return new Promise((done, fail) => {
    const child = spawn(
      process.execPath,
      [import.meta.path, ROOT_FLAG, repoRoot, FAMILY_FLAG, key],
      { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'inherit'] },
    )
    let output = ''
    child.stdout.setEncoding('utf8').on('data', (text: string) => {
      output += text
    })
    child.on('error', fail)
    child.on('close', (status) => {
      if (status !== 0) return fail(new Error(`${key}: replay exited ${status}`))
      try {
        done(
          output
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line) as Replayed),
        )
      } catch {
        fail(new Error(`${key}: replay printed no result: ${output.trim()}`))
      }
    })
  })
}

/**
 * Replay each family version in a process of its own, a core's worth at a time.
 *
 * One family's replay shares nothing with another's, and each is seconds of
 * synchronous validation, so separate processes are what let them use more than
 * one core. A family's releases stay together, because they share their
 * verdicts (`Candidate`). The result is the one `replayAll` gives, reported in
 * ledger order.
 */
export async function replayConcurrently(
  repoRoot: string,
  failures: Failures,
): Promise<{ replayed: number; checked: number }> {
  const planned = plan(repoRoot)
  const keys = [...new Set(planned.flatMap((p) => (p.replay ? [familyKey(p.family)] : [])))]
  const results = new Map<string, Replayed>()
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < keys.length)
      for (const result of await askFamily(repoRoot, keys[next++] as string))
        results.set(result.name, result)
  }
  const pool = Math.max(1, Math.min(availableParallelism(), keys.length))
  await Promise.all(Array.from({ length: pool }, worker))

  let replayed = 0
  let checked = 0
  for (const p of planned) {
    if (!p.replay) {
      if (p.failure) failures.add(p.note)
      else console.log(`  · ${p.note}`)
      continue
    }
    const name = releaseName(p.recorded.release)
    const result = results.get(name)
    if (result === undefined)
      throw new Error(`${name}: its family's replay reported nothing for it`)
    if (result.layoutError !== undefined) throw new LayoutError(result.layoutError)
    for (const message of result.failures) failures.add(message)
    console.log(`  ✓ ${replayedLine(name, result)}`)
    replayed += result.count
    checked += 1
  }
  return { replayed, checked }
}

async function main(): Promise<void> {
  const flag = process.argv.indexOf(FAMILY_FLAG)
  if (flag !== -1) {
    const root = process.argv.indexOf(ROOT_FLAG)
    replayFamily(
      root === -1 ? REPO_ROOT : String(process.argv[root + 1]),
      String(process.argv[flag + 1]),
    )
    return
  }
  const failures = new Failures()
  let result: { replayed: number; checked: number }
  try {
    result = await replayConcurrently(REPO_ROOT, failures)
  } catch (error) {
    // A release whose tag lacks a path the layout names: one line, not a trace.
    if (error instanceof LayoutError) failCli(error)
    throw error
  }
  const { replayed, checked } = result

  failures.report(
    checked === 0
      ? 'No release of an authored major to replay yet: the compatibility guarantee of each ' +
          'major starts at its first tag.'
      : `Replayed ${replayed} document(s) from ${checked} release(s); none regressed.`,
  )
}

if (import.meta.main) await main()
