/**
 * Fixture histories built once per test file and copied per test.
 *
 * Releasing through the `Pipeline` runs the tooling against git: recording,
 * tagging, staging and fetching one release spawns dozens of git processes,
 * and most publication tests start from the same one or two releases. A
 * template runs that history once, the first time a test in the file asks for
 * it, and every test gets `Pipeline.copy()` of it: a fresh directory holding
 * the repository, its working tree and its asset cache, and its own copy of
 * the published releases. Nothing is shared, so a test may commit, tag, move a
 * tag or rewrite the cache as freely as on a fixture it built itself.
 *
 * A template is only a shortcut for the steps a test would otherwise take
 * first. Use one only where those steps are exactly what the test did: the
 * same releases, in the same order, before the test writes anything.
 */
import { afterAll } from 'bun:test'
import { FixtureRepo } from './fixture.ts'
import { Pipeline } from './pipeline.ts'

/**
 * A function returning a fresh copy of the history `build` makes on a new
 * `Pipeline`. Call it at a test file's top level: the template is removed once
 * the file's tests have run.
 */
export function pipelineTemplate(
  build: (p: Pipeline) => void | Promise<void>,
): () => Promise<Pipeline> {
  let template: Pipeline | null = null
  afterAll(() => {
    template?.fx.cleanup()
    template = null
  })
  return async () => {
    if (template === null) {
      const p = new Pipeline(new FixtureRepo())
      try {
        await build(p)
      } catch (error) {
        p.fx.cleanup()
        throw error
      }
      template = p
    }
    return template.copy()
  }
}

/** Core 1.0.0 released and published: what `releaseKind` does first on a new fixture. */
export function releaseCore(p: Pipeline): void {
  p.releaseCore('1.0.0')
}

/**
 * Component 1.0.0 released after core 1.0.0 and published, not fetched:
 * `releaseKind('component', 'v1', '1.0.0', bundleDoc('component', 'v1'))` on a
 * new fixture.
 */
export function releaseComponent(p: Pipeline): void {
  p.releaseKind('component', 'v1', '1.0.0', p.fx.bundleDoc('component', 'v1'))
}
