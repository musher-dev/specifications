import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { discoverKinds, isObject, sourceModules } from '../lib/layout.ts'

/** The `$defs` entry of that name in a family's schema source. */
function definition(name: string, key: string): Record<string, unknown> {
  const family = discoverKinds().find(
    (candidate) => candidate.name === name && candidate.major === 'v2',
  )
  for (const module of family ? sourceModules(family) : []) {
    const { $defs } = JSON.parse(readFileSync(module, 'utf8'))
    if (isObject($defs) && isObject($defs[key])) return $defs[key]
  }
  throw new Error(`${name} defines no ${key}`)
}

const TAG = '(?::[A-Za-z0-9_][A-Za-z0-9._-]{0,127})?'
const DIGEST = '(?:@sha256:[0-9a-f]{64})?'

describe('project image repositories (PROJ-IMG-001)', () => {
  const reference = definition('component', 'ComponentImageReference')
  const repository = definition('project', 'ProjectImageRepository')

  // PROJ-IMG-001 defines a repository as the name of a component image
  // reference. A schema cannot say so, so this holds the two patterns together.
  test('take the component grammar without its tag and digest', () => {
    expect(repository.pattern).toBe(`${reference.pattern}`.replace(`${TAG}${DIGEST}$`, '$'))
    expect(repository.pattern).not.toBe(reference.pattern)
    expect(repository.maxLength).toBe(reference.maxLength)
  })
})
