/**
 * `release:stage`: what it refuses, what the archive holds, and that the
 * archive is the same bytes every time.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname as dirnameOf, join } from 'node:path'
import { git, readBlobAtRef, tagCommit } from '../lib/git.ts'
import {
  CORE_FAMILY,
  conformanceFormatFile,
  familyPaths,
  LEDGER_FILE,
  OUTPUTS_DECLARATION_FILE,
  registrySchemaDir,
  repoLink,
} from '../lib/layout.ts'
import { pinnedBundle } from '../schema/bundle.ts'
import { gitReader } from '../schema/sources.ts'
import { FixtureRepo } from '../testing/fixture.ts'
import { Pipeline } from '../testing/pipeline.ts'
import { pipelineTemplate, releaseCore } from '../testing/template.ts'
import { type LedgerEntry, readLedger, serializeLedger } from './ledger.ts'
import { sha256 } from './releases.ts'
import { archiveEnv, resolveBaseLedgerRef, StageError, stageRelease } from './stage.ts'

const COMPONENT = familyPaths('component', 'v1')
const CORE = familyPaths(CORE_FAMILY, 'v1')

let repo: FixtureRepo | null = null
const scratch: string[] = []

afterEach(() => {
  repo?.cleanup()
  repo = null
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function fixture(): { fx: FixtureRepo; p: Pipeline } {
  const fx = new FixtureRepo()
  repo = fx
  return { fx, p: new Pipeline(fx) }
}

const coreTemplate = pipelineTemplate(releaseCore)

/** `fixture()` with core 1.0.0 released, as a copy of one template. */
async function withCore(): Promise<{ fx: FixtureRepo; p: Pipeline }> {
  const p = await coreTemplate()
  repo = p.fx
  return { fx: p.fx, p }
}

function outDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'musher-stage-test-'))
  scratch.push(dir)
  return dir
}

function members(archive: string): string[] {
  const result = spawnSync('tar', ['-tzf', archive], { encoding: 'utf8' })
  return result.stdout.trim().split('\n')
}

function member(archive: string, name: string): string {
  return spawnSync('tar', ['-xzOf', archive, name], { encoding: 'utf8' }).stdout
}

/** Stage against the fixture's default branch, which has no `origin/`. */
function stage(fx: FixtureRepo, tag: string, out: string, baseLedgerRef = 'main') {
  return stageRelease(fx.root, tag, out, { baseLedgerRef })
}

/**
 * Commit component sources, record them by hand past the pending core gate,
 * commit and tag: a release whose history `release:stage` must still judge.
 */
function forge(fx: FixtureRepo, options: { coreLine?: string; examples?: boolean } = {}): void {
  fx.writeFamilySkeleton('component', 'v1')
  if (options.examples === false) fx.remove(COMPONENT.examples)
  fx.writeSpec('component', 'v1', fx.kindSpec('component', undefined, options.coreLine))
  fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1'))
  fx.setManifestVersion(COMPONENT.manifestKey, '1.0.0')
  fx.commit('feat(component): component 1.0.0')
  const bundle = pinnedBundle({ name: 'component', major: 'v1', repoRoot: fx.root }, '1.0.0', {
    reader: gitReader(fx.root, 'HEAD'),
  })
  fx.writeFile(
    LEDGER_FILE,
    serializeLedger({
      version: 2,
      releases: {
        ...readLedger(fx.root).releases,
        'component/v1.0.0': {
          path: COMPONENT.dir,
          tree: fx.treeId('HEAD', COMPONENT.dir),
          bundleSha256: sha256(bundle as string),
          requires: { core: '1.0.0' },
        },
      },
    }),
  )
  fx.commit('chore(release): release component 1.0.0')
  fx.tag('component/v1.0.0')
}

function refusal(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (error instanceof StageError) return error.message
    throw error
  }
  throw new Error('expected stageRelease to refuse')
}

const CORE2 = familyPaths(CORE_FAMILY, 'v2')
const COMPONENT2 = familyPaths('component', 'v2')

