/** Historical acceptance, effective values and observable behavior under pinned context. */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative } from 'node:path'
import { runBehaviorCases } from '../conformance/behavior.ts'
import {
  type CaseIndexEntry,
  type CaseMetadata,
  IMPLEMENTED_PHASES,
  loadContext,
  runCase,
} from '../conformance/conformance.ts'
import { listTreeFiles, readTreeAtRef } from '../lib/git.ts'
import {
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
} from '../lib/layout.ts'
import { parseDocumentBytes } from '../validation/document.ts'
import { compileFamily } from '../validation/validator.ts'
import { type RecordedRelease, readLedger, taggedEntries } from './ledger.ts'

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
 * Released cases a later release deliberately stopped rejecting, and why.
 *
 * This gate replays a release's rejections as well as its acceptances, because
 * a rejection pins observable meaning too. That is the right default and it is
 * stricter than the guarantee it enforces: core v2 §3 forbids validation
 * becoming *stricter* within a major, and says nothing against a relaxation. So
 * a release that deliberately stops rejecting a document has to say so here,
 * keyed `<tag>:<case id>`, in a diff a reviewer sees. It takes the same shape,
 * and for the same reason, as `UNPINNED` and `UNCOVERED` in the conformance
 * runner.
 *
 * An entry moves one historical verdict from `fail` to `pass` and nothing else.
 * The released document is still replayed, byte for byte, through today's
 * pipeline; only the verdict it is measured against moves. An entry whose
 * historical case did not reject is refused, because a `pass` to `fail` waiver
 * would hide the one thing this gate exists to catch. An entry whose case still
 * rejects is refused as well, by `runCase` reporting a pass that failed, so a
 * relaxation cannot outlive the release that needed it.
 *
 * Every entry it held for a v1 release went with v1's retirement, because a
 * retired major is never replayed.
 */
const RELAXED: ReadonlyMap<string, string> = new Map<string, string>([
  [
    'agent/v2.0.0:structural-005-profile-without-title',
    'agent 2.1.0 makes profile.title optional: an agent that works for one person need not have a job title (docs/adr/0068).',
  ],
  [
    'desk/v2.0.0:structural-015-access-requirement-without-needs',
    'an access requirement may name no permission, and say what it needs in plain words (ADR 0078 §3)',
  ],
  [
    'desk/v2.0.1:structural-015-access-requirement-without-needs',
    'an access requirement may name no permission, and say what it needs in plain words (ADR 0078 §3)',
  ],
  [
    'desk/v2.0.2:structural-015-access-requirement-without-needs',
    'an access requirement may name no permission, and say what it needs in plain words (ADR 0078 §3)',
  ],
  [
    'desk/v2.1.0:structural-015-access-requirement-without-needs',
    'an access requirement may name no permission, and say what it needs in plain words (ADR 0078 §3)',
  ],
])

/**
 * Apply a declared relaxation to the reconstructed case, in the scratch corpus.
 *
 * Rewriting the historical `metadata.json` is the whole of it: the document,
 * its tree and every other fixture file stay as the tag wrote them.
 */
