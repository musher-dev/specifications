/**
 * The publication guarantees, stated as tests.
 *
 * `README.md` tells automation that an exact-version URL is "Immutable
 * forever". Before this suite existed, nothing checked that: the site tree was
 * wiped and rebuilt from the working tree on every push, so a pinned path both
 * moved when `main` moved and vanished when a newer version shipped. The first
 * two tests here are the ones that catch each of those.
 */
import { describe, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { canonicalJson, familyPaths, LayoutError } from '../lib/layout.ts'
import { pinnedBundle } from '../schema/bundle.ts'
import { gitReader } from '../schema/sources.ts'
import { readSite, servedPaths, siteFixtures, thrown } from '../testing/site.ts'
import { cachedBundlePath, fetchReleases } from './fetch.ts'
import { LEDGER_FILE, type LedgerEntry, readLedger, serializeLedger } from './ledger.ts'
import { aliasUrl, sha256, stampId } from './releases.ts'
import { assembleSite } from './site.ts'

const COMPONENT = familyPaths('component', 'v1')
const { fixture, released, p, release } = siteFixtures()

describe('assembleSite', () => {
  test('a ref carrying no spec.md renders no prose page and offers no link to one', () => {
    const fx = fixture()
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1'))
    fx.commit('feat(component): a bundle with no prose beside it')

    const site = join(fx.root, 'site')
    assembleSite({ repoRoot: fx.root, siteDir: site })
    expect(servedPaths(site)).not.toContain('/reference/component/v1/spec/index.html')
    // Not a bare '/spec/' or 'spec.md': the GitHub source link to the prose may
    // legitimately remain. What must be absent is the on-origin page.
    expect(readSite(fx, 'reference', 'component', 'v1', 'index.html')).not.toContain(
      'href="/reference/component/v1/spec/"',
    )
  })

  test('a pending release is left out under ALLOW_PENDING_RELEASES, and fails the build without it', async () => {
    const fx = await released()
    p().releaseKind(
      'component',
      'v1',
      '1.1.0',
      fx.bundleDoc('component', 'v1', { minProperties: 1 }),
    )
    p().source.setDraft('component/v1.1.0', true)
    const fetched = await fetchReleases(fx.root, p().source, p().cacheDir, { allowPending: true })
    expect(fetched.pending).toEqual(['component/v1.1.0'])

    const site = join(fx.root, 'site')
    assembleSite({ repoRoot: fx.root, siteDir: site, cacheDir: p().cacheDir, allowPending: true })
    const served = servedPaths(site)
    expect(served).toContain('/component/v1.0.0/component.schema.json')
    expect(served).not.toContain('/component/v1.1.0/component.schema.json')
    const versions = readSite(fx, 'component', 'versions.json')
    expect(versions).toContain('1.0.0')
    expect(versions).not.toContain('1.1.0')

    expect(() =>
      assembleSite({
        repoRoot: fx.root,
        siteDir: site,
        cacheDir: p().cacheDir,
        allowPending: false,
      }),
    ).toThrow(/component\/v1\.1\.0: no verified release asset/)
  })

  test('a release tag lacking examples/ fails loudly rather than rendering none', async () => {
    // Before the layout module, a moved examples directory read as "this
    // release has no examples" and the site deployed without them.
    const fx = fixture()
    fx.writeFamilySkeleton('component', 'v1')
    fx.remove(COMPONENT.examples)
    const tag = p().releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'), {
      skeleton: false,
      publish: false,
    })
    // release:stage now refuses a release without examples, so publish the
    // bytes by hand: a release cut by older tooling, which the site must
    // still refuse to render without them.
    const bundle = pinnedBundle({ name: 'component', major: 'v1', repoRoot: fx.root }, '1.0.0', {
      reader: gitReader(fx.root, tag),
    })
    p().source.publish(tag, {
      'component.schema.json': bundle as string,
      'component-v1.0.0.tar.gz': 'archive',
    })
    await p().fetch()

    const error = thrown(() => assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') }))
    expect(error).toBeInstanceOf(LayoutError)
    expect((error as Error).message).toContain('component/v1.0.0')
    expect((error as Error).message).toContain(COMPONENT.examples)
  })

  test('a ledger path whose tag carries no spec.md fails loudly rather than rendering no prose', async () => {
    // A release cannot be recorded without prose (the core gate reads its §2),
    // so the only way to reach this is a ledger path the tag does not carry.
    const fx = await released()
    const ledger = readLedger(fx.root)
    const entry = ledger.releases['component/v1.0.0']
    fx.writeFile(
      LEDGER_FILE,
      serializeLedger({
        version: 2,
        releases: {
          ...ledger.releases,
          'component/v1.0.0': { ...(entry as LedgerEntry), path: COMPONENT.conformance },
        },
      }),
    )

    const error = thrown(() => assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') }))
    expect(error).toBeInstanceOf(LayoutError)
    expect((error as Error).message).toContain(`${COMPONENT.conformance}/spec.md`)
  })

  test('a pinned path does not move when main moves', async () => {
    const fx = await released()

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const atRelease = readSite(fx, 'component', 'v1.0.0', 'component.schema.json')

    // An ordinary, unreleased change lands on the branch.
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', { description: 'edited' }))
    fx.commit('feat(component): an unreleased change')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const afterEdit = readSite(fx, 'component', 'v1.0.0', 'component.schema.json')

    expect(afterEdit).toBe(atRelease)
    expect(afterEdit).not.toContain('edited')
  })

  test('every released version survives a later release', async () => {
    const fx = await released()
    await release(
      fx,
      'component',
      'v1',
      '1.1.0',
      fx.bundleDoc('component', 'v1', { minProperties: 1 }),
    )

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })

    const first = readSite(fx, 'component', 'v1.0.0', 'component.schema.json')
    const second = readSite(fx, 'component', 'v1.1.0', 'component.schema.json')

    expect(first).not.toContain('minProperties')
    expect(second).toContain('minProperties')
  })

  test('each pinned copy carries its own exact-version $id', async () => {
    const fx = await released()
    await release(
      fx,
      'component',
      'v1',
      '1.1.0',
      fx.bundleDoc('component', 'v1', { minProperties: 1 }),
    )

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })

    const first = JSON.parse(readSite(fx, 'component', 'v1.0.0', 'component.schema.json'))
    const second = JSON.parse(readSite(fx, 'component', 'v1.1.0', 'component.schema.json'))

    expect(first.$id).toBe(
      'https://specifications.musher.dev/component/v1.0.0/component.schema.json',
    )
    expect(second.$id).toBe(
      'https://specifications.musher.dev/component/v1.1.0/component.schema.json',
    )
    expect(first.$id).not.toBe(second.$id)
  })

  test('the alias tracks the newest release once a major is tagged', async () => {
    const fx = await released()
    await release(
      fx,
      'component',
      'v1',
      '1.1.0',
      fx.bundleDoc('component', 'v1', { minProperties: 1 }),
    )

    // An unreleased change must not reach the alias now that tags exist.
    fx.writeSources(
      'component',
      'v1',
      fx.bundleDoc('component', 'v1', { description: 'unreleased' }),
    )
    fx.commit('feat(component): not released yet')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const alias = JSON.parse(readSite(fx, 'component', 'v1', 'component.schema.json'))

    expect(alias.minProperties).toBe(1)
    expect(alias.description).toBeUndefined()
    // The alias keeps the alias identity; only pinned copies are restamped.
    expect(alias.$id).toBe('https://specifications.musher.dev/component/v1/component.schema.json')
  })

  test('an untagged alias is built from sources, with no bundle file anywhere', () => {
    const fx = fixture()
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', { description: 'built' }))
    fx.commit('feat(component): sources only')

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    expect(readSite(fx, 'component', 'v1', 'component.schema.json')).toBe(
      canonicalJson(fx.bundleDoc('component', 'v1', { description: 'built' })),
    )
    expect(() => readFileSync(join(fx.root, COMPONENT.bundle))).toThrow()
  })

  test('the alias serves the working tree while a major has no tags', () => {
    const fx = fixture()
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1', { description: 'pre-tag' }))
    fx.setManifest({ [COMPONENT.manifestKey]: '0.0.0' })
    fx.commit('feat(component): initial')

    const result = assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })

    expect(result.pinned).toBe(0)
    expect(readSite(fx, 'component', 'v1', 'component.schema.json')).toContain('pre-tag')
  })

  test('a checksum sidecar accompanies every pinned path, and none accompanies an alias', async () => {
    const fx = await released()

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })

    const sidecar = readSite(fx, 'component', 'v1.0.0', 'component.schema.json.sha256')
    const published = readSite(fx, 'component', 'v1.0.0', 'component.schema.json')
    const hasher = new Bun.CryptoHasher('sha256')
    hasher.update(published)

    expect(sidecar).toBe(`${hasher.digest('hex')}  component.schema.json\n`)
    expect(() => readSite(fx, 'component', 'v1', 'component.schema.json.sha256')).toThrow()
  })

  test('assembly is deterministic', async () => {
    const fx = await released()

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site-a') })
    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site-b') })

    // The whole tree, not one file: `_headers` and the pages are assembled from
    // maps and sorts, which is exactly where a nondeterministic order hides.
    const a = servedPaths(join(fx.root, 'site-a'))
    expect(a).toEqual(servedPaths(join(fx.root, 'site-b')))
    for (const path of [...a, '/_headers']) {
      const left = readFileSync(join(fx.root, 'site-a', path))
      const right = readFileSync(join(fx.root, 'site-b', path))
      expect(left.equals(right)).toBe(true)
    }
  })

  test('a release is recorded against the family version directory it was built from', async () => {
    const fx = await released()

    // No bundle is tracked, so the ledger names where the release's sources
    // lived rather than a bundle path the tag never carried.
    const ledger = JSON.parse(readFileSync(join(fx.root, 'published.json'), 'utf8'))
    expect(ledger.releases['component/v1.0.0'].path).toBe(COMPONENT.dir)

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    expect(readSite(fx, 'component', 'v1.0.0', 'component.schema.json')).toContain('$id')
  })

  test('versions.json inventories every published version', async () => {
    const fx = await released()
    await release(
      fx,
      'component',
      'v1',
      '1.1.0',
      fx.bundleDoc('component', 'v1', { minProperties: 1 }),
    )

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const inventory = JSON.parse(readSite(fx, 'component', 'versions.json'))

    expect(inventory.latest).toBe('1.1.0')
    expect(inventory.versions.map((v: { version: string }) => v.version)).toEqual([
      '1.0.0',
      '1.1.0',
    ])
    expect(inventory.versions[0].url).toBe(
      'https://specifications.musher.dev/component/v1.0.0/component.schema.json',
    )
  })

  // ---------------------------------------------------------------------------
  // Pinned bytes come from verified release assets and nowhere else.
  // ---------------------------------------------------------------------------

  test('a tagged release with no verified asset in the cache throws rather than rebuilding', () => {
    const fx = fixture()
    // Recorded, tagged and published, but never fetched.
    p().releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))
    expect(() => assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })).toThrow(
      /component\/v1\.0\.0: no verified release asset .* Run `task site:fetch`/,
    )
  })

  test('a cached bundle that no longer hashes to the ledger is a miss', async () => {
    const fx = await released()
    writeFileSync(cachedBundlePath(p().cacheDir, 'component/v1.0.0'), '{"tampered":true}\n')
    expect(() => assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })).toThrow(
      /task site:fetch/,
    )
  })

  test('a released alias is the newest pinned bundle with its $id restamped', async () => {
    const fx = await released()
    await release(
      fx,
      'component',
      'v1',
      '1.1.0',
      fx.bundleDoc('component', 'v1', { minProperties: 1 }),
    )

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    const pinned = readSite(fx, 'component', 'v1.1.0', 'component.schema.json')
    expect(readSite(fx, 'component', 'v1', 'component.schema.json')).toBe(
      stampId(pinned, aliasUrl('component', 'v1')),
    )
  })

  test("the ledger's path locates a release's prose and examples at its tag", async () => {
    const fx = fixture()
    p().releaseCore('1.0.0')
    // A release recorded where an older layout kept the family.
    const legacy = 'legacy/component-v1'
    fx.writeSources('component', 'v1', fx.bundleDoc('component', 'v1'))
    fx.writeFile(
      `${legacy}/spec.md`,
      fx.kindSpec('component', '## <a id="scope"></a>1. Legacy prose\n'),
    )
    fx.writeFile(`${legacy}/examples/legacy.yaml`, 'kind: COMPONENT # legacy\n')
    fx.commit('feat(component): the legacy layout')
    const pinned = pinnedBundle({ name: 'component', major: 'v1', repoRoot: fx.root }, '1.0.0', {
      reader: gitReader(fx.root, 'HEAD'),
    }) as string
    fx.writeFile(
      LEDGER_FILE,
      serializeLedger({
        version: 2,
        releases: {
          ...readLedger(fx.root).releases,
          'component/v1.0.0': {
            path: legacy,
            tree: fx.treeId('HEAD', legacy),
            bundleSha256: sha256(pinned),
            requires: { core: '1.0.0' },
          },
        },
      }),
    )
    fx.commit('chore(release): release component 1.0.0')
    fx.tag('component/v1.0.0')
    // This tooling would not stage a release at a path it does not build from,
    // so seed the cache with the verified bytes the release would have carried.
    const cached = cachedBundlePath(p().cacheDir, 'component/v1.0.0')
    mkdirSync(dirname(cached), { recursive: true })
    writeFileSync(cached, pinned)

    assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
    expect(readSite(fx, 'reference', 'component', 'v1.0.0', 'spec', 'index.html')).toContain(
      'Legacy prose',
    )
    expect(readSite(fx, 'reference', 'component', 'v1.0.0', 'examples', 'index.html')).toContain(
      '# legacy',
    )
    expect(readSite(fx, 'index.html')).toContain(`/blob/component/v1.0.0/${legacy}/spec.md`)
  })
})
