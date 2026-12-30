import { afterEach, describe, expect, test } from 'bun:test'
import { CORE_FAMILY, familyPaths } from '../lib/layout.ts'
import { FixtureRepo } from '../testing/fixture.ts'
import { dependencyOutputs } from './dependencies.ts'

const CORE = familyPaths(CORE_FAMILY, 'v1')
const COMPONENT = familyPaths('component', 'v1')
const BLUEPRINT = familyPaths('blueprint', 'v1')

let repo: FixtureRepo | null = null

afterEach(() => {
  repo?.cleanup()
  repo = null
})

/** `family`'s specification, whose §2 depends on core and on each of `on`, at v1. */
function prose(fx: FixtureRepo, family: string, on: readonly string[]): string {
  const rows = on.map((name) => `| [${name}](../../${name}/v1/spec.md) | v1 |\n`)
  return `${fx.kindSpec(family).trimEnd()}\n${rows.join('')}`
}

/** Core, component on core, and blueprint on core and component. */
function family(componentOn: readonly string[] = []): FixtureRepo {
  const fx = new FixtureRepo()
  repo = fx
  fx.writeCoreSkeleton()
  fx.writeSpec('component', 'v1', prose(fx, 'component', componentOn))
  fx.writeSpec('blueprint', 'v1', prose(fx, 'blueprint', ['component']))
  return fx
}

function write(fx: FixtureRepo): Record<string, string> {
  const written: Record<string, string> = {}
  for (const [path, build] of dependencyOutputs(fx.root)) {
    written[path] = build()
    fx.writeFile(path, written[path])
  }
  return written
}

describe('dependencyOutputs', () => {
  test('writes one file for each kind family, a dependency before its dependents', () => {
    const paths = Object.keys(write(family()))
    expect(paths).toEqual([COMPONENT.dependencies, BLUEPRINT.dependencies])
  })

  test('names each dependency the specification declares', () => {
    const written = write(family())
    const of = (path: string): string[] => Object.keys(JSON.parse(written[path] as string))
    expect(of(COMPONENT.dependencies)).toEqual(['core/v1'])
    expect(of(BLUEPRINT.dependencies)).toEqual(['component/v1', 'core/v1'])
  })

  test('a change to core changes every family that depends on it', () => {
    const fx = family()
    const before = write(fx)
    fx.writeSpec('core', 'v1', '## <a id="scope"></a>1. Core scope, amended\n')
    const after = write(fx)
    for (const path of [COMPONENT.dependencies, BLUEPRINT.dependencies])
      expect(after[path]).not.toBe(before[path] as string)
  })

  test('a change reaches a family through the ones between', () => {
    const fx = family()
    const before = write(fx)
    fx.writeSpec('core', 'v1', '## <a id="scope"></a>1. Core scope, amended\n')
    const component = (files: Record<string, string>): string =>
      JSON.parse(files[BLUEPRINT.dependencies] as string)['component/v1']
    // Of component, only its dependencies.json changed.
    expect(component(write(fx))).not.toBe(component(before))
  })

  test('a change to a family leaves the ones it depends on alone', () => {
    const fx = family()
    const before = write(fx)
    fx.writeSpec('blueprint', 'v1', `${prose(fx, 'blueprint', ['component'])}\nMore.\n`)
    expect(write(fx)).toEqual(before)
  })

  test("a release's changelog changes nothing", () => {
    const fx = family()
    const before = write(fx)
    fx.writeFile(CORE.changelog, '# Changelog\n\n## 1.1.0\n')
    fx.writeFile(COMPONENT.changelog, '# Changelog\n\n## 1.0.1\n')
    expect(write(fx)).toEqual(before)
  })

  test('is settled after one pass', () => {
    const fx = family()
    expect(write(fx)).toEqual(write(fx))
  })

  test('specifications that depend on each other are refused by name', () => {
    const fx = family(['blueprint'])
    expect(() => dependencyOutputs(fx.root)).toThrow('blueprint → component → blueprint')
  })
})
