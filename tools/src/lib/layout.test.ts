/**
 * The layout module is the only place a repository path is spelled.
 *
 * The guard below is what keeps it that way. A path written out in a tool is
 * a path the next layout change misses, and a missed path at a released tag
 * reads as nothing rather than failing.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { FixtureRepo } from '../testing/fixture.ts'
import {
  CORE_FAMILY,
  conformanceLink,
  discoverFamilies,
  discoverKinds,
  familyPaths,
  hasPart,
  inRepo,
  isRetiredMajor,
  LayoutError,
  LEDGER_FILE,
  PART_SINCE,
  parseManifestKey,
  parseSpecPath,
  REPO_ROOT,
  RETIRED_MAJORS,
  releasedPartFiles,
  releasedSpec,
  requireAtRef,
  requireFileAtRef,
  requireTreeAtRef,
} from './layout.ts'

const SOURCE_ROOT = join(REPO_ROOT, 'tools', 'src')
const TESTS_ROOT = join(REPO_ROOT, 'tests')

/** Files allowed to spell a repository path: this module, its test, and fixtures. */
const EXEMPT_FILES = new Set(['lib/layout.ts', 'lib/layout.test.ts'])
const EXEMPT_DIRS = ['testing/']

/** A quoted string that begins with a top-level repository directory. */
const PATH_LITERAL = /['"`](specifications|conformance)\//
/** A path assembled from segments instead: `join(dir, 'schemas', 'dist')`. */
const PATH_SEGMENTS = /['"`]schemas['"`]\s*,\s*['"`](dist|src)['"`]/
/** A dot directory as the first of several segments: `join(root, '.github', 'CODEOWNERS')`. */
const DOT_DIRECTORY_SEGMENT = /['"`]\.(github|config)['"`]\s*,/

/** Whether a line of code spells a repository path. */
function spellsPath(line: string): boolean {
  return PATH_LITERAL.test(line) || PATH_SEGMENTS.test(line) || DOT_DIRECTORY_SEGMENT.test(line)
}

function typescriptFiles(dir: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir).sort()) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) found.push(...typescriptFiles(path))
    else if (entry.endsWith('.ts')) found.push(path)
  }
  return found
}

/** Every line outside a comment that spells a repository path, as `file:line: text`. */
function pathLiterals(): { scanned: number; offenders: string[] } {
  const offenders: string[] = []
  let scanned = 0
  for (const file of [...typescriptFiles(SOURCE_ROOT), ...typescriptFiles(TESTS_ROOT)]) {
    const rel = relative(SOURCE_ROOT, file).split(sep).join('/')
    if (EXEMPT_FILES.has(rel) || EXEMPT_DIRS.some((dir) => rel.startsWith(dir))) continue
    scanned += 1
    for (const [index, line] of readFileSync(file, 'utf8').split('\n').entries()) {
      const code = line.trimStart()
      // Prose may name a path; only code is read by a tool.
      if (code.startsWith('*') || code.startsWith('//') || code.startsWith('/*')) continue
      if (spellsPath(line)) offenders.push(`${rel}:${index + 1}: ${code}`)
    }
  }
  return { scanned, offenders }
}

let repo: FixtureRepo | null = null
let scratch: string | null = null

afterEach(() => {
  repo?.cleanup()
  repo = null
  if (scratch !== null) rmSync(scratch, { recursive: true, force: true })
  scratch = null
})

describe('the layout guard', () => {
  test('no tool spells a repository path outside the layout module', () => {
    const { scanned, offenders } = pathLiterals()
    // A guard that found no files would pass for the wrong reason.
    expect(scanned).toBeGreaterThan(20)
    expect(offenders).toEqual([])
  })

  test('catches a path spelled or assembled, and passes a fixture file written whole', () => {
    for (const line of [
      "const dir = 'specifications/component/v2'",
      "join(dir, 'schemas', 'dist')",
      "join(REPO_ROOT, '.github', 'dependabot.yml')",
      "join(repoRoot, '.config', 'commits', 'committed.toml')",
    ])
      expect(spellsPath(line)).toBe(true)
    expect(spellsPath("repo.writeFile('.config/README.md', '# Tool configuration\\n')")).toBe(false)
  })
})

