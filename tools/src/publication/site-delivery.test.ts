/** How the site is served and found: its response headers, the sitemap, robots.txt and llms.txt. */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { familyPaths } from '../lib/layout.ts'
import type { FixtureRepo } from '../testing/fixture.ts'
import { parseHeaders, readSite, resolve, servedPaths, siteFixtures } from '../testing/site.ts'
import { assembleSite, type HeaderRule, renderHeaders } from './site.ts'

const COMPONENT = familyPaths('component', 'v1')
const { fixture, released, p, release } = siteFixtures()

describe('the delivery of the site', () => {
  // ---------------------------------------------------------------------------
  // The cache contract. Cloudflare Pages merges every matching rule and
  // comma-joins duplicate header names, so `_headers` is only correct if no two
  // rules that match the same path set the same header.
  // ---------------------------------------------------------------------------

  test('no published path draws the same header from two rules', async () => {
    const fx = await released()
    await release(
      fx,
      'component',
      'v1',
      '1.1.0',
      fx.bundleDoc('component', 'v1', { minProperties: 1 }),
    )
    fx.writeSources('listing', 'v1', fx.bundleDoc('listing', 'v1'))
    fx.commit('feat(listing): an untagged family')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const rules = parseHeaders(readSite(fx, '_headers'))

    for (const path of servedPaths(join(fx.root, 'site'))) {
      for (const [name, values] of resolve(rules, path)) {
        expect(`${path} ${name}: ${values.length}`).toBe(`${path} ${name}: 1`)
      }
    }
  })

  test('a release costs no header rule once its major has one', async () => {
    // Regression: one rule per release took the live file past its budget.
    const fx = await released()
    const site = join(fx.root, 'site')
    assembleSite({ repoRoot: fx.root, siteDir: site })
    const before = parseHeaders(readSite(fx, '_headers')).length

    await release(
      fx,
      'component',
      'v1',
      '1.1.0',
      fx.bundleDoc('component', 'v1', { minProperties: 1 }),
    )
    assembleSite({ repoRoot: fx.root, siteDir: site })
    const rules = parseHeaders(readSite(fx, '_headers'))

    expect(rules).toHaveLength(before)
    for (const version of ['v1.0.0', 'v1.1.0'])
      expect(
        resolve(rules, `/component/${version}/component.schema.json`).get('Cache-Control'),
      ).toEqual(['public, max-age=31536000, immutable'])
    // Another major is not this one's: `v1.*` must not reach `v10`.
    expect(
      resolve(rules, '/component/v10.0.0/component.schema.json').get('Cache-Control'),
    ).toBeUndefined()
  })

  test('a pinned path is immutable and its alias is not', async () => {
    const fx = await released()

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const rules = parseHeaders(readSite(fx, '_headers'))

    expect(resolve(rules, '/component/v1.0.0/component.schema.json').get('Cache-Control')).toEqual([
      'public, max-age=31536000, immutable',
    ])
    expect(resolve(rules, '/component/v1/component.schema.json').get('Cache-Control')).toEqual([
      'public, max-age=300, must-revalidate',
    ])
  })

  test('a checksum sidecar inherits its release immutability and its own type', async () => {
    const fx = await released()

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const sidecar = resolve(
      parseHeaders(readSite(fx, '_headers')),
      '/component/v1.0.0/component.schema.json.sha256',
    )

    expect(sidecar.get('Cache-Control')).toEqual(['public, max-age=31536000, immutable'])
    expect(sidecar.get('Content-Type')).toEqual(['text/plain; charset=utf-8'])
  })

  test('every schema is served cross-origin as application/schema+json', async () => {
    const fx = await released()

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const rules = parseHeaders(readSite(fx, '_headers'))

    // README tells editors and browser-based validators to fetch these URLs.
    for (const path of servedPaths(join(fx.root, 'site'))) {
      expect(resolve(rules, path).get('Access-Control-Allow-Origin')).toEqual(['*'])
    }
    for (const path of [
      '/component/v1/component.schema.json',
      '/component/v1.0.0/component.schema.json',
    ]) {
      expect(resolve(rules, path).get('Content-Type')).toEqual([
        'application/schema+json; charset=utf-8',
      ])
    }
  })

  test('the rule budget fails the build before Cloudflare rejects the file', () => {
    const rules: HeaderRule[] = Array.from({ length: 91 }, (_, index) => ({
      source: `/component/v1.0.${index}/*`,
      headers: ['Cache-Control: public, max-age=31536000, immutable'],
    }))

    expect(() => renderHeaders(rules.slice(0, 90))).not.toThrow()
    expect(() => renderHeaders(rules)).toThrow(/budget is 90/)
  })

  test('no GitHub Pages artifact is published', () => {
    const fx = fixture()
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1'))
    fx.setManifest({ [COMPONENT.manifestKey]: '0.0.0' })
    fx.commit('feat(component): initial')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })

    // CNAME never did anything on an Actions-published Pages site, and on
    // Cloudflare it would be served as a static file at /CNAME.
    expect(() => readSite(fx, 'CNAME')).toThrow()
    expect(() => readSite(fx, '.nojekyll')).toThrow()
  })

  // ---------------------------------------------------------------------------
  // Discovery: the sitemap, robots.txt, llms.txt and each page's head.
  // ---------------------------------------------------------------------------

  /** A site with a released family, an untagged one and a prose-only core. */
  async function discoverySite(): Promise<FixtureRepo> {
    const fx = fixture()
    p().releaseCore('1.0.0', '## <a id="scope"></a>1. Core released prose\n')
    await release(fx, 'component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))
    fx.writeSources('listing', 'v1', fx.bundleDoc('listing', 'v1'))
    fx.commit('feat(listing): an untagged family')
    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    return fx
  }

  const ORIGIN = 'https://specifications.musher.dev'

  /** A served path as the URL a reader requests: `/x/index.html` is `/x/`. */
  function pageUrl(path: string): string {
    return `${ORIGIN}${path.replace(/index\.html$/, '')}`
  }

  function sitemapUrls(fx: FixtureRepo): string[] {
    return [...readSite(fx, 'sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(
      (m) => m[1] as string,
    )
  }

  test('every emitted HTML page but the not-found page is in the sitemap, and nothing else is', async () => {
    const fx = await discoverySite()
    const pages = servedPaths(join(fx.root, 'site')).filter((path) => path.endsWith('.html'))
    const expected = pages.filter((path) => path !== '/404.html').map(pageUrl)
    const urls = sitemapUrls(fx)

    // Prose-only, pinned, alias and untagged pages all reach it.
    expect(expected).toContain(`${ORIGIN}/reference/core/v1/spec/`)
    expect(expected).toContain(`${ORIGIN}/reference/component/v1.0.0/`)
    expect(expected).toContain(`${ORIGIN}/reference/listing/v1/`)
    expect([...urls].sort()).toEqual([...expected].sort())
    expect(new Set(urls).size).toBe(urls.length)
    expect(urls).not.toContain(`${ORIGIN}/404.html`)
  })

  test('the sitemap is a urlset of absolute URLs with no invented lastmod', async () => {
    const fx = await discoverySite()
    const sitemap = readSite(fx, 'sitemap.xml')

    expect(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true)
    expect(sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    expect(sitemap).not.toContain('<lastmod>')
    for (const url of sitemapUrls(fx)) expect(url.startsWith(`${ORIGIN}/`)).toBe(true)
  })

  test('robots.txt allows every path and names the sitemap', async () => {
    const fx = await discoverySite()
    const robots = readSite(fx, 'robots.txt')

    expect(robots).toContain('User-agent: *\nAllow: /\n')
    expect(robots).not.toContain('Disallow')
    expect(robots).toContain(`Sitemap: ${ORIGIN}/sitemap.xml\n`)
  })

  test('llms.txt links each specification and schema, in the shape llms.txt prescribes', async () => {
    const fx = await discoverySite()
    const llms = readSite(fx, 'llms.txt')
    const lines = llms.split('\n')

    expect(lines[0]).toBe('# Musher specifications')
    expect(lines[2]?.startsWith('> ')).toBe(true)
    expect(llms).toContain('## Specifications\n')
    expect(llms).toContain('## JSON Schemas\n')
    expect(llms).toContain(`(${ORIGIN}/reference/core/v1/spec/)`)
    expect(llms).toContain(`(${ORIGIN}/reference/component/v1/spec/)`)
    expect(llms).toContain(`(${ORIGIN}/component/v1/component.schema.json)`)
    expect(llms).toContain(`(${ORIGIN}/listing/v1/listing.schema.json)`)
    // Every link on this origin names a path the build served.
    const site = new Set(servedPaths(join(fx.root, 'site')).map(pageUrl))
    for (const [, url] of llms.matchAll(/\]\(([^)]+)\)/g)) {
      if (url?.startsWith(ORIGIN))
        expect(`${url} served: ${site.has(url)}`).toBe(`${url} served: true`)
    }
  })

  test('every page names its own sitemap URL as canonical and carries a description', async () => {
    const fx = await discoverySite()
    const pages = servedPaths(join(fx.root, 'site')).filter((path) => path.endsWith('.html'))

    for (const path of pages) {
      const html = readFileSync(join(fx.root, 'site', ...path.split('/')), 'utf8')
      expect(html).toMatch(/<meta name="description" content="[^"]+">/)
      const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1]
      // The not-found page is served at whatever path missed, so it names none.
      expect(`${path} → ${canonical}`).toBe(
        `${path} → ${path === '/404.html' ? undefined : pageUrl(path)}`,
      )
    }
  })

  test('the discovery files keep the default type and cache policy, under open CORS', async () => {
    const fx = await discoverySite()
    const rules = parseHeaders(readSite(fx, '_headers'))

    for (const path of ['/robots.txt', '/sitemap.xml', '/llms.txt']) {
      expect(resolve(rules, path).get('Content-Type')).toBeUndefined()
      expect(resolve(rules, path).get('Cache-Control')).toBeUndefined()
      expect(resolve(rules, path).get('Access-Control-Allow-Origin')).toEqual(['*'])
    }
  })
})
