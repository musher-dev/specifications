/**
 * Every interface schema a release published is served at its `$id` and at the
 * exact release, with the bytes of that release's own archive.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CORE_FAMILY, familyPaths, interfaceUrl, SCHEMA_ORIGIN } from '../lib/layout.ts'
import type { FixtureRepo } from '../testing/fixture.ts'
import {
  declareInterfaces,
  interfaceSchema,
  releaseAgentWith,
  releaseCoreWith,
} from '../testing/interfaces.ts'
import type { Pipeline } from '../testing/pipeline.ts'
import { parseHeaders, readSite, resolve, servedPaths } from '../testing/site.ts'
import { pipelineTemplate } from '../testing/template.ts'
import { cachedInterfacePath, fetchReleases } from './fetch.ts'
import { archivedInterfaces, releasedInterfaces } from './interfaces.ts'
import { readLedger, taggedEntries } from './ledger.ts'
import { parseReleaseTag, type Release, sha256 } from './releases.ts'
import { assembleSite } from './site.ts'
import { deterministicArchive } from './stage.ts'

const AGENT = familyPaths('agent', 'v2')
const CONTEXT = 'agent-context.schema.json'
const TERMS = 'registry/terms.schema.json'

const repos: FixtureRepo[] = []

afterEach(() => {
  for (const repo of repos.splice(0)) repo.cleanup()
})

/** Core 2.0.0 without interfaces, then 2.1.0 with two; agent 2.0.0 and 2.1.0. */
function history(p: Pipeline): void {
  declareInterfaces(p)
  releaseCoreWith(p, '2.0.0', {})
  releaseCoreWith(p, '2.1.0', { 'validation-result.schema.json': 'Result', [TERMS]: 'Terms' })
  releaseAgentWith(p, '2.0.0', { [CONTEXT]: 'Context, first' })
  releaseAgentWith(p, '2.1.0', { [CONTEXT]: 'Context, second', 'computer.schema.json': 'Computer' })
}

const template = pipelineTemplate(async (p) => {
  history(p)
  await p.fetch()
})

/** The same history as every release before docs/adr/0089 §2 was tagged: under `v2/`. */
const nestedTemplate = pipelineTemplate(async (p) => {
  p.nested = true
  history(p)
  await p.fetch()
})

async function released(from = template): Promise<Pipeline> {
  const p = await from()
  repos.push(p.fx)
  return p
}

function build(p: Pipeline): string {
  const siteDir = join(p.fx.root, 'site')
  assembleSite({ repoRoot: p.fx.root, siteDir, cacheDir: p.cacheDir })
  return siteDir
}

/** What the site serves at a published URL. */
function at(p: Pipeline, url: string): string {
  return readSite(p.fx, ...new URL(url).pathname.slice(1).split('/'))
}

/** Every interface schema the ledger's releases published, with the release's tag. */
function published(p: Pipeline) {
  return taggedEntries(p.fx.root, readLedger(p.fx.root)).flatMap((recorded) =>
    releasedInterfaces(p.fx.root, recorded).map((schema) => ({
      tag: recorded.release.tag,
      schema,
    })),
  )
}

