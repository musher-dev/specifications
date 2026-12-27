/**
 * The decision records keep their numbering, headers and relations, and an
 * accepted one is not rewritten (`task check:adr`). The rules are in
 * tools/src/policy/adr.ts.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { ADR_DIR, Failures, REPO_ROOT } from '../../tools/src/lib/layout.ts'
import { adrViolations, resolveBaseRef } from '../../tools/src/policy/adr.ts'

function main(): void {
  const baseRef = resolveBaseRef()
  if (baseRef === null) {
    console.log('BASE_REF not set and origin/main absent; skipping ADR-04.')
  }
  const failures = new Failures()
  for (const problem of adrViolations(REPO_ROOT, baseRef)) failures.add(problem)
  failures.report(
    baseRef === null
      ? `${ADR_DIR}/ is intact (ADR-01..ADR-03).`
      : `${ADR_DIR}/ is intact against ${baseRef} (ADR-01..ADR-04).`,
  )
}

main()
