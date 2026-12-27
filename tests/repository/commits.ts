/**
 * Every copy of the commit vocabulary agrees with the one committed reads
 * (`task check:commits`). The comparison is in tools/src/policy/commits.ts.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { Failures, REPO_ROOT } from '../../tools/src/lib/layout.ts'
import { checkCopies } from '../../tools/src/policy/commits.ts'

function main(): void {
  const failures = new Failures()
  const summary = checkCopies(REPO_ROOT, failures)
  failures.report(summary)
}

main()
