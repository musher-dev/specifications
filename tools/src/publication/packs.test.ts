/**
 * Packs beside the releases of one family made before them (docs/adr/0091 §7,
 * §9): how each is fetched, and what the site serves at which address.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { interfaceUrl } from '../lib/layout.ts'
import { interfaceSchema } from '../testing/interfaces.ts'
import {
  CONTEXT,
  releaseAgentMajorInPack,
  releaseBeforePacks,
  releaseComponentInPack,
  releaseFirstPack,
} from '../testing/pack.ts'
import type { Pipeline } from '../testing/pipeline.ts'
import { parseHeaders, readSite, resolve, servedPaths } from '../testing/site.ts'
import { pipelineTemplate } from '../testing/template.ts'
import { cachedBundlePath, fetchReleases, readPendingReleases } from './fetch.ts'
import { releasedInterfaces } from './interfaces.ts'
import { type RecordedRelease, readLedger, taggedEntries } from './ledger.ts'
import { aliasUrl, pinnedInterfaceUrl, pinnedUrl, stampId } from './releases.ts'
import { assembleSite } from './site.ts'

const ORIGIN = 'https://specifications.musher.dev'
const PACK_ARCHIVE = 'specifications-pack-v2.20.0.tar.gz'

const pipelines: Pipeline[] = []

afterEach(() => {
  for (const p of pipelines.splice(0)) p.fx.cleanup()
})

function build(p: Pipeline, name = 'site'): string {
  const siteDir = join(p.fx.root, name)
  assembleSite({ repoRoot: p.fx.root, siteDir, cacheDir: p.cacheDir })
  return siteDir
}

/** The older releases, fetched and assembled into `site-before`, then the first pack. */
const firstPack = pipelineTemplate(async (p) => {
  releaseBeforePacks(p)
  await p.fetch()
  build(p, 'site-before')
  releaseFirstPack(p)
})

/** Those, and the packs 2.21.0 and 3.0.0, fetched and assembled into `site`. */
const everyPack = pipelineTemplate(async (p) => {
  releaseBeforePacks(p)
  releaseFirstPack(p)
  releaseComponentInPack(p)
  releaseAgentMajorInPack(p)
  await p.fetch()
  build(p)
})

async function copyOf(template: typeof firstPack): Promise<Pipeline> {
  const p = await template()
  pipelines.push(p)
  return p
}

function recorded(p: Pipeline, tag: string, family: string): RecordedRelease {
  const found = taggedEntries(p.fx.root, readLedger(p.fx.root)).find(
    ({ release }) => release.tag === tag && release.family === family,
  )
  if (found === undefined) throw new Error(`${tag} does not hold ${family}`)
  return found
}

const downloads = (p: Pipeline) => p.source.calls.filter((call) => call.startsWith('download'))