/** `.repo/outputs.toml` declaring core's two registry interfaces and component's schema and registry. */
function declareRegistries(fx: FixtureRepo): void {
  const iface = (id: string, format: string, definitions: string[], output: string) => [
    '',
    '[[interfaces]]',
    `id = "${id}"`,
    `format = "${format}"`,
    `definitions = [${definitions.map((d) => `"${d}"`).join(', ')}]`,
    `delivered_by = "${output}"`,
    'compatibility = "gated"',
  ]
  fx.writeFile(
    OUTPUTS_DECLARATION_FILE,
    [
      'schema_version = 2',
      ...iface(
        'core-registry-schemas',
        'json-schema',
        [`${registrySchemaDir('v2')}/`],
        'core-release',
      ),
      ...iface('core-registry', 'data', [`${CORE2.registry}/`], 'core-release'),
      ...iface('component-schema', 'json-schema', [`${COMPONENT2.src}/`], 'component-release'),
      ...iface(
        'component-registry',
        'data',
        [`${COMPONENT2.registry}/*.json`],
        'component-release',
      ),
      ...iface('component-protocols', 'data', [`${COMPONENT2.protocols}/`], 'component-release'),
      ...iface(
        'component-prose',
        'document',
        [COMPONENT2.spec, `${COMPONENT2.examples}/`],
        'component-release',
      ),
      '',
    ].join('\n'),
  )
}

/** A core v2 tree with the parts 2.1.0 carries. */
function writeCore2(fx: FixtureRepo, options: { registry?: boolean } = {}): void {
  fx.writeCoreSkeleton('v2', '## <a id="scope"></a>1. Core scope\n')
  if (options.registry !== false) {
    fx.writeFile(`${CORE2.registry}/requirements.json`, '{"family":"core"}\n')
    fx.writeFile(`${CORE2.registry}/terms.json`, '{"terms":[]}\n')
  }
  fx.writeFile(`${registrySchemaDir('v2')}/requirements.schema.json`, '{"type":"object"}\n')
}

/** Commit, record and tag a core release from the working tree. */
function releaseCore2(fx: FixtureRepo, p: Pipeline, version: string): string {
  fx.setManifestVersion(CORE2.manifestKey, version)
  fx.commit(`feat(core): core ${version}`)
  const tag = `${CORE_FAMILY}/v${version}`
  p.recordAndTag(tag)
  return tag
}

