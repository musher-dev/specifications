/**
 * Run a group of checks at once, and say what each one cost.
 *
 *   bun run tests/run.ts all | <group>...
 *
 * Each check is its own `task check:<name>`, so a failure reproduces with that
 * command. All of them start together: none depends on another's result, a
 * failing one does not stop the others, and the run fails once all have
 * reported. Each one's output is held and printed in one block.
 *
 * The times go to the terminal, slowest first, to the step summary in a
 * workflow, and as JSON to .cache/checks/, for a workflow to upload. They
 * overlap, so they add up to more than the run took: each is how long that
 * check held the run open.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CHECKS, type Check, GROUPS, type Group } from './checks.ts'

const ROOT = resolve(import.meta.dir, '..')

export interface Result {
  readonly task: string
  readonly passed: boolean
  readonly ms: number
}

/** The checks the arguments name, or an error saying what they may be. */
export function select(args: readonly string[]): readonly Check[] {
  if (args.length === 1 && args[0] === 'all') return CHECKS
  const unknown = args.filter((arg) => !Object.hasOwn(GROUPS, arg))
  if (args.length === 0 || unknown.length > 0)
    throw new Error(`usage: tests/run.ts all | ${Object.keys(GROUPS).join(' | ')} ...`)
  return CHECKS.filter((check) => args.includes(check.group as Group))
}

/** Run one task to its end, then print all it said. */
function runTask(task: string): Promise<Result> {
  return new Promise((done) => {
    const start = performance.now()
    const output: Buffer[] = []
    const finish = (passed: boolean): void => {
      process.stdout.write(Buffer.concat(output))
      done({ task, passed, ms: Math.round(performance.now() - start) })
    }
    const child = spawn('task', [task], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.on('data', (chunk: Buffer) => output.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => output.push(chunk))
    child.on('error', (error) => {
      output.push(Buffer.from(`${task} could not be started: ${error.message}\n`))
      finish(false)
    })
    // `error` and `close` can both arrive; a promise keeps the first answer.
    child.on('close', (status) => finish(status === 0))
  })
}

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`
const slowestFirst = (results: readonly Result[]): Result[] =>
  [...results].sort((a, b) => b.ms - a.ms)

export function terminalTable(results: readonly Result[]): string {
  const width = Math.max(...results.map((r) => r.task.length))
  return slowestFirst(results)
    .map((r) => `${r.passed ? '✓' : '✗'} ${r.task.padEnd(width)} ${seconds(r.ms).padStart(8)}`)
    .join('\n')
}

export function markdownTable(name: string, results: readonly Result[], wallMs: number): string {
  const rows = slowestFirst(results).map(
    (r) => `| \`${r.task}\` | ${r.passed ? 'passed' : '**failed**'} | ${seconds(r.ms)} |`,
  )
  return [
    `### Checks: ${name}, ${seconds(wallMs)}`,
    '',
    '| Check | Result | Time |',
    '| --- | --- | ---: |',
    ...rows,
    '',
  ].join('\n')
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const checks = select(args)
  const name = args.join('+')
  const startedAt = new Date().toISOString()
  const start = performance.now()
  const results = await Promise.all(checks.map((check) => runTask(check.task)))
  const wallMs = Math.round(performance.now() - start)

  console.log(`\n${terminalTable(results)}\n`)
  const summary = process.env.GITHUB_STEP_SUMMARY
  if (summary) appendFileSync(summary, `${markdownTable(name, results, wallMs)}\n`)
  const records = join(ROOT, '.cache', 'checks')
  mkdirSync(records, { recursive: true })
  const record = { schema_version: 1, run: name, started_at: startedAt, wall_ms: wallMs, results }
  writeFileSync(join(records, `${name}.json`), `${JSON.stringify(record, null, 2)}\n`)

  const failed = results.filter((r) => !r.passed).map((r) => r.task)
  if (failed.length > 0) {
    console.error(`${failed.length} of ${results.length} checks failed: ${failed.join(', ')}`)
    process.exit(1)
  }
  console.log(`${results.length} checks passed in ${seconds(wallMs)}.`)
}

if (import.meta.main) {
  try {
    await main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(2)
  }
}
