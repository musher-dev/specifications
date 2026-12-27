import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHECKS, GROUPS, OTHER_CHECKS } from './checks.ts'
import { README, render } from './readme.ts'
import { markdownTable, select, terminalTable } from './run.ts'

interface Task {
  readonly cmds?: readonly unknown[]
  readonly deps?: readonly unknown[]
  readonly interactive?: boolean
}

const ROOT = join(import.meta.dir, '..')
const tasks = (file: string): Record<string, Task> =>
  (Bun.YAML.parse(readFileSync(join(ROOT, file), 'utf8')) as { tasks: Record<string, Task> }).tasks

describe('the list', () => {
  const listed = [...CHECKS, ...OTHER_CHECKS].map((check) => check.task as string)

  test('names every check: task once, and none that does not exist', () => {
    const defined = Object.keys(tasks('taskfiles/check.Taskfile.yml'))
    expect(listed.toSorted()).toEqual(defined.toSorted())
  })

  test('is what every aggregate runs, naming no check itself', () => {
    const all = {
      ...tasks('Taskfile.yml'),
      ...tasks('taskfiles/ci.Taskfile.yml'),
      ...tasks('taskfiles/contracts.Taskfile.yml'),
    }
    const aggregates: Record<string, string> = { check: 'all' }
    for (const [group, task] of Object.entries(GROUPS))
      if (!listed.includes(task)) aggregates[task] = group
    for (const [task, group] of Object.entries(aggregates)) {
      expect(all[task]?.deps, task).toBeUndefined()
      expect(all[task]?.interactive, task).toBe(true)
      expect(all[task]?.cmds, task).toEqual([`bun run tests/run.ts ${group}`])
    }
  })

  test('has a check in every group, and a group whose task is a check has only that one', () => {
    for (const [group, task] of Object.entries(GROUPS)) {
      const members = CHECKS.filter((check) => check.group === group).map((check) => check.task)
      expect(members.length, group).toBeGreaterThan(0)
      if (listed.includes(task)) expect(members as string[]).toEqual([task])
    }
  })

  test('is all run by the Validate workflow, group by group', () => {
    const workflow = readFileSync(join(ROOT, '.github/workflows/validate.yml'), 'utf8')
    const run = [...workflow.matchAll(/^\s+(?:run: )?task (.+)$/gm)].flatMap(([, line]) =>
      (line as string).split(' '),
    )
    for (const task of Object.values(GROUPS)) expect(run).toContain(task)
  })

  test('is what tests/README.md shows', () => {
    const current = readFileSync(README, 'utf8')
    expect(render(current) === current, 'stale: run `task docs` and commit the result').toBe(true)
  })
})

describe('the runner', () => {
  test('selects every check, or the groups it is given', () => {
    expect(select(['all'])).toEqual(CHECKS)
    expect(select(['breaking']).map((check) => check.task)).toEqual([
      'check:compat',
      'check:compat:registry',
    ])
    for (const args of [[], ['nope'], ['lint', 'nope'], ['all', 'lint'], ['toString']])
      expect(() => select(args)).toThrow('usage:')
  })

  const results = [
    { task: 'check:a', passed: true, ms: 1200 },
    { task: 'check:long', passed: false, ms: 34_560 },
  ]

  test('prints each time, slowest first, and marks a failure', () => {
    expect(terminalTable(results)).toBe('✗ check:long   34.6 s\n✓ check:a       1.2 s')
    expect(markdownTable('lint', results, 35_000)).toContain(
      '### Checks: lint, 35.0 s\n\n| Check | Result | Time |\n| --- | --- | ---: |\n' +
        '| `check:long` | **failed** | 34.6 s |\n| `check:a` | passed | 1.2 s |',
    )
  })
})