describe('stageRelease from 2.1.0', () => {
  test('core carries its registry and interfaces, and a record of every file', () => {
    const { fx, p } = fixture()
    declareRegistries(fx)
    writeCore2(fx)
    const tag = releaseCore2(fx, p, '2.1.0')
    const out = outDir()
    expect(stage(fx, tag, out).map((f) => f.name)).toEqual(['core-v2.1.0.tar.gz'])
    const archive = join(out, 'core-v2.1.0.tar.gz')
    expect(members(archive)).toEqual([
      'core-v2/',
      'core-v2/LICENSE',
      'core-v2/NOTICE',
      'core-v2/conformance/',
      'core-v2/conformance/README.md',
      'core-v2/conformance/cases.json',
      'core-v2/interfaces/',
      'core-v2/interfaces/registry/',
      'core-v2/interfaces/registry/requirements.schema.json',
      'core-v2/registry/',
      'core-v2/registry/requirements.json',
      'core-v2/registry/terms.json',
      'core-v2/release.json',
      'core-v2/spec.md',
      'core-v2/specification.json',
    ])
    const hash = (name: string) => sha256(member(archive, `core-v2/${name}`))
    expect(JSON.parse(member(archive, 'core-v2/release.json'))).toEqual({
      schema_version: 1,
      repository: 'specifications',
      output: 'core-release',
      version: '2.1.0',
      tag,
      commit: tagCommit(fx.root, tag),
      interfaces: [
        {
          id: 'core-registry-schemas',
          format: 'json-schema',
          compatibility: 'gated',
          files: [
            {
              path: 'interfaces/registry/requirements.schema.json',
              sha256: hash('interfaces/registry/requirements.schema.json'),
            },
          ],
        },
        {
          id: 'core-registry',
          format: 'data',
          compatibility: 'gated',
          files: [
            { path: 'registry/requirements.json', sha256: hash('registry/requirements.json') },
            { path: 'registry/terms.json', sha256: hash('registry/terms.json') },
          ],
        },
      ],
    })
  })

  test('a core release before the floor needs no registry and writes no record', () => {
    const { fx, p } = fixture()
    writeCore2(fx, { registry: false })
    fx.remove(`${CORE2.dir}/interfaces`)
    const tag = releaseCore2(fx, p, '2.0.0')
    const archive = join(outDir(), 'core-v2.0.0.tar.gz')
    stage(fx, tag, dirnameOf(archive))
    expect(members(archive)).not.toContain('core-v2/release.json')
    expect(members(archive)).not.toContain('core-v2/registry/')
  })

  test('refuses a core release at the floor that lacks its registry', () => {
    const { fx, p } = fixture()
    declareRegistries(fx)
    writeCore2(fx, { registry: false })
    const tag = releaseCore2(fx, p, '2.1.0')
    expect(refusal(() => stage(fx, tag, outDir()))).toContain(
      `${CORE2.registry} is empty or absent`,
    )
  })

  test('refuses a core release at the floor whose declarations name no core interface', () => {
    const { fx, p } = fixture()
    writeCore2(fx)
    const tag = releaseCore2(fx, p, '2.1.0')
    expect(refusal(() => stage(fx, tag, outDir()))).toContain(
      'declares no interface delivered by "core-release"',
    )
  })

  test('a kind family records its bundle and each registry file, and carries core’s', () => {
    const { fx, p } = fixture()
    declareRegistries(fx)
    writeCore2(fx)
    releaseCore2(fx, p, '2.1.0')
    fx.writeFile(`${COMPONENT2.registry}/requirements.json`, '{"family":"component"}\n')
    fx.writeFile(`${COMPONENT2.registry}/diagnostics.json`, '{"family":"component"}\n')
    fx.writeFile(`${COMPONENT2.protocols}/redis.json`, '{"id":"REDIS"}\n')
    fx.writeSpec('component', 'v2', fx.kindSpec('component', undefined, 'v2'))
    p.releaseKind('component', 'v2', '2.1.0', fx.bundleDoc('component', 'v2'), { publish: false })
    const out = outDir()
    stage(fx, 'component/v2.1.0', out)
    const archive = join(out, 'component-v2.1.0.tar.gz')
    const listed = members(archive)
    for (const name of [
      'component-v2/registry/diagnostics.json',
      'component-v2/registry/requirements.json',
      'component-v2/protocols/redis.json',
      'component-v2/core/registry/terms.json',
      'component-v2/core/interfaces/registry/requirements.schema.json',
    ]) {
      expect(listed).toContain(name)
    }
    const record = JSON.parse(member(archive, 'component-v2/release.json'))
    expect(record.interfaces.map((i: { id: string }) => i.id)).toEqual([
      'component-schema',
      'component-registry',
      'component-protocols',
      'component-prose',
    ])
    expect(record.interfaces[1].files.map((f: { path: string }) => f.path)).toEqual([
      'registry/diagnostics.json',
      'registry/requirements.json',
    ])
    expect(record.interfaces[2].files.map((f: { path: string }) => f.path)).toEqual([
      'protocols/redis.json',
    ])
    const prose = record.interfaces[3].files.map((f: { path: string }) => f.path)
    expect(record.interfaces[3].format).toBe('document')
    expect(prose).toContain('spec.md')
    expect(prose.some((path: string) => path.startsWith('examples/'))).toBe(true)
    expect(prose.some((path: string) => path.startsWith('core/'))).toBe(false)
    for (const iface of record.interfaces.slice(1) as {
      files: { path: string; sha256: string }[]
    }[])
      for (const file of iface.files) {
        expect(sha256(member(archive, `component-v2/${file.path}`))).toBe(file.sha256)
      }
  })
})

