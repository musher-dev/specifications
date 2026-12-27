/**
 * Every source module is valid JSON Schema 2020-12 and keeps the repository's
 * naming (`task check:schema`). The rules are in tools/src/schema/lint.ts.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { Failures, REPO_ROOT } from '../../tools/src/lib/layout.ts'
import { lintFamilies } from '../../tools/src/schema/lint.ts'

function main(): void {
  const failures = new Failures()
  const { moduleCount, familyCount } = lintFamilies(REPO_ROOT, failures)
  if (moduleCount === 0 && failures.count === 0) {
    console.log('No schema modules authored yet, so nothing to lint.')
    return
  }
  failures.report(`Linted ${moduleCount} schema module(s) across ${familyCount} family tree(s).`)
}

main()