describe('an interface schema on the site', () => {
  for (const [layout, from] of [
    ['the family’s directory', template],
    ['a directory named for the major', nestedTemplate],
  ] as const) {
    test(`is served at its $id and at each exact release, tagged in ${layout}`, async () => {
      const p = await released(from)
      const site = build(p)

      expect(published(p).map(({ tag, schema }) => `${tag} ${schema.file}`)).toEqual([
        `agent/v2.0.0 ${CONTEXT}`,
        `agent/v2.1.0 ${CONTEXT}`,
        'agent/v2.1.0 computer.schema.json',
        `core/v2.1.0 ${TERMS}`,
        'core/v2.1.0 validation-result.schema.json',
      ])
      for (const { schema } of published(p)) {
        const name = schema.url.split('/').pop()
        expect(at(p, schema.url)).toBe(schema.bytes.toString('utf8'))
        expect(at(p, `${schema.url}.sha256`)).toBe(`${schema.sha256}  ${name}\n`)
        expect(JSON.parse(at(p, schema.id)).$id).toBe(schema.id)
      }
      // The `$id` moves with the newest release, and the older one stays.
      expect(at(p, interfaceUrl('agent', 'v2', CONTEXT))).toBe(
        interfaceSchema('agent', CONTEXT, 'Context, second'),
      )
      expect(at(p, interfaceUrl('agent', 'v2.0.0', CONTEXT))).toBe(
        interfaceSchema('agent', CONTEXT, 'Context, first'),
      )

      // Agent's archive carries core's interfaces, which only core serves.
      const served = servedPaths(site)
        .filter((path) => !path.endsWith('.html'))
        .sort()
      expect(served.filter((path) => path.startsWith('/agent/v2'))).toEqual([
        '/agent/v2.0.0/agent-context',
        '/agent/v2.0.0/agent-context.sha256',
        '/agent/v2.0.0/agent.schema.json',
        '/agent/v2.0.0/agent.schema.json.sha256',
        '/agent/v2.1.0/agent-context',
        '/agent/v2.1.0/agent-context.sha256',
        '/agent/v2.1.0/agent.schema.json',
        '/agent/v2.1.0/agent.schema.json.sha256',
        '/agent/v2.1.0/computer',
        '/agent/v2.1.0/computer.sha256',
        '/agent/v2/agent-context',
        '/agent/v2/agent.schema.json',
        '/agent/v2/computer',
      ])
      // Core serves no bundle, and nothing for the release before its floor.
      expect(served.filter((path) => path.startsWith('/core/'))).toEqual([
        '/core/v2.1.0/registry/terms',
        '/core/v2.1.0/registry/terms.sha256',
        '/core/v2.1.0/validation-result',
        '/core/v2.1.0/validation-result.sha256',
        '/core/v2/registry/terms',
        '/core/v2/validation-result',
        '/core/versions.json',
      ])
      // The registries are not served.
      expect(served.some((path) => path.includes('requirements'))).toBe(false)
    })
  }

  test('keeps its address when a later release drops it, and has none before a release', async () => {
    const p = await released()
    releaseAgentWith(p, '2.2.0', { 'computer.schema.json': 'Computer' })
    p.fx.writeFile(
      `${AGENT.interfaces}/briefing.schema.json`,
      interfaceSchema('agent', 'briefing.schema.json', 'Briefing'),
    )
    p.fx.commit('feat(agent): an interface no release carries yet')
    await p.fetch()
    const site = build(p)

    expect(at(p, interfaceUrl('agent', 'v2', CONTEXT))).toContain('Context, second')
    expect(servedPaths(site).filter((path) => path.includes('briefing'))).toEqual([])
    expect(readSite(p.fx, 'catalog.json')).not.toContain('briefing')
  })

  test('is typed as a schema and cached as its address is, and its checksum is neither', async () => {
    const p = await released()
    const site = build(p)
    const rules = parseHeaders(readSite(p.fx, '_headers'))

    for (const { schema } of published(p)) {
      const alias = resolve(rules, new URL(schema.id).pathname)
      const exact = resolve(rules, new URL(schema.url).pathname)
      expect(alias.get('Cache-Control')).toEqual(['public, max-age=300, must-revalidate'])
      expect(exact.get('Cache-Control')).toEqual(['public, max-age=31536000, immutable'])
      for (const headers of [alias, exact])
        expect(headers.get('Content-Type')).toEqual(['application/schema+json; charset=utf-8'])
      const sidecar = resolve(rules, `${new URL(schema.url).pathname}.sha256`)
      expect(sidecar.get('Content-Type')).toEqual(['text/plain; charset=utf-8'])
    }
    for (const path of servedPaths(site))
      for (const [name, values] of resolve(rules, path))
        expect(`${path} ${name}: ${values.length}`).toBe(`${path} ${name}: 1`)
  })

  test('is inventoried in versions.json, listed in the catalog and shown on its family’s page', async () => {
    const p = await released()
    build(p)
    const inventory = (family: string) => JSON.parse(readSite(p.fx, family, 'versions.json'))
    const entry = (family: string, version: string, file: string) => {
      const url = interfaceUrl(family, `v${version}`, file)
      return { id: interfaceUrl(family, 'v2', file), url, sha256: sha256(at(p, url)) }
    }

    const agent = inventory('agent')
    expect(agent.versions[0].interfaces).toEqual([entry('agent', '2.0.0', CONTEXT)])
    expect(agent.versions[0].url).toBe(`${SCHEMA_ORIGIN}/agent/v2.0.0/agent.schema.json`)
    // Core has no bundle, so its versions name interface schemas alone.
    expect(inventory(CORE_FAMILY)).toEqual({
      family: CORE_FAMILY,
      latest: '2.1.0',
      versions: [
        { version: '2.0.0', tag: 'core/v2.0.0' },
        {
          version: '2.1.0',
          tag: 'core/v2.1.0',
          interfaces: [
            entry(CORE_FAMILY, '2.1.0', TERMS),
            entry(CORE_FAMILY, '2.1.0', 'validation-result.schema.json'),
          ],
        },
      ],
    })

    const { schemas } = JSON.parse(readSite(p.fx, 'catalog.json')) as {
      schemas: { name: string; url: string; fileMatch?: string[] }[]
    }
    // Without a fileMatch an editor never binds one to a file by itself.
    expect(schemas.filter((schema) => schema.fileMatch === undefined)).toEqual(
      [
        ['agent', CONTEXT, 'Context, second'],
        ['agent', 'computer.schema.json', 'Computer'],
        [CORE_FAMILY, TERMS, 'Terms'],
        [CORE_FAMILY, 'validation-result.schema.json', 'Result'],
      ].map(([family = '', file = '', title = '']) => {
        const url = interfaceUrl(family, 'v2', file)
        return { name: title, description: `What ${title} holds.`, url, versions: { v2: url } }
      }),
    )
    expect(schemas.filter((schema) => schema.fileMatch !== undefined)).toHaveLength(1)

    for (const { schema } of published(p)) {
      const family = new URL(schema.id).pathname.split('/')[1] as string
      expect(readSite(p.fx, family, 'index.html')).toContain(
        `href="${new URL(schema.id).pathname}"`,
      )
    }
    expect(readSite(p.fx, CORE_FAMILY, 'index.html')).toContain('href="/core/versions.json"')
    expect(readSite(p.fx, 'index.html')).toContain('href="/core/versions.json"')
  })

  test('is never served from a cache that is missing it or holds other bytes', async () => {
    const p = await released()
    const path = cachedInterfacePath(
      p.cacheDir,
      parseReleaseTag('agent/v2.0.0') as Release,
      CONTEXT,
    )
    writeFileSync(path, readFileSync(path, 'utf8').replace('first', 'forged'))
    expect(() => build(p)).toThrow(/agent\/v2\.0\.0: no verified release asset/)
    rmSync(path)
    expect(() => build(p)).toThrow(/Run `task site:fetch`/)
  })
})