describe('stageRelease', () => {
  test('stages a kind family bundle and archive whose bundle hash is the ledger’s', async () => {
    const { fx, p } = await withCore()
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })
    const out = outDir()
    const staged = stage(fx, 'component/v1.0.0', out)

    expect(staged.map((f) => f.name)).toEqual(['component.schema.json', 'component-v1.0.0.tar.gz'])
    expect(readdirSync(out).sort()).toEqual(['component-v1.0.0.tar.gz', 'component.schema.json'])
    const entry = readLedger(fx.root).releases['component/v1.0.0']
    expect(sha256(readFileSync(join(out, 'component.schema.json')))).toBe(
      entry?.bundleSha256 as string,
    )
    for (const file of staged) expect(sha256(readFileSync(file.path))).toBe(file.sha256)
  })

  test('the archive carries the family, the core it was built against, and both records', async () => {
    const { fx, p } = await withCore()
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })
    const out = outDir()
    stage(fx, 'component/v1.0.0', out)
    const archive = join(out, 'component-v1.0.0.tar.gz')

    expect(members(archive)).toEqual([
      'component-v1/',
      'component-v1/LICENSE',
      'component-v1/NOTICE',
      'component-v1/component.schema.json',
      'component-v1/conformance/',
      'component-v1/conformance/README.md',
      'component-v1/conformance/cases.json',
      'component-v1/core/',
      'component-v1/core/conformance/',
      'component-v1/core/conformance/README.md',
      'component-v1/core/conformance/cases.json',
      'component-v1/core/spec.md',
      'component-v1/examples/',
      'component-v1/examples/minimal.yaml',
      'component-v1/release.json',
      'component-v1/spec.md',
      'component-v1/specification.json',
    ])
    const manifest = JSON.parse(member(archive, 'component-v1/specification.json'))
    expect(manifest).toEqual({
      bundleSha256: readLedger(fx.root).releases['component/v1.0.0']?.bundleSha256,
      commit: tagCommit(fx.root, 'component/v1.0.0'),
      coreCommit: tagCommit(fx.root, 'core/v1.0.0'),
      coreTag: 'core/v1.0.0',
      dependencies: {
        core: {
          tag: 'core/v1.0.0',
          commit: tagCommit(fx.root, 'core/v1.0.0'),
          tree: readLedger(fx.root).releases['core/v1.0.0']?.tree,
          bundleSha256: null,
          requires: {},
        },
      },
      requires: { core: '1.0.0' },
      tag: 'component/v1.0.0',
    })
  })

  test('the prose it carries links to published pages, never into the source tree', async () => {
    const { fx, p } = await withCore()
    const format = conformanceFormatFile()
    fx.writeFile(format, `# Format\n\n[core](${repoLink(dirnameOf(format), CORE.spec)}#scope)\n`)
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })
    const out = outDir()
    stage(fx, 'component/v1.0.0', out)
    const archive = join(out, 'component-v1.0.0.tar.gz')
    const core = 'https://specifications.musher.dev/reference/core/v1.0.0/spec/'

    expect(readBlobAtRef(fx.root, 'component/v1.0.0', COMPONENT.spec)?.toString()).toContain(
      `[core](${repoLink(dirnameOf(COMPONENT.spec), CORE.spec)})`,
    )
    expect(member(archive, 'component-v1/spec.md')).toContain(`[core](${core})`)
    expect(member(archive, 'component-v1/conformance/README.md')).toContain(`[core](${core}#scope)`)
  })

  test('refuses prose whose link leaves the repository', async () => {
    const { fx, p } = await withCore()
    fx.writeFile(conformanceFormatFile(), '[x](../../elsewhere.md)\n')
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })
    expect(refusal(() => stage(fx, 'component/v1.0.0', outDir()))).toMatch(/escapes the repository/)
  })

  test('release.json is the conventions release record of the schema interface', async () => {
    const { fx, p } = await withCore()
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })
    const out = outDir()
    stage(fx, 'component/v1.0.0', out)
    const archive = join(out, 'component-v1.0.0.tar.gz')

    const record = JSON.parse(member(archive, 'component-v1/release.json'))
    expect(record).toEqual({
      schema_version: 1,
      repository: 'specifications',
      output: 'component-release',
      version: '1.0.0',
      tag: 'component/v1.0.0',
      commit: tagCommit(fx.root, 'component/v1.0.0'),
      interfaces: [
        {
          id: 'component-schema',
          format: 'json-schema',
          compatibility: 'gated',
          files: [
            {
              path: 'component.schema.json',
              sha256: sha256(member(archive, 'component-v1/component.schema.json')),
            },
          ],
        },
      ],
    })
    expect(record.commit).toMatch(/^[0-9a-f]{40}$/)
  })

  test('refuses a kind family whose bundle output delivers no declared interface', () => {
    const { fx, p } = fixture()
    fx.writeDeclarations(['blueprint'])
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })
    expect(refusal(() => stage(fx, 'component/v1.0.0', outDir()))).toContain(
      'declares no interface delivered by "component-release"',
    )
  })

  test('the archive is byte-identical across runs', async () => {
    const { fx, p } = await withCore()
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })
    const [a, b] = [outDir(), outDir()]
    stage(fx, 'component/v1.0.0', a)
    stage(fx, 'component/v1.0.0', b)
    const left = readFileSync(join(a, 'component-v1.0.0.tar.gz'))
    const right = readFileSync(join(b, 'component-v1.0.0.tar.gz'))
    expect(left.equals(right)).toBe(true)
  })

  test('core files come from the recorded core tag, not from the family tag', () => {
    const { fx, p } = fixture()
    p.releaseCore('1.0.0', '## <a id="scope"></a>1. Core as released\n')
    fx.writeSpec('core', 'v1', '## <a id="scope"></a>1. Core, tidied after the release\n')
    fx.commit('chore(core): tidy')
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })

    const out = outDir()
    stage(fx, 'component/v1.0.0', out)
    const archived = member(join(out, 'component-v1.0.0.tar.gz'), 'component-v1/core/spec.md')
    expect(archived).toBe(
      readBlobAtRef(fx.root, 'core/v1.0.0', CORE.spec)?.toString('utf8') as string,
    )
    expect(archived).not.toContain('tidied')
  })

  test('core stages only its archive', async () => {
    const { fx } = await withCore()
    const out = outDir()
    const staged = stage(fx, 'core/v1.0.0', out)
    expect(staged.map((f) => f.name)).toEqual(['core-v1.0.0.tar.gz'])
    const archive = join(out, 'core-v1.0.0.tar.gz')
    expect(members(archive)).toEqual([
      'core-v1/',
      'core-v1/LICENSE',
      'core-v1/NOTICE',
      'core-v1/conformance/',
      'core-v1/conformance/README.md',
      'core-v1/conformance/cases.json',
      'core-v1/spec.md',
      'core-v1/specification.json',
    ])
    expect(JSON.parse(member(archive, 'core-v1/specification.json'))).toEqual({
      commit: tagCommit(fx.root, 'core/v1.0.0'),
      tag: 'core/v1.0.0',
    })
  })

  test('refuses a bundle that does not hash to the recorded bundleSha256', async () => {
    const { fx } = await withCore()
    fx.writeFamilySkeleton('component', 'v1')
    fx.writeSpec('component', 'v1', fx.kindSpec('component'))
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1'))
    fx.setManifestVersion(COMPONENT.manifestKey, '1.0.0')
    fx.commit('feat(component): component 1.0.0')
    fx.writeFile(
      LEDGER_FILE,
      serializeLedger({
        version: 2,
        releases: {
          ...readLedger(fx.root).releases,
          'component/v1.0.0': {
            path: COMPONENT.dir,
            tree: fx.treeId('HEAD', COMPONENT.dir),
            bundleSha256: 'e'.repeat(64),
            requires: { core: '1.0.0' },
          },
        },
      }),
    )
    fx.commit('chore(release): release component 1.0.0 with a wrong hash')
    fx.tag('component/v1.0.0')
    const out = outDir()
    expect(refusal(() => stage(fx, 'component/v1.0.0', out))).toContain(
      'the pinned bundle built at the tag hashes to',
    )
    expect(readdirSync(out)).toEqual([])
  })

  test('refuses when the default branch’s ledger does not record the entry', async () => {
    const { fx, p } = await withCore()
    p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), { publish: false })
    // core/v1.0.0 is a commit on the default branch from before component was recorded.
    const out = outDir()
    expect(refusal(() => stage(fx, 'component/v1.0.0', out, 'core/v1.0.0'))).toContain(
      "core/v1.0.0's ledger does not record it",
    )
    expect(readdirSync(out)).toEqual([])
  })

  test('refuses when the default branch’s ledger differs from the tag’s', async () => {
    const { fx } = await withCore()
    fx.branch('altered')
    const ledger = readLedger(fx.root)
    fx.writeFile(
      LEDGER_FILE,
      serializeLedger({
        version: 2,
        releases: {
          'core/v1.0.0': {
            ...(ledger.releases['core/v1.0.0'] as LedgerEntry),
            tree: '0'.repeat(40),
          },
        },
      }),
    )
    fx.commit('chore(repo): an edited ledger on the default branch')
    fx.checkout('main')
    expect(refusal(() => stage(fx, 'core/v1.0.0', outDir(), 'altered'))).toContain(
      "the tag's ledger entry differs from altered's",
    )
  })

  test('refuses when the default branch ref cannot be read', async () => {
    const { fx } = await withCore()
    expect(refusal(() => stage(fx, 'core/v1.0.0', outDir(), 'origin/main'))).toContain(
      'origin/main: its ledger cannot be read',
    )
  })

  test('the base ledger ref is BASE_LEDGER_REF, else origin/main', () => {
    expect(resolveBaseLedgerRef({})).toBe('origin/main')
    expect(resolveBaseLedgerRef({ BASE_LEDGER_REF: '' })).toBe('origin/main')
    expect(resolveBaseLedgerRef({ BASE_LEDGER_REF: 'upstream/main' })).toBe('upstream/main')
  })

  test('refuses a kind family release without examples', async () => {
    const { fx } = await withCore()
    forge(fx, { examples: false })
    expect(refusal(() => stage(fx, 'component/v1.0.0', outDir()))).toContain(
      `${COMPONENT.examples} is empty or absent`,
    )
  })

  test('refuses when a releasable core commit lies between core’s tag and the release', async () => {
    const { fx } = await withCore()
    fx.writeSpec('core', 'v1', '## <a id="scope"></a>1. Core scope, extended\n')
    fx.commit('feat(core): a rule core never released')
    forge(fx)
    expect(refusal(() => stage(fx, 'component/v1.0.0', outDir()))).toContain(
      'releasable commit(s) between core/v1.0.0 and the release',
    )
  })

  test('refuses when requires.core is not in the core major version the family cites', async () => {
    const { fx } = await withCore()
    forge(fx, { coreLine: 'v2' })
    expect(refusal(() => stage(fx, 'component/v1.0.0', outDir()))).toContain(
      'but its §2 cites core v2',
    )
  })

  test('clears only this tag’s outputs before staging', async () => {
    const { fx } = await withCore()
    const out = outDir()
    writeFileSync(join(out, 'core-v1.0.0.tar.gz'), 'stale')
    writeFileSync(join(out, 'component.schema.json'), 'another release')
    stage(fx, 'core/v1.0.0', out)
    expect(readFileSync(join(out, 'core-v1.0.0.tar.gz')).toString()).not.toBe('stale')
    expect(readFileSync(join(out, 'component.schema.json'), 'utf8')).toBe('another release')

    writeFileSync(join(out, 'core-v1.0.0.tar.gz'), 'stale')
    git(fx.root, ['tag', '-d', 'core/v1.0.0'])
    refusal(() => stage(fx, 'core/v1.0.0', out))
    expect(readdirSync(out)).toEqual(['component.schema.json'])
  })

  test('tar and gzip run without TAR_OPTIONS or GZIP', () => {
    const env = archiveEnv({ TAR_OPTIONS: '--mtime=now', GZIP: '-1', PATH: '/bin' })
    expect(env).toEqual({ PATH: '/bin', LC_ALL: 'C' })
  })

  test('refuses a core release that carries a schema', () => {
    const { fx } = fixture()
    fx.writeCoreSkeleton('v1')
    fx.writeFile(`${CORE.src}/core.schema.json`, '{}\n')
    fx.setManifestVersion(CORE.manifestKey, '1.0.0')
    fx.commit('feat(core): a schema core must not ship')
    fx.setLedger({
      version: 2,
      releases: {
        'core/v1.0.0': { path: CORE.dir, tree: fx.treeId('HEAD', CORE.dir), bundleSha256: null },
      },
    })
    fx.commit('chore(release): release core 1.0.0')
    fx.tag('core/v1.0.0')
    expect(refusal(() => stage(fx, 'core/v1.0.0', outDir()))).toContain('core publishes no schema')
  })

  test('refuses a tag that does not exist', async () => {
    const { fx } = await withCore()
    expect(refusal(() => stage(fx, 'component/v1.0.0', outDir()))).toContain('does not exist')
  })
})