describe('familyPaths', () => {
  test('names every part of a family version, repo-relative', () => {
    expect(familyPaths('component', 'v1')).toEqual({
      dir: 'specifications/component/v1',
      spec: 'specifications/component/v1/spec.md',
      schemas: 'specifications/component/v1/schemas',
      src: 'specifications/component/v1/schemas/src',
      bundle: 'dist/component/v1/component.schema.json',
      examples: 'specifications/component/v1/examples',
      conformance: 'specifications/component/v1/conformance',
      registry: 'specifications/component/v1/registry',
      interfaces: 'specifications/component/v1/interfaces',
      protocols: 'specifications/component/v1/protocols',
      dependencies: 'specifications/component/v1/dependencies.json',
      changelog: 'specifications/component/v1/CHANGELOG.md',
      manifestKey: 'specifications/component/v1',
    })
  })

  test('the manifest key and the prose path parse back to the family version', () => {
    const paths = familyPaths('listing', 'v2')
    expect(parseManifestKey(paths.manifestKey)).toEqual({ name: 'listing', major: 'v2' })
    expect(parseSpecPath(paths.spec)).toEqual({ name: 'listing', major: 'v2' })
    expect(parseManifestKey('tools')).toBeNull()
    expect(parseSpecPath('specifications/listing/v2/README.md')).toBeNull()
  })

  test('a conformance link is relative to the page that carries it', () => {
    expect(conformanceLink('docs', 'component', 'v1', 'parser/parser-001-x')).toBe(
      '../specifications/component/v1/conformance/parser/parser-001-x/',
    )
  })
})

describe('discoverFamilies', () => {
  test('finds nothing, without failing, where nothing is authored', () => {
    scratch = mkdtempSync(join(tmpdir(), 'musher-layout-'))
    expect(discoverFamilies(scratch)).toEqual([])
  })

  test('names core the base family, lists it first, and reads schema presence from the tree', () => {
    repo = new FixtureRepo()
    repo.writeFamilySkeleton('listing', 'v1')
    repo.writeSources('listing', 'v1', repo.bundleDoc('listing', 'v1'))
    repo.writeFamilySkeleton('blueprint', 'v1')
    repo.writeCoreSkeleton('v1')

    const families = discoverFamilies(repo.root)
    expect(families.map((f) => `${f.name}:${f.role}:${f.hasSchema}`)).toEqual([
      'core:core:false',
      'blueprint:kind:false',
      'listing:kind:true',
    ])
    expect(discoverKinds(repo.root).map((f) => f.name)).toEqual(['blueprint', 'listing'])
  })

  test('throws when specifications/ has children but no family version', () => {
    scratch = mkdtempSync(join(tmpdir(), 'musher-layout-'))
    mkdirSync(join(scratch, 'specifications', 'component'), { recursive: true })
    expect(() => discoverFamilies(scratch as string)).toThrow(LayoutError)
  })
})

