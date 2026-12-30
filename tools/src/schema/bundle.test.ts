/**
 * The bundle is build output, so the build itself carries the guarantees a
 * committed file used to: the same sources give the same bytes wherever they
 * are read from, and the command a downstream consumer runs needs nothing
 * `bun install` provides.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { discoverKinds, familyPaths, REPO_ROOT } from '../lib/layout.ts'
import { aliasUrl, stampId } from '../publication/releases.ts'
import { FixtureRepo } from '../testing/fixture.ts'
import {
  buildBundle,
  ensureBundleFile,
  familyBundle,
  packedBundle,
  pinnedBundle,
} from './bundle.ts'
import { fsReader, gitReader } from './sources.ts'

const COMPONENT = familyPaths('component', 'v1')

let repo: FixtureRepo | null = null

afterEach(() => {
  repo?.cleanup()
  repo = null
})

/** A component's one module, with a local reference, beside a file that is not a module. */
function sources(): { fx: FixtureRepo; family: { name: string; major: string; repoRoot: string } } {
  const fx = new FixtureRepo()
  repo = fx
  fx.writeSources('component', 'v1', {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://specifications.musher.dev/component/v1/component',
    title: 'Musher Component Document',
    type: 'object',
    properties: { name: { $ref: '#/$defs/Name' } },
    $defs: { Name: { type: 'string', pattern: '^[a-z]+$' } },
  })
  fx.writeFile(`${COMPONENT.src}/README.txt`, 'not a module\n')
  fx.commit('feat(component): sources')
  return { fx, family: { name: 'component', major: 'v1', repoRoot: fx.root } }
}

describe('buildBundle', () => {
  test('the working tree and a git ref give identical bytes', () => {
    const { fx, family } = sources()
    const fromFs = buildBundle(family, { reader: fsReader(fx.root) })
    const fromGit = buildBundle(family, { reader: gitReader(fx.root, 'HEAD') })
    expect(fromFs).not.toBeNull()
    expect(fromGit).toBe(fromFs)
    const bundle = JSON.parse(fromFs as string)
    expect(Object.keys(bundle.$defs)).toEqual(['Name'])
    expect(bundle.$id).toBe('https://specifications.musher.dev/component/v1/component.schema.json')
  })

  test('a second module beside the entry point is refused, not dropped', () => {
    const { fx, family } = sources()
    fx.writeFile(`${COMPONENT.src}/component-workload.schema.json`, '{}\n')
    expect(() => buildBundle(family)).toThrow(
      /component-workload\.schema\.json beside component\.schema\.json/,
    )
  })

  test('a ref reads that ref, not the working tree', () => {
    const { fx, family } = sources()
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', { description: 'later' }))
    expect(buildBundle(family, { reader: gitReader(fx.root, 'HEAD') })).not.toContain('later')
    expect(buildBundle(family)).toContain('later')
  })

  test('nothing authored is null; a module set without its root throws', () => {
    const fx = new FixtureRepo()
    repo = fx
    const family = { name: 'component', major: 'v1', repoRoot: fx.root }
    expect(buildBundle(family)).toBeNull()
    expect(buildBundle(family, { reader: gitReader(fx.root, 'HEAD') })).toBeNull()
    fx.writeFile(`${COMPONENT.src}/other.schema.json`, '{}\n')
    expect(() => buildBundle(family)).toThrow(/missing .*component\.schema\.json/)
  })
})

describe('pinnedBundle', () => {
  test('differs from the alias in $id and nothing else', () => {
    const { family } = sources()
    const alias = JSON.parse(buildBundle(family) as string)
    const pinned = JSON.parse(pinnedBundle(family, '1.2.0') as string)
    expect(pinned.$id).toBe(
      'https://specifications.musher.dev/component/v1.2.0/component.schema.json',
    )
    expect({ ...pinned, $id: alias.$id }).toEqual(alias)
    // Same key order too: only the one line differs.
    const aliasLines = (buildBundle(family) as string).split('\n')
    const pinnedLines = (pinnedBundle(family, '1.2.0') as string).split('\n')
    expect(pinnedLines.filter((line, i) => line !== aliasLines[i])).toHaveLength(1)
  })
})

describe('familyBundle and ensureBundleFile', () => {
  test('an edit between two calls is seen, not served from the memo', () => {
    const { fx, family } = sources()
    const before = familyBundle(family)
    expect(familyBundle(family)).toBe(before)
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', { description: 'edited' }))
    expect(familyBundle(family)).toContain('edited')
  })

  test('writes the bundle under dist/ and returns its path, leaving nothing else there', () => {
    const { fx, family } = sources()
    const path = ensureBundleFile(family)
    expect(path).toBe(join(fx.root, ...COMPONENT.bundle.split('/')))
    expect(readFileSync(path as string, 'utf8')).toBe(familyBundle(family) as string)
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', { description: 'edited' }))
    expect(ensureBundleFile(family)).toBe(path)
    expect(readFileSync(path as string, 'utf8')).toContain('edited')
    expect(readdirSync(dirname(path as string))).toEqual(['component.schema.json'])
  })
})