describe('the site, with packs', () => {
  test('serves each pack at its own addresses, beside every older one', async () => {
    const p = await copyOf(everyPack)
    const files = servedPaths(join(p.fx.root, 'site')).filter((path) => !path.endsWith('.html'))
    const withSidecar = (path: string) => [path, `${path}.sha256`]
    const packed = ['2.20.0', '2.21.0', '3.0.0'].flatMap((version) =>
      [
        'agent/agent-context',
        'agent/agent.schema.json',
        'component/component.schema.json',
        'core/registry/terms',
      ].flatMap((file) => withSidecar(`/releases/v${version}/${file}`)),
    )
    expect([...files].sort()).toEqual(
      [
        ...packed,
        ...withSidecar('/agent/v2.1.0/agent-context'),
        ...withSidecar('/agent/v2.1.0/agent.schema.json'),
        ...withSidecar('/component/v2.1.0/component.schema.json'),
        ...withSidecar('/core/v2.1.0/registry/terms'),
        '/agent/v2/agent-context',
        '/agent/v2/agent.schema.json',
        '/agent/v3/agent-context',
        '/agent/v3/agent.schema.json',
        '/component/v2/component.schema.json',
        '/core/v2/registry/terms',
        '/agent/versions.json',
        '/component/versions.json',
        '/core/versions.json',
        '/catalog.json',
        '/llms.txt',
        '/published.json',
        '/robots.txt',
        '/sitemap.xml',
      ].sort(),
    )
    const pinned = readSite(p.fx, 'releases', 'v3.0.0', 'component', 'component.schema.json')
    expect(JSON.parse(pinned).$id).toBe(`${ORIGIN}/releases/v3.0.0/component/component.schema.json`)
  })

  test('an alias serves the newest release, of either kind, that holds its major', async () => {
    const p = await copyOf(everyPack)
    const alias = (family: string, major: string) =>
      readSite(p.fx, family, major, `${family}.schema.json`)
    const packed = (version: string, family: string) =>
      readSite(p.fx, 'releases', `v${version}`, family, `${family}.schema.json`)

    for (const [family, major, version] of [
      ['component', 'v2', '3.0.0'],
      ['agent', 'v3', '3.0.0'],
      // Agent left v2 in pack 3.0.0, so its v2 stays at the last pack that held it.
      ['agent', 'v2', '2.21.0'],
    ] as const)
      expect(alias(family, major)).toBe(stampId(packed(version, family), aliasUrl(family, major)))
    expect(readSite(p.fx, 'agent', 'v2', 'agent-context')).toBe(
      interfaceSchema('agent', CONTEXT, 'Context, in a pack'),
    )
    expect(readSite(p.fx, 'agent', 'v3', 'agent-context')).toBe(
      interfaceSchema('agent', CONTEXT, 'Context, third major', 'v3'),
    )
  })

  test('an alias still serves an older release until a pack is published', async () => {
    const p = await copyOf(firstPack)
    p.source.setDraft('v2.20.0', true)
    const pending = await fetchReleases(p.fx.root, p.source, p.cacheDir, { allowPending: true })
    expect(pending).toMatchObject({ failures: [], pending: ['v2.20.0'] })
    expect([...readPendingReleases(p.cacheDir)]).toEqual(['v2.20.0'])
    const siteDir = join(p.fx.root, 'site')
    assembleSite({ repoRoot: p.fx.root, siteDir, cacheDir: p.cacheDir, allowPending: true })
    expect(servedPaths(siteDir).filter((path) => path.includes('/releases/'))).toEqual([])
    expect(readSite(p.fx, 'agent', 'v2', 'agent-context')).toContain('released alone')
  })

  test('a pack changes no byte at an address of an older release', async () => {
    const p = await copyOf(firstPack)
    await p.fetch()
    const site = build(p)
    const before = join(p.fx.root, 'site-before')
    const older = servedPaths(before).filter((path) => path.includes('/v2.1.0/'))
    // A bundle and a context, a bundle, and a registry schema; and their pages.
    expect(older).toHaveLength(8 + 7)
    for (const path of older)
      expect(readFileSync(join(site, path)).equals(readFileSync(join(before, path)))).toBe(true)
    // Nothing that was served has gone.
    const after = new Set(servedPaths(site))
    expect(servedPaths(before).filter((path) => !after.has(path))).toEqual([])
  })

  test('versions.json lists both kinds, each with its full address', async () => {
    const p = await copyOf(everyPack)
    const inventory = JSON.parse(readSite(p.fx, 'agent', 'versions.json'))
    expect(inventory.family).toBe('agent')
    expect(inventory.latest).toBe('3.0.0')
    expect(
      inventory.versions.map(
        (v: { [key: string]: unknown; interfaces: { id: string; url: string }[] }) => [
          v.version,
          v.tag,
          v.major,
          v.url,
          v.interfaces.map(({ id, url }) => [id, url]),
        ],
      ),
    ).toEqual(
      [
        ['2.1.0', 'agent/v2.1.0', undefined, 'agent/v2.1.0', 'v2'],
        ['2.20.0', 'v2.20.0', 'v2', 'releases/v2.20.0/agent', 'v2'],
        ['2.21.0', 'v2.21.0', 'v2', 'releases/v2.21.0/agent', 'v2'],
        ['3.0.0', 'v3.0.0', 'v3', 'releases/v3.0.0/agent', 'v3'],
      ].map(([version, tag, major, path, line = '']) => [
        version,
        tag,
        major,
        `${ORIGIN}/${path}/agent.schema.json`,
        [[interfaceUrl('agent', line, CONTEXT), `${ORIGIN}/${path}/agent-context`]],
      ]),
    )
    const core = JSON.parse(readSite(p.fx, 'core', 'versions.json')).versions.at(-1)
    expect(core).toMatchObject({ version: '3.0.0', tag: 'v3.0.0', major: 'v2' })
    expect(core.interfaces[0].url).toBe(`${ORIGIN}/releases/v3.0.0/core/registry/terms`)
  })

  test('a pack’s files are immutable and typed, and a pack costs no header rule', async () => {
    const p = await copyOf(firstPack)
    await p.fetch()
    build(p)
    const first = parseHeaders(readSite(p.fx, '_headers'))
    releaseComponentInPack(p)
    await p.fetch()
    const site = build(p)
    const rules = parseHeaders(readSite(p.fx, '_headers'))
    expect(rules).toEqual(first)

    const paths = servedPaths(site)
    for (const path of paths)
      for (const [name, values] of resolve(rules, path))
        expect(`${path} ${name}: ${values.length}`).toBe(`${path} ${name}: 1`)
    const packed = paths.filter((path) => path.startsWith('/releases/'))
    expect(packed).toHaveLength(2 * 8)
    for (const path of packed) {
      const headers = resolve(rules, path)
      expect(headers.get('Cache-Control')).toEqual(['public, max-age=31536000, immutable'])
      expect(headers.get('Content-Type')).toEqual([
        path.endsWith('.sha256')
          ? 'text/plain; charset=utf-8'
          : 'application/schema+json; charset=utf-8',
      ])
    }
    expect(resolve(rules, '/agent/v2/agent-context').get('Cache-Control')).toEqual([
      'public, max-age=300, must-revalidate',
    ])
  })

  test('has reference pages for each pack, which link the same pack', async () => {
    const p = await copyOf(everyPack)
    const pages = servedPaths(join(p.fx.root, 'site')).filter((path) =>
      path.startsWith('/reference/releases/v3.0.0/'),
    )
    expect(pages.sort()).toEqual([
      '/reference/releases/v3.0.0/agent/examples/index.html',
      '/reference/releases/v3.0.0/agent/index.html',
      '/reference/releases/v3.0.0/agent/spec/index.html',
      '/reference/releases/v3.0.0/component/examples/index.html',
      '/reference/releases/v3.0.0/component/index.html',
      '/reference/releases/v3.0.0/component/spec/index.html',
      '/reference/releases/v3.0.0/core/spec/index.html',
    ])
    const links = (...path: string[]) => {
      const html = readSite(p.fx, 'reference', ...path, 'spec', 'index.html')
      return [...html.matchAll(/href="([^"]*(?:agent|core)\/spec\/[^"]*)"/g)].map((m) => m[1])
    }
    const inPack = (version: string) => [
      `/reference/releases/v${version}/agent/spec/#scope`,
      `/reference/releases/v${version}/core/spec/`,
    ]
    expect(links('releases', 'v2.20.0', 'component')).toEqual(inPack('2.20.0'))
    expect(links('releases', 'v3.0.0', 'component')).toEqual(inPack('3.0.0'))
    expect(links('component', 'v2')).toEqual(inPack('3.0.0'))
    expect(links('component', 'v2.1.0')).toEqual([])
    // The version of the pack is not one of component's.
    expect(
      readSite(p.fx, 'reference', 'releases', 'v3.0.0', 'component', 'spec', 'index.html'),
    ).toContain('component v2 (release 3.0.0) specification')
  })

  test('is found through the indexes, the catalog and the sitemap', async () => {
    const p = await copyOf(everyPack)
    const site = join(p.fx.root, 'site')
    const reference = readSite(p.fx, 'reference', 'index.html')
    for (const path of ['component/', 'core/spec/'])
      expect(reference).toContain(`href="/reference/releases/v2.21.0/${path}"`)
    expect(readSite(p.fx, 'core', 'index.html')).toContain(
      'href="/reference/releases/v3.0.0/core/spec/"',
    )
    expect(readSite(p.fx, 'agent', 'index.html')).toContain(
      'href="/releases/v2.21.0/agent/agent.schema.json"',
    )
    const listed = [...readSite(p.fx, 'sitemap.xml').matchAll(/<loc>([^<]+)</g)].map((m) => m[1])
    expect(listed.sort()).toEqual(
      servedPaths(site)
        .filter((path) => path.endsWith('.html') && path !== '/404.html')
        .map((path) => `${ORIGIN}${path.replace(/index\.html$/, '')}`)
        .sort(),
    )
    // llms.txt names the moving address of each major, and no exact release.
    const llms = readSite(p.fx, 'llms.txt')
    expect(llms).toContain(`(${ORIGIN}/reference/agent/v3/)`)
    expect(llms).not.toContain('/releases/v')

    // Agent v3 was first released in a pack, whose version nothing derives it from.
    const { schemas } = JSON.parse(readSite(p.fx, 'catalog.json'))
    const entry = (name: string) => schemas.find((s: { name: string }) => s.name === name)
    expect(entry('Musher Agent Document')).toMatchObject({
      url: aliasUrl('agent', 'v3'),
      versions: { v2: aliasUrl('agent', 'v2'), v3: aliasUrl('agent', 'v3') },
    })
    expect(entry('Musher Component Document').versions).toEqual({ v2: aliasUrl('component', 'v2') })
  })

  test('refuses a family named after the path of the packs', async () => {
    const p = await copyOf(firstPack)
    p.fx.writeSources('releases', 'v1', p.fx.bundleDoc('releases', 'v1'))
    expect(() => build(p)).toThrow(/A family named releases .* reserved top-level path/)
  })
})