function relax(
  scratch: string,
  tag: string,
  caseDir: string,
  metadata: CaseMetadata,
  relaxed: ReadonlyMap<string, string>,
): void {
  if (!relaxed.has(`${tag}:${metadata.id}`)) return
  if (metadata.expected !== 'fail')
    throw new LayoutError(
      `${tag} relaxes ${metadata.id}, which it did not reject. A relaxation only ` +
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
function requiredBlob(snapshot: ReadonlyMap<string, Buffer>, tag: string, path: string): Buffer {
  const bytes = snapshot.get(path)
  if (bytes === undefined) throw new LayoutError(`${tag} is missing historical evidence ${path}`)
  return bytes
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
 * test passes another.
 */
export function replayRelease(
  repoRoot: string,
  family: Family,
  recorded: RecordedRelease,
  failures: Failures,
  relaxed: ReadonlyMap<string, string> = RELAXED,
): ReplayCount {
  const { release, entry } = recorded
  const scratch = mkdtempSync(join(tmpdir(), 'musher-compat-'))
  let count = 0
  let unrunnable = 0
  try {
    const corpusPath = releaseDirPaths(entry.path).conformance
    const corpus = partSnapshot(repoRoot, recorded, 'conformance')
    for (const path of corpus.files) {
      const rel = relative(corpusPath, path)
      if (rel === '..' || rel.startsWith('../') || isAbsolute(rel))
        throw new LayoutError('historical fixture escapes corpus')
      const target = join(scratch, rel)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, requiredBlob(corpus.bytes, release.tag, path))
    }
    const index = JSON.parse(
      requiredBlob(corpus.bytes, release.tag, `${corpusPath}/${CASE_INDEX_FILE}`).toString('utf8'),
    ) as Json
    if (!isObject(index) || !Array.isArray(index.cases))
      throw new LayoutError(`${release.tag} has an invalid conformance index`)
    const context = loadContext(repoRoot, failures)
    const candidate = { ...family, conformanceDir: scratch }
    for (const raw of index.cases) {
      if (
        !isObject(raw) ||
        typeof raw.path !== 'string' ||
        typeof raw.id !== 'string' ||
        typeof raw.phase !== 'string'
      )
        throw new LayoutError(`${release.tag} has an invalid case entry`)
      if (raw.path.split('/').some((p) => p === '..') || isAbsolute(raw.path))
        throw new LayoutError('historical case escapes corpus')
      const metadata = JSON.parse(
        readFileSync(join(scratch, raw.path, CASE_METADATA_FILE), 'utf8'),
      ) as CaseMetadata
      relax(scratch, release.tag, raw.path, metadata, relaxed)
      // Rejections also pin observable meaning; replay all implemented cases.
      const outcome = runCase(
        context,
        candidate,
        raw as unknown as CaseIndexEntry,
        failures,
        new Set(),
        new Set(),
        () => {},
      )
      if (outcome !== 'skipped') count++
      else if (IMPLEMENTED_PHASES.has(metadata.phase))
        failures.add(`${release.tag} historical obligation cannot be checked: ${metadata.id}`)
      else unrunnable++
    }
    const behavior = runBehaviorCases(candidate, () => {})
    count += behavior.ran
    for (const failure of behavior.failures)
      failures.add(`${release.tag} behavioural regression: ${failure}`)
    if (family.role !== 'core') {
      const validate = compileFamily(family)
      const examples = partSnapshot(repoRoot, recorded, 'examples')
      for (const path of examples.files) {
        if (!isExampleFile(path)) continue
        const parsed = parseDocumentBytes(requiredBlob(examples.bytes, release.tag, path))
        count++
        if ('errors' in parsed)
          failures.add(`${release.tag} accepted ${path}, but the candidate parser rejects it`)
        else if (!validate(parsed.value))
          failures.add(`${release.tag} accepted ${path}, but the candidate schema rejects it`)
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

/** Decide, for every tagged release, whether it is replayed and against which family. */
function plan(repoRoot: string): Planned[] {
  const families = new Map(discoverFamilies(repoRoot).map((f) => [`${f.name}/${f.major}`, f]))
  return taggedEntries(repoRoot, readLedger(repoRoot)).map((recorded): Planned => {
    const { release } = recorded
    const family = families.get(`${release.family}/${release.major}`)
    // A retired major still has published versions, but no working tree to
    // replay them against; its releases are verified from their tags instead.
    // Any other major missing from the tree is a layout fault, never clean.
    if (family === undefined)
      return isRetiredMajor(release.family, release.major)
        ? {
            replay: false,
            note:
              `${release.tag}: retired major: verified from tags by check:published and ` +
              'site:fetch, not replayed',
          }
        : {
            replay: false,
            failure: true,
            note:
              `${release.tag}: no ${release.family}/${release.major} in the working tree, and ` +
              `${release.major} is not a retired major in tools/src/lib/layout.ts`,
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
): { replayed: number; checked: number } {
  let replayed = 0
  let checked = 0
  for (const planned of plan(repoRoot)) {
    if (!planned.replay) {
      if (planned.failure) failures.add(planned.note)
      else console.log(`  · ${planned.note}`)
      continue
    }
    const result = replayRelease(repoRoot, planned.family, planned.recorded, failures)
    console.log(`  ✓ ${replayedLine(planned.recorded.release.tag, result)}`)
    replayed += result.count
    checked += 1
  }
  return { replayed, checked }
}

/** The line `check:compat` prints for one replayed release. */
function replayedLine(tag: string, result: ReplayCount): string {
  const line = `${tag}: ${result.count} document(s) replayed`
  return result.unrunnable === 0
    ? line
    : `${line}; ${result.unrunnable} admission case(s) need a server and are not replayed`
}

/** What one release's replay reports back to the process that asked for it. */
interface Replayed extends ReplayCount {
  readonly failures: readonly string[]
  readonly layoutError?: string
}

const RELEASE_FLAG = '--release'
const ROOT_FLAG = '--root'

/** Replay one release in this process and print its result as one line of JSON. */
function replayOne(repoRoot: string, tag: string): void {
  const planned = plan(repoRoot).find((p) => p.replay && p.recorded.release.tag === tag)
  if (planned === undefined || !planned.replay) throw new Error(`${tag} is not a replayed release`)
  const failures = new Failures()
  let result: Replayed
  try {
    const replayed = replayRelease(repoRoot, planned.family, planned.recorded, failures)
    result = { ...replayed, failures: failures.messages }
  } catch (error) {
    if (!(error instanceof LayoutError)) throw error
    result = { count: 0, unrunnable: 0, failures: [], layoutError: error.message }
  }
  console.log(JSON.stringify(result))
}

/**
 * Replay each release in a process of its own, a core's worth at a time.
 *
 * A release's replay rebuilds its corpus in a scratch directory and shares
 * nothing with another's, and each one is minutes of synchronous validation,
 * so separate processes are what let them use more than one core. The result
 * is the one `replayAll` gives, reported in ledger order.
 */
export async function replayConcurrently(
  repoRoot: string,
  failures: Failures,
): Promise<{ replayed: number; checked: number }> {
  const planned = plan(repoRoot)
  const replays = planned.flatMap((p) => (p.replay ? [p.recorded.release.tag] : []))
  const results = new Map<string, Replayed>()
  const ask = (tag: string): Promise<Replayed> =>
    new Promise((done, fail) => {
      const child = spawn(
        process.execPath,
        [import.meta.path, ROOT_FLAG, repoRoot, RELEASE_FLAG, tag],
        {
          cwd: process.cwd(),
          stdio: ['ignore', 'pipe', 'inherit'],
        },
      )
      let output = ''
      child.stdout.setEncoding('utf8').on('data', (text: string) => {
        output += text
      })
      child.on('error', fail)
      child.on('close', (status) => {
        const line = output.trim().split('\n').pop() ?? ''
        if (status !== 0) return fail(new Error(`${tag}: replay exited ${status}`))
        try {
          done(JSON.parse(line) as Replayed)
        } catch {
          fail(new Error(`${tag}: replay printed no result: ${output.trim()}`))
        }
      })
    })
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < replays.length) {
      const tag = replays[next++] as string
      results.set(tag, await ask(tag))
    }
  }
  const pool = Math.max(1, Math.min(availableParallelism(), replays.length))
  await Promise.all(Array.from({ length: pool }, worker))

  let replayed = 0
  let checked = 0
  for (const p of planned) {
    if (!p.replay) {
      if (p.failure) failures.add(p.note)
      else console.log(`  · ${p.note}`)
      continue
    }
    const tag = p.recorded.release.tag
    const result = results.get(tag) as Replayed
    if (result.layoutError !== undefined) throw new LayoutError(result.layoutError)
    for (const message of result.failures) failures.add(message)
    console.log(`  ✓ ${replayedLine(tag, result)}`)
    replayed += result.count
    checked += 1
  }
  return { replayed, checked }
}

async function main(): Promise<void> {
  const flag = process.argv.indexOf(RELEASE_FLAG)
  if (flag !== -1) {
    const root = process.argv.indexOf(ROOT_FLAG)
    replayOne(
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
