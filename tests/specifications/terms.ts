/**
 * The term records are valid, and every identifier and defined term has one
 * (`task check:terms`). The rules are in tools/src/policy/terms.ts.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { Failures, TERMINOLOGY_FILE } from '../../tools/src/lib/layout.ts'
import { runTerms } from '../../tools/src/policy/terms.ts'

function main(): void {
  const report = runTerms()
  for (const warning of report.warnings) console.warn(`  ! ${warning}`)
  const failures = new Failures()
  for (const problem of report.records) failures.add(problem)
  for (const finding of report.findings) failures.add(finding)
  failures.report(
    `${TERMINOLOGY_FILE} is valid, and every identifier and defined term has a record.`,
  )
}

main()