describe('site:fetch, for a release with interface schemas', () => {
  const TAG = 'agent/v2.1.0'
  const RELEASE = parseReleaseTag(TAG) as Release
  const ARCHIVE = 'agent-v2.1.0.tar.gz'

  async function refetch(p: Pipeline, options = {}) {
    return fetchReleases(p.fx.root, p.source, p.cacheDir, options)
  }

  test('a warm cache downloads nothing, core’s archive included', async () => {
    const p = await released()
    p.source.calls.length = 0
    const result = await refetch(p)
    expect(result.failures).toEqual([])
    expect(result.cached).toEqual(['agent/v2.0.0', TAG, 'core/v2.1.0'])
    expect(p.source.calls.filter((call) => call.startsWith('download'))).toEqual([])
  })

  test('a cache from before they were served downloads only the archive', async () => {
    const p = await released()
    rmSync(cachedInterfacePath(p.cacheDir, RELEASE, CONTEXT))
    p.source.calls.length = 0
    expect((await refetch(p)).verified).toContain(TAG)
    expect(p.source.calls.filter((call) => call.startsWith('download'))).toEqual([
      `download fake://${TAG}/${ARCHIVE}`,
    ])
    build(p)
  })

  test('--verify-only downloads and holds the archive, and caches nothing', async () => {
    const p = await released()
    const path = cachedInterfacePath(p.cacheDir, RELEASE, CONTEXT)
    rmSync(path)
    p.source.setBytes(TAG, ARCHIVE, 'not the archive')
    expect((await refetch(p, { verifyOnly: true })).failures).toEqual([
      expect.stringContaining(`${TAG}: ${ARCHIVE} downloaded with sha256:`),
    ])
    expect(() => readFileSync(path)).toThrow()
  })

  test('refuses an archive that does not hash to its digest', async () => {
    const p = await released()
    rmSync(cachedInterfacePath(p.cacheDir, RELEASE, CONTEXT))
    p.source.setBytes(TAG, ARCHIVE, 'not the archive')
    expect((await refetch(p)).failures).toEqual([
      expect.stringContaining(`${TAG}: ${ARCHIVE} downloaded with sha256:`),
    ])
  })

  test('refuses an archive whose interface schemas are not the tree’s', async () => {
    const p = await released()
    const [schema] = published(p).flatMap((found) => (found.tag === TAG ? [found.schema] : []))
    const archive = (files: { [file: string]: string }): Buffer => {
      const parent = mkdtempSync(join(tmpdir(), 'musher-interfaces-test-'))
      try {
        for (const [file, contents] of Object.entries(files)) {
          Bun.spawnSync(['mkdir', '-p', join(parent, 'agent-v2', 'interfaces')])
          writeFileSync(join(parent, 'agent-v2', 'interfaces', file), contents)
        }
        return deterministicArchive(parent, 'agent-v2')
      } finally {
        rmSync(parent, { recursive: true, force: true })
      }
    }
    if (schema === undefined) throw new Error(`${TAG} published no interface schema`)
    const bytes = schema.bytes.toString('utf8')

    expect([...archivedInterfaces(archive({ [CONTEXT]: bytes }), RELEASE, [schema])]).toEqual([
      [CONTEXT, schema.bytes],
    ])
    for (const [files, problem] of [
      [{ [CONTEXT]: '{}' }, /agent-context\.schema\.json has sha256 [0-9a-f]{64}, but the tree/],
      [{ 'other.schema.json': bytes }, /agent-context\.schema\.json has sha256 <absent>/],
      [{ [CONTEXT]: bytes, 'other.schema.json': '{}' }, /other\.schema\.json has .* <absent>/],
    ] as const)
      expect(() => archivedInterfaces(archive(files), RELEASE, [schema])).toThrow(problem)
    expect(() => archivedInterfaces(Buffer.from('no archive'), RELEASE, [schema])).toThrow(
      /cannot read agent-v2\/interfaces\/ in its archive/,
    )

    // And as the fetch reports it: a published archive of other bytes, under its own digest.
    rmSync(cachedInterfacePath(p.cacheDir, RELEASE, CONTEXT))
    const forged = archive({ [CONTEXT]: '{}' })
    p.source.setBytes(TAG, ARCHIVE, forged).setDigest(TAG, ARCHIVE, `sha256:${sha256(forged)}`)
    expect((await refetch(p)).failures).toEqual([
      expect.stringContaining(`${TAG}: its archive's agent-v2/interfaces/${CONTEXT} has sha256`),
    ])
  })
})