describe('hasPart', () => {
  test('core carries prose and a corpus, and never a schema or examples', () => {
    expect(hasPart(CORE_FAMILY, 'v1', 'spec')).toBe(true)
    expect(hasPart(CORE_FAMILY, 'v1', 'conformance')).toBe(true)
    expect(hasPart(CORE_FAMILY, 'v1', 'schema')).toBe(false)
    expect(hasPart(CORE_FAMILY, 'v2', 'examples')).toBe(false)
  })

  test('a kind family carries every document part', () => {
    for (const part of ['spec', 'schema', 'examples', 'conformance'] as const) {
      expect(hasPart('component', 'v1', part)).toBe(true)
    }
  })

  test('every family carries a registry; interfaces and protocols only where named', () => {
    for (const family of [CORE_FAMILY, 'component', 'blueprint', 'listing', 'agent']) {
      expect(hasPart(family, 'v2', 'registry')).toBe(true)
    }
    expect(hasPart(CORE_FAMILY, 'v2', 'interfaces')).toBe(true)
    expect(hasPart('blueprint', 'v2', 'interfaces')).toBe(true)
    expect(hasPart('agent', 'v2', 'interfaces')).toBe(true)
    expect(hasPart('desk', 'v2', 'interfaces')).toBe(true)
    expect(hasPart('component', 'v2', 'interfaces')).toBe(false)
    expect(hasPart('listing', 'v2', 'interfaces')).toBe(false)
    expect(hasPart('component', 'v2', 'protocols')).toBe(true)
    expect(hasPart(CORE_FAMILY, 'v2', 'protocols')).toBe(false)
  })

  test('a release older than a part’s floor does not carry it, and one at the floor does', () => {
    expect(PART_SINCE.registry).toBe('2.1.0')
    for (const part of ['registry', 'interfaces'] as const) {
      expect(hasPart(CORE_FAMILY, 'v2', part, '2.0.0')).toBe(false)
      expect(hasPart(CORE_FAMILY, 'v2', part, '2.0.9')).toBe(false)
      expect(hasPart(CORE_FAMILY, 'v2', part, '2.1.0')).toBe(true)
      expect(hasPart(CORE_FAMILY, 'v2', part, '3.0.0')).toBe(true)
      expect(hasPart(CORE_FAMILY, 'v2', part, '10.0.0')).toBe(true)
    }
    expect(hasPart('component', 'v2', 'protocols', '2.0.0')).toBe(false)
    expect(hasPart('component', 'v2', 'protocols', '2.1.0')).toBe(true)
    // A part with no floor is unaffected by the version.
    expect(hasPart('component', 'v2', 'conformance', '2.0.0')).toBe(true)
  })

  test('a family first released after the floors carries every part from its first release', () => {
    // docs/adr/0065 §8: agent's first release is 2.0.0, and it has a registry
    // and an interface from that release on.
    expect(hasPart('agent', 'v2', 'registry', '2.0.0')).toBe(true)
    expect(hasPart('agent', 'v2', 'interfaces', '2.0.0')).toBe(true)
    expect(hasPart('agent', 'v2', 'protocols', '2.0.0')).toBe(false)
  })

  test('desk gained its interface after its first releases, and has a floor of its own', () => {
    // docs/adr/0079 §3: the releases before the worklist carry a registry and no interface.
    expect(hasPart('desk', 'v2', 'registry', '2.0.0')).toBe(true)
    for (const version of ['2.0.0', '2.1.0', '2.2.0'])
      expect(hasPart('desk', 'v2', 'interfaces', version)).toBe(false)
    expect(hasPart('desk', 'v2', 'interfaces', '2.3.0')).toBe(true)
  })
})

describe('retired majors', () => {
  const ledger = JSON.parse(readFileSync(inRepo(REPO_ROOT, LEDGER_FILE), 'utf8')) as {
    releases: { [tag: string]: unknown }
  }
  const recordedMajors = new Set(
    Object.keys(ledger.releases).map((tag) => {
      const [family, version] = tag.split('/v') as [string, string]
      return `${family}/v${version.split('.')[0]}`
    }),
  )
  const authored = new Set(discoverFamilies().map((f) => `${f.name}/${f.major}`))

  test('each is released history with no working tree', () => {
    for (const [family, majors] of Object.entries(RETIRED_MAJORS)) {
      for (const major of majors) {
        expect(recordedMajors.has(`${family}/${major}`)).toBe(true)
        expect(authored.has(`${family}/${major}`)).toBe(false)
      }
    }
  })

  test('every recorded major is either authored or retired, never silently gone', () => {
    for (const key of recordedMajors) {
      const [family, major] = key.split('/') as [string, string]
      expect(authored.has(key) || isRetiredMajor(family, major)).toBe(true)
    }
  })

  test('a major is retired only when listed', () => {
    expect(isRetiredMajor('component', 'v1')).toBe(true)
    expect(isRetiredMajor('component', 'v2')).toBe(false)
    expect(isRetiredMajor('unknown', 'v1')).toBe(false)
  })
})

