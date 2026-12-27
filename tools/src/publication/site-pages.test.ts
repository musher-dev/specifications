/** The pages the site is read through: the reference, the indexes, and a family without a schema. */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CORE_FAMILY, familyPaths } from '../lib/layout.ts'
import { parseHeaders, readSite, resolve, servedPaths, siteFixtures } from '../testing/site.ts'
import { assembleSite } from './site.ts'

const COMPONENT = familyPaths('component', 'v1')
const CORE = familyPaths(CORE_FAMILY, 'v1')
const { fixture, released, p, release } = siteFixtures()

describe('the pages of the site', () => {
  // ---------------------------------------------------------------------------
  // The generated reference.
  // ---------------------------------------------------------------------------

  const PROSE = '## <a id="scope"></a>1. Released prose\n'
  const DRAFT = '## <a id="scope"></a>1. Unreleased prose\n'

  test('the reference describes the tag the alias serves, not the working tree', async () => {
    // The bug this rules out is invisible today: with no tags, a reference
    // built from the working tree passes everything and starts lying on the
    // first release.
    const fx = fixture()
    fx.writeFile(COMPONENT.spec, PROSE)
    await release(
      fx,
      'component',
      'v1',
      '1.0.0',
      fx.bundleDoc('component', 'v1', {
        properties: { released: { type: 'string', description: 'shipped in 1.0.0' } },
      }),
    )

    fx.writeFile(COMPONENT.spec, DRAFT)
    fx.writeSources(
      'component',
      'v1',
      fx.bundleDoc('component', 'v1', {
        properties: { unreleased: { type: 'string', description: 'only on main' } },
      }),
    )
    fx.commit('feat(component): add a field that is not released')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })

    for (const version of ['v1', 'v1.0.0']) {
      const reference = readSite(fx, 'reference', 'component', version, 'index.html')
      expect(reference).toContain('released')
      expect(reference).not.toContain('only on main')
      const prose = readSite(fx, 'reference', 'component', version, 'spec', 'index.html')
      expect(prose).toContain('Released prose')
      expect(prose).not.toContain('Unreleased prose')
    }
  })

  test('released references follow pinned dependencies after a newer core release', async () => {
    const fx = fixture()
    fx.writeFile(COMPONENT.spec, 'See [core](../../core/v1/spec.md).\n')
    await release(fx, 'component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))
    p().releaseCore('1.1.0')
    await p().fetch()
    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    for (const version of ['v1', 'v1.0.0']) {
      const html = readSite(fx, 'reference', 'component', version, 'spec', 'index.html')
      expect(html).toContain('href="/reference/core/v1.0.0/spec/"')
      expect(html).not.toContain('href="/reference/core/v1/spec/"')
    }
    const home = readSite(fx, 'index.html')
    expect(home).toContain('Define a reusable workload')
    expect(home).toContain('Document format: v1')
    expect(home).toContain('Set up your editor')
  })

  test('an untagged family renders from the working tree', () => {
    const fx = fixture()
    fx.writeFile(COMPONENT.spec, PROSE)
    fx.writeSources(
      'component',
      'v1',
      fx.bundleDoc('component', 'v1', { properties: { drafted: { type: 'string' } } }),
    )
    fx.commit('feat(component): draft')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    expect(readSite(fx, 'reference', 'component', 'v1', 'index.html')).toContain('drafted')
  })

  test('no reference path draws a Cache-Control header', async () => {
    const fx = fixture()
    fx.writeFile(COMPONENT.spec, PROSE)
    await release(fx, 'component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))

    const site = join(fx.root, 'site')
    assembleSite({ repoRoot: fx.root, siteDir: site })
    const rules = parseHeaders(readFileSync(join(site, '_headers'), 'utf8'))

    const referencePaths = servedPaths(site).filter((path) => path.startsWith('/reference/'))
    expect(referencePaths.length).toBeGreaterThan(0)
    for (const path of referencePaths) {
      expect(resolve(rules, path).get('Cache-Control')).toBeUndefined()
      // The shape rule still reaches them, which is what makes them fetchable.
      expect(resolve(rules, path).get('Access-Control-Allow-Origin')).toEqual(['*'])
    }
  })

  test('the reference costs no header rules, however many versions it renders', async () => {
    const fx = fixture()
    fx.writeFile(COMPONENT.spec, PROSE)
    await release(fx, 'component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))
    await release(fx, 'component', 'v1', '1.1.0', fx.bundleDoc('component', 'v1'))
    await release(fx, 'component', 'v1', '1.2.0', fx.bundleDoc('component', 'v1'))

    const site = join(fx.root, 'site')
    assembleSite({ repoRoot: fx.root, siteDir: site })
    expect(readFileSync(join(site, '_headers'), 'utf8')).not.toContain('/reference')
    expect(servedPaths(site).filter((p) => p.startsWith('/reference/')).length).toBeGreaterThan(3)
  })

  test('the examples page carries every example, verbatim, from the same ref', async () => {
    const fx = fixture()
    fx.writeFile(COMPONENT.spec, PROSE)
    fx.writeFile(`${COMPONENT.examples}/minimal.yaml`, 'kind: COMPONENT # released\n')
    await release(fx, 'component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))

    // Move both the example and add a second one on main.
    fx.writeFile(`${COMPONENT.examples}/minimal.yaml`, 'kind: COMPONENT # on main\n')
    fx.writeFile(`${COMPONENT.examples}/extra.yaml`, 'kind: COMPONENT # new\n')
    fx.commit('docs(component): revise the examples')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })

    const pinned = readSite(fx, 'reference', 'component', 'v1.0.0', 'examples', 'index.html')
    expect(pinned).toContain('kind: COMPONENT # released')
    expect(pinned).not.toContain('on main')
    expect(pinned).not.toContain('extra.yaml')

    const alias = readSite(fx, 'reference', 'component', 'v1', 'examples', 'index.html')
    expect(alias).toContain('kind: COMPONENT # released')
  })

  test('a family with no examples gets no examples page and no link to one', () => {
    const fx = fixture()
    fx.writeFile(COMPONENT.spec, PROSE)
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1'))
    fx.commit('feat(component): a family with no examples')

    const site = join(fx.root, 'site')
    assembleSite({ repoRoot: fx.root, siteDir: site })
    expect(servedPaths(site)).not.toContain('/reference/component/v1/examples/index.html')
    expect(readSite(fx, 'reference', 'component', 'v1', 'index.html')).not.toContain(
      'href="/reference/component/v1/examples/"',
    )
  })

  test('a family named after the reference namespace is refused by name', () => {
    const fx = fixture()
    fx.writeSources('reference', 'v1', fx.bundleDoc('reference', 'v1'))
    fx.commit('feat: a family that would collide')
    expect(() => assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })).toThrow(
      /reserved top-level path/,
    )
  })

  // ---------------------------------------------------------------------------
  // The human entry point.
  // ---------------------------------------------------------------------------

  test('the root index names every family and its alias', async () => {
    const fx = await released()
    fx.writeSources('listing', 'v1', fx.bundleDoc('listing', 'v1'))
    fx.commit('feat(listing): an untagged family')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const index = readSite(fx, 'index.html')

    expect(index).toContain('href="/component/v1/component.schema.json"')
    expect(index).toContain('href="/listing/v1/listing.schema.json"')
    // The prose link resolves at the ref the alias actually serves.
    expect(index).toContain(`/blob/component/v1.0.0/${COMPONENT.spec}`)
    expect(index).toContain(`/blob/main/${familyPaths('listing', 'v1').spec}`)
  })

  test('the root index links the newest major, while the older one keeps serving', async () => {
    const fx = await released()
    fx.writeFamilySkeleton('component', 'v2')
    fx.writeFile(familyPaths('component', 'v2').spec, fx.kindSpec('component'))
    fx.writeSources('component', 'v2', fx.bundleDoc('component', 'v2'))
    fx.commit('feat(component)!: a new major')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const index = readSite(fx, 'index.html')

    expect(index).toContain('href="/component/v2/component.schema.json"')
    expect(index).not.toContain('href="/component/v1/component.schema.json"')
    expect(readSite(fx, 'component', 'v1', 'component.schema.json')).toContain('/component/v1/')
  })

  test('a family index lists every published version with its checksum', async () => {
    const fx = await released()
    await release(
      fx,
      'component',
      'v1',
      '1.1.0',
      fx.bundleDoc('component', 'v1', { minProperties: 1 }),
    )

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const page = readSite(fx, 'component', 'index.html')
    const inventory = JSON.parse(readSite(fx, 'component', 'versions.json'))

    for (const version of inventory.versions) {
      expect(page).toContain(`/component/v${version.version}/component.schema.json`)
      expect(page).toContain(version.sha256)
    }
    expect(page).toContain('versions.json')
  })

  test('a family index says plainly that an untagged family has released nothing', () => {
    const fx = fixture()
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1'))
    fx.setManifest({ [COMPONENT.manifestKey]: '0.0.0' })
    fx.commit('feat(component): initial')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const page = readSite(fx, 'component', 'index.html')

    expect(page).toContain('Nothing has been released')
    // versions.json is not written for such a family, so it must not be linked.
    expect(page).not.toContain('versions.json')
  })

  test('a not-found page is published', async () => {
    const fx = fixture()
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1'))
    fx.setManifest({ [COMPONENT.manifestKey]: '0.0.0' })
    fx.commit('feat(component): initial')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })

    expect(readSite(fx, '404.html')).toContain('Not found')
  })

  // ---------------------------------------------------------------------------
  // A family that ships no schema (core, docs/adr/0022).
  // ---------------------------------------------------------------------------

  test('a schema-less family publishes prose pages only, from its tag, with no header rule', async () => {
    const fx = fixture()
    p().releaseCore('1.0.0', '## <a id="scope"></a>1. Core released prose\n')
    await release(fx, 'component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))
    fx.writeFile(CORE.spec, '## <a id="scope"></a>1. Core draft prose\n')
    fx.commit('docs(core): an unreleased edit')

    const site = join(fx.root, 'site')
    const result = assembleSite({ repoRoot: fx.root, siteDir: site })
    const served = servedPaths(site)

    // Prose for the major version and for the release, and a family index.
    for (const path of [
      '/reference/core/v1/spec/index.html',
      '/reference/core/v1.0.0/spec/index.html',
      '/core/index.html',
    ]) {
      expect(served).toContain(path)
    }
    // No field reference, no examples, no alias, no pinned path, no inventory.
    const coreServed = served.filter(
      (p) => p.startsWith('/core/') || p.startsWith('/reference/core/'),
    )
    expect(coreServed.sort()).toEqual([
      '/core/index.html',
      '/reference/core/v1.0.0/spec/index.html',
      '/reference/core/v1/spec/index.html',
    ])
    expect(result.pinned).toBe(1)
    expect(result.aliases).toBe(1)

    // The major version serves its newest tag, not main.
    const line = readSite(fx, 'reference', 'core', 'v1', 'spec', 'index.html')
    expect(line).toContain('Core released prose')
    expect(line).not.toContain('Core draft prose')
    expect(line).not.toContain('JSON Schema')
    expect(line).not.toContain('Field reference')

    // The cache contract never mentions core, and no core path draws Cache-Control.
    const headers = readSite(fx, '_headers')
    expect(headers).not.toContain('core')
    const rules = parseHeaders(headers)
    for (const path of coreServed) {
      expect(resolve(rules, path).get('Cache-Control')).toBeUndefined()
    }

    const index = readSite(fx, 'index.html')
    expect(index).toContain('href="/core/"')
    expect(index).toContain('href="/reference/core/v1/spec/"')
    expect(index).not.toContain('/core/v1/core.schema.json')
    const familyIndex = readSite(fx, 'core', 'index.html')
    expect(familyIndex).toContain('href="/reference/core/v1.0.0/spec/"')
    expect(familyIndex).not.toContain('versions.json')
    expect(readSite(fx, 'reference', 'index.html')).toContain('href="/reference/core/v1/spec/"')
  })

  test('an untagged schema-less family renders its prose from the working tree', () => {
    const fx = fixture()
    fx.writeCoreSkeleton('v1', '## <a id="envelope"></a>2. Core envelope draft\n')
    fx.writeFile(
      COMPONENT.spec,
      '## <a id="scope"></a>1. Scope\n\nSee [core v1 §2](../../core/v1/spec.md#envelope).\n',
    )
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1'))
    fx.commit('feat(core): the base family')

    const site = join(fx.root, 'site')
    assembleSite({ repoRoot: fx.root, siteDir: site })

    expect(readSite(fx, 'reference', 'core', 'v1', 'spec', 'index.html')).toContain(
      'Core envelope draft',
    )
    expect(readSite(fx, 'core', 'index.html')).toContain('Nothing has been released')
    expect(servedPaths(site)).not.toContain('/reference/core/v1/index.html')
    // A kind family citing core stays on this origin.
    expect(readSite(fx, 'reference', 'component', 'v1', 'spec', 'index.html')).toContain(
      'href="/reference/core/v1/spec/#envelope"',
    )
    // Authors encounter the reusable workload before shared implementation rules.
    const index = readSite(fx, 'index.html')
    expect(index.indexOf('href="/component/"')).toBeLessThan(index.indexOf('href="/core/"'))
  })
})