describe('site:fetch, for a pack', () => {
  const refetch = (p: Pipeline, options = {}) =>
    fetchReleases(p.fx.root, p.source, p.cacheDir, options)

  test('asks about a pack once, downloads each asset once, and fetches no older release', async () => {
    const p = await copyOf(firstPack)
    p.source.calls.length = 0
    const result = await refetch(p)
    expect(result.failures).toEqual([])
    expect(result.verified).toEqual(['v2.20.0'])
    expect(result.cached).toEqual(['agent/v2.1.0', 'component/v2.1.0', 'core/v2.1.0'])
    expect(p.source.calls).toEqual([
      'list',
      'release v2.20.0',
      'download fake://v2.20.0/agent.schema.json',
      'download fake://v2.20.0/component.schema.json',
      `download fake://v2.20.0/${PACK_ARCHIVE}`,
    ])

    p.source.calls.length = 0
    expect((await refetch(p)).cached).toContain('v2.20.0')
    expect(p.source.calls).toEqual(['list'])

    releaseComponentInPack(p)
    expect((await refetch(p)).verified).toEqual(['v2.21.0'])
    expect(p.source.calls.filter((call) => call.startsWith('release'))).toEqual(['release v2.21.0'])
  })

  test('downloads again only the part of a pack the cache lost', async () => {
    const p = await copyOf(firstPack)
    await p.fetch()
    const { release } = recorded(p, 'v2.20.0', 'component')
    const path = cachedBundlePath(p.cacheDir, release)
    expect(path).toBe(join(p.cacheDir, 'v2.20.0', 'component', 'component.schema.json'))
    p.fx.remove(path.slice(p.fx.root.length + 1))
    p.source.calls.length = 0
    await p.fetch()
    expect(downloads(p)).toEqual(['download fake://v2.20.0/component.schema.json'])
  })

  test('reports every part of a pack that is not what the ledger records', async () => {
    const p = await copyOf(firstPack)
    p.source.setBytes('v2.20.0', 'agent.schema.json', '{}')
    p.source.setBytes('v2.20.0', 'component.schema.json', '{}')
    p.source.setBytes('v2.20.0', PACK_ARCHIVE, 'not the archive')
    const { failures, verified } = await refetch(p)
    expect(verified).toEqual([])
    expect(failures).toEqual([
      expect.stringContaining('v2.20.0: agent.schema.json downloaded with sha256'),
      expect.stringContaining('v2.20.0: component.schema.json downloaded with sha256'),
      expect.stringContaining(`v2.20.0: ${PACK_ARCHIVE} downloaded with sha256:`),
    ])
    p.source.removeAsset('v2.20.0', 'agent.schema.json').removeAsset('v2.20.0', PACK_ARCHIVE)
    expect((await refetch(p)).failures).toEqual([
      `v2.20.0: the GitHub release has no ${PACK_ARCHIVE} asset`,
      'v2.20.0: the GitHub release has no agent.schema.json asset',
    ])
    expect(() => build(p)).toThrow(/v2\.20\.0: no verified release asset/)
  })

  test('refuses a pack on GitHub that the ledger does not record', async () => {
    const p = await copyOf(firstPack)
    p.source.publish('v2.30.0', {})
    p.source.publish('v2.31.0', {}, { draft: true })
    expect((await refetch(p)).failures).toEqual([
      expect.stringContaining('v2.30.0: published on GitHub but absent from published.json'),
    ])
  })
})

describe('the addresses of a pack', () => {
  test('come after a word that says it is a release', async () => {
    const p = await copyOf(everyPack)
    const agent = recorded(p, 'v3.0.0', 'agent')
    expect(agent.release.major).toBe('v3')
    expect(pinnedUrl(agent.release)).toBe(`${ORIGIN}/releases/v3.0.0/agent/agent.schema.json`)
    expect(pinnedInterfaceUrl(agent.release, CONTEXT)).toBe(
      `${ORIGIN}/releases/v3.0.0/agent/agent-context`,
    )
    // The `$id` of an interface schema is its alias, in a pack as before it.
    expect(releasedInterfaces(p.fx.root, agent).map(({ id }) => id)).toEqual([
      `${ORIGIN}/agent/v3/agent-context`,
    ])
  })
})