describe('released core parts', () => {
  test('a core tag with no examples/ reads as none, while its prose and corpus are required', () => {
    const fx = new FixtureRepo()
    repo = fx
    fx.writeCoreSkeleton('v1')
    fx.commit('feat(core): the base family')
    fx.tag('core/v1.0.0')

    expect(releasedPartFiles(fx.root, 'core/v1.0.0', CORE_FAMILY, 'v1', 'examples')).toEqual([])
    expect(releasedSpec(fx.root, 'core/v1.0.0', CORE_FAMILY, 'v1')?.toString()).toContain('Core')
    expect(releasedPartFiles(fx.root, 'core/v1.0.0', CORE_FAMILY, 'v1', 'conformance')).toEqual([
      `${familyPaths(CORE_FAMILY, 'v1').conformance}/cases.json`,
    ])

    fx.remove(familyPaths(CORE_FAMILY, 'v1').conformance)
    fx.commit('test: a core tag that lost its corpus')
    fx.tag('core/v1.0.1')
    expect(() =>
      releasedPartFiles(fx.root, 'core/v1.0.1', CORE_FAMILY, 'v1', 'conformance'),
    ).toThrow(LayoutError)
  })
})

describe('requireAtRef', () => {
  function tagged(): FixtureRepo {
    repo = new FixtureRepo()
    repo.writeFamilySkeleton('component', 'v1')
    repo.commit('feat(component): a family version')
    repo.tag('component/v1.0.0')
    return repo
  }

  test('reads a file and lists a directory at the ref', () => {
    const fx = tagged()
    const paths = familyPaths('component', 'v1')
    expect(
      requireFileAtRef(fx.root, 'component/v1.0.0', paths.spec, 'prose').length,
    ).toBeGreaterThan(0)
    expect(requireTreeAtRef(fx.root, 'component/v1.0.0', paths.examples, 'examples')).toEqual([
      `${paths.examples}/minimal.yaml`,
    ])
  })

  test('throws a LayoutError naming the ref and the path when the ref lacks it', () => {
    const fx = tagged()
    const missing = 'specifications/component/v1/moved'
    expect(() => requireAtRef(fx.root, 'component/v1.0.0', missing, 'corpus')).toThrow(LayoutError)
    expect(() => requireAtRef(fx.root, 'component/v1.0.0', missing, 'corpus')).toThrow(
      /component\/v1\.0\.0.*specifications\/component\/v1\/moved/,
    )
  })

  test('throws when a file is found where a directory was expected, and the reverse', () => {
    const fx = tagged()
    const paths = familyPaths('component', 'v1')
    expect(() => requireTreeAtRef(fx.root, 'component/v1.0.0', paths.spec, 'x')).toThrow(
      LayoutError,
    )
    expect(() => requireFileAtRef(fx.root, 'component/v1.0.0', paths.examples, 'x')).toThrow(
      LayoutError,
    )
  })
})

describe('the line between tests/ and tools/ (docs/adr/0081 §4)', () => {
  const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g
  const imports = (file: string): string[] =>
    [...readFileSync(file, 'utf8').matchAll(IMPORT)].map(([, name]) => name as string)
  const within = (file: string, name: string, root: string): boolean =>
    !relative(root, join(file, '..', name)).startsWith('..')

  test('tests/ imports only built-ins, its own files and tools/src/', () => {
    const files = typescriptFiles(TESTS_ROOT)
    expect(files.length).toBeGreaterThan(0)
    const strays = files.flatMap((file) =>
      imports(file)
        .filter((name) => !/^(node|bun):/.test(name))
        .filter(
          (name) =>
            !name.startsWith('.') ||
            !(within(file, name, TESTS_ROOT) || within(file, name, SOURCE_ROOT)),
        )
        .map((name) => `${relative(REPO_ROOT, file)} imports ${name}`),
    )
    expect(strays).toEqual([])
  })

  test('tools/src/ never imports tests/', () => {
    const strays = typescriptFiles(SOURCE_ROOT).filter((file) =>
      imports(file).some((name) => name.startsWith('.') && within(file, name, TESTS_ROOT)),
    )
    expect(strays.map((file) => relative(REPO_ROOT, file))).toEqual([])
  })
})