describe('the command line', () => {
  test('--stdout prints the same bytes the library builds, pinned with --version', () => {
    const [family] = discoverKinds()
    if (family === undefined) throw new Error('no kind family in this repository')
    const cli = join(REPO_ROOT, 'tools', 'src', 'schema', 'bundle.ts')
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [cli, ...args], { cwd: REPO_ROOT, encoding: 'utf8' })

    const alias = run('--stdout', `${family.name}/${family.major}`)
    expect(alias.status).toBe(0)
    expect(alias.stdout).toBe(buildBundle(family) as string)

    // A pack's version, which says nothing of the major the family is at.
    const pinned = run('--stdout', `${family.name}/${family.major}`, '--version', '99.4.2')
    expect(pinned.stdout).toBe(packedBundle(family, '99.4.2') as string)

    expect(run('--stdout', `${family.name}/${family.major}`, '--version', '99.4').status).toBe(2)
  })
})

describe('packedBundle', () => {
  test('is named by the pack, whatever major the family is at', () => {
    const { family } = sources()
    const packed = packedBundle(family, '3.0.0') as string
    expect(JSON.parse(packed).$id).toBe(
      'https://specifications.musher.dev/releases/v3.0.0/component/component.schema.json',
    )
    expect(stampId(packed, aliasUrl('component', 'v1'))).toBe(buildBundle(family) as string)
  })
})

describe('the import graph', () => {
  /** Relative and bare module specifiers in a file's static imports and re-exports. */
  const SPECIFIER = /^\s*(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm

  test('bundle.ts reaches nothing but node: builtins, so it runs without bun install', () => {
    const start = [join(REPO_ROOT, 'tools', 'src', 'schema', 'bundle.ts')]
    const seen = new Set<string>()
    const external: string[] = []
    while (start.length > 0) {
      const file = start.pop() as string
      if (seen.has(file)) continue
      seen.add(file)
      for (const match of readFileSync(file, 'utf8').matchAll(SPECIFIER)) {
        const specifier = match[1] as string
        if (specifier.startsWith('.')) {
          const target = resolve(dirname(file), specifier)
          expect(existsSync(target)).toBe(true)
          start.push(target)
        } else if (!specifier.startsWith('node:')) {
          external.push(`${file.slice(REPO_ROOT.length + 1)} imports ${specifier}`)
        }
      }
    }
    // A scan that followed nothing would pass for the wrong reason.
    for (const module of ['sources.ts', 'layout.ts', 'git.ts']) {
      expect([...seen].some((file) => file.endsWith(module))).toBe(true)
    }
    expect(external).toEqual([])
  })
})

describe('the DNS-label grammar', () => {
  const DNS = '^[a-z][a-z0-9-]{0,61}[a-z0-9]$'

  /** A component naming the grammar, whose §2 cites `coreLine`, beside core prose at `coreDir`. */
  function grammarSources(coreLine: string, coreDir: string, anchor: string) {
    const fx = new FixtureRepo()
    repo = fx
    fx.writeSpec('component', 'v2', fx.kindSpec('component', undefined, coreLine))
    fx.writeSpec(
      'core',
      coreDir,
      [
        `### ${anchor}5.1 The DNS-label grammar`,
        '',
        `A **DNS label** matches \`${DNS}\`.`,
        '',
        '### <a id="placeholder-grammar"></a>5.2 Placeholders',
        '',
        'Not this one: `^[a-z]+$`.',
        '',
      ].join('\n'),
    )
    fx.writeSources(
      'component',
      'v2',
      fx.bundleDoc('component', 'v2', {
        properties: { slug: { type: 'string', 'x-musher-grammar': 'dns-label' } },
      }),
    )
    return { fx, family: { name: 'component', major: 'v2', repoRoot: fx.root } }
  }

  test('is inlined from the core major the family cites, under either anchor', () => {
    for (const anchor of [
      '<a id="label-grammar"></a><a id="dns-label-grammar"></a>',
      '<a id="label-grammar"></a>',
    ]) {
      const { family } = grammarSources('v2', 'v2', anchor)
      const slug = JSON.parse(buildBundle(family) as string).properties.slug
      expect(slug).toEqual({ type: 'string', pattern: DNS, maxLength: 63 })
      repo?.cleanup()
      repo = null
    }
  })

  test('is never read from a core major the family does not cite', () => {
    const { family } = grammarSources('v2', 'v1', '<a id="label-grammar"></a>')
    expect(() => buildBundle(family)).toThrow(/a core grammar of core v2, but .* declares v1/)
  })

  test('the retired marker is refused', () => {
    const { fx, family } = grammarSources('v2', 'v2', '<a id="label-grammar"></a>')
    fx.writeSources(
      'component',
      'v2',
      fx.bundleDoc('component', 'v2', {
        properties: { slug: { type: 'string', 'x-musher-grammar': 'label' } },
      }),
    )
    expect(() => buildBundle(family)).toThrow(/unknown core grammar/)
  })

  test('is read from a commit that kept the family in any layout', () => {
    const { fx, family } = grammarSources('v2', 'v2', '<a id="label-grammar"></a>')
    const bundles = (['major', 'flat', 'families'] as const).map((layout) => {
      fx.layOut(layout)
      fx.commit(`refactor(repo): ${layout}`)
      return buildBundle(family, { reader: gitReader(fx.root, 'HEAD') })
    })
    expect(bundles[0]).toContain(DNS)
    expect(new Set(bundles).size).toBe(1)
    expect(familyBundle(family)).toBe(bundles[0] as string)
  })

  test('a core edit reaches the memoized bundle', () => {
    const { fx, family } = grammarSources('v2', 'v2', '<a id="label-grammar"></a>')
    expect(familyBundle(family)).toContain('{0,61}')
    const core = familyPaths('core', 'v2').spec
    fx.writeFile(core, readFileSync(join(fx.root, core), 'utf8').replace('{0,61}', '{0,30}'))
    expect(familyBundle(family)).toContain('{0,30}')
  })
})
