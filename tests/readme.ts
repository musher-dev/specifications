/**
 * Write the tables in tests/README.md from checks.ts (`task docs`).
 *
 * The README is written by hand but for what stands between the two markers.
 * checks.test.ts fails when the committed tables differ from fresh ones.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHECKS, GROUPS, type Group, OTHER_CHECKS } from './checks.ts'

export const README = join(import.meta.dir, 'README.md')
const START = '<!-- checks:start -->'
const END = '<!-- checks:end -->'

function tables(): string {
  const groups = (Object.keys(GROUPS) as Group[]).flatMap((group) =>
    CHECKS.filter((check) => check.group === group).map(
      (check) => `| \`${check.task}\` | \`${GROUPS[group]}\` | ${check.proves} |`,
    ),
  )
  return [
    '| Check | Group, by its task | What a pass proves |',
    '| --- | --- | --- |',
    ...groups,
    '',
    'These need more than a working tree, so `task check` leaves them out:',
    '',
    '| Check | When it runs | What a pass proves |',
    '| --- | --- | --- |',
    ...OTHER_CHECKS.map((check) => `| \`${check.task}\` | ${check.when} | ${check.proves} |`),
  ].join('\n')
}

/** The README with its tables written afresh. */
export function render(current: string): string {
  const start = current.indexOf(START)
  const end = current.indexOf(END)
  if (start === -1 || end < start) throw new Error(`tests/README.md lacks ${START} and ${END}`)
  return `${current.slice(0, start + START.length)}\n\n${tables()}\n\n${current.slice(end)}`
}

if (import.meta.main) {
  writeFileSync(README, render(readFileSync(README, 'utf8')))
  console.log('Wrote tests/README.md')
}