describe('releasedInterfaces', () => {
  test('refuses a tag whose tree is not the one the ledger records', async () => {
    const p = await released()
    const [recorded] = taggedEntries(p.fx.root, readLedger(p.fx.root))
    if (recorded === undefined) throw new Error('nothing is released')
    const entry = { ...recorded.entry, tree: '0'.repeat(40) }
    expect(() => releasedInterfaces(p.fx.root, { ...recorded, entry })).toThrow(
      /agent\/v2\.0\.0: .* at the tag, but published\.json records 0{40}/,
    )
  })

  test('refuses a schema whose $id is not the address its path gives it', async () => {
    const p = await released()
    const paths = `${AGENT.interfaces}/${CONTEXT}`
    p.fx.writeFile(paths, interfaceSchema('agent', 'elsewhere.schema.json', 'Moved'))
    p.fx.commit('feat(agent): an address that is not the file’s')
    p.fx.tag('agent/v2.2.0')
    const release = { tag: 'agent/v2.2.0', family: 'agent', major: 'v2', version: '2.2.0' }
    const entry = { path: AGENT.dir, tree: p.fx.treeId('HEAD', AGENT.dir), bundleSha256: null }
    expect(() => releasedInterfaces(p.fx.root, { release, entry })).toThrow(
      'agent/v2/elsewhere", but it is served at https://specifications.musher.dev/agent/v2/agent-context',
    )
  })
})
