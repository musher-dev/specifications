/**
 * Every conformance case produces its declared outcome (`task
 * check:conformance`). The runner is tools/src/conformance/conformance.ts.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */
import { SUITES, type Suite } from '../../tools/src/conformance/behavior.ts'
import {
  IMPLEMENTED_PHASES,
  runConformance,
  scopeFor,
} from '../../tools/src/conformance/conformance.ts'

function main(): void {
  const result = runConformance()
  const suffix = result.skipped > 0 ? ` (${result.skipped} skipped)` : ''
  const scope = scopeFor(IMPLEMENTED_PHASES, new Set(Object.keys(SUITES) as Suite[])) ?? 'none'
  const corpora = [...result.corpora].map(([key, count]) => `${key} ${count}`).join(', ')
  result.failures.report(
    result.ran === 0
      ? `No conformance cases executed${suffix}.`
      : `${result.ran} conformance case(s) passed${suffix}; scope: ${scope}; ` +
          `${result.pinned}/${result.requirements} requirement(s) pinned. Cases per corpus: ${corpora}.`,
  )
}

main()
