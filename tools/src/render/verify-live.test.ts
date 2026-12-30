/**
 * `site:verify-live` against a site assembled here and served by a fake origin.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FetchLike } from '../publication/github.ts'
import { assembleSite } from '../publication/site.ts'
import type { FixtureRepo } from '../testing/fixture.ts'
import { declareInterfaces, releaseAgentWith, releaseCoreWith } from '../testing/interfaces.ts'
import { releaseAgentMajorInPack, releaseBeforePacks, releaseFirstPack } from '../testing/pack.ts'
import { pipelineTemplate } from '../testing/template.ts'
import { verifyLive } from './verify-live.ts'

const ORIGIN = 'https://preview.example.test'

let repo: FixtureRepo | null = null

afterEach(() => {
  repo?.cleanup()
  repo = null
})

/** Serve a site directory the way the origin would. */
function origin(siteDir: string): FetchLike {
  return async (url) => {
    const { origin: host, pathname } = new URL(url)
    if (host !== ORIGIN) return new Response('wrong host', { status: 421 })
    const path = join(siteDir, ...pathname.split('/'))
    return existsSync(path) ? new Response(readFileSync(path)) : new Response('', { status: 404 })
  }
}

const template = pipelineTemplate(async (p) => {
  const fx = p.fx
  p.releaseKind('component', 'v1', '1.0.0', fx.bundleDoc('component', 'v1'))
  p.releaseKind('component', 'v1', '1.1.0', fx.bundleDoc('component', 'v1', { minProperties: 1 }))
  fx.writeSources('listing', 'v1', fx.bundleDoc('listing', 'v1'))
  fx.commit('feat(listing): an unreleased family')
  await p.fetch()
  assembleSite({ repoRoot: fx.root, siteDir: join(fx.root, 'site') })
})

/** Two component releases and an unreleased listing, fetched and assembled: a copy of one template. */
async function deployed(): Promise<{ fx: FixtureRepo; site: string }> {
  const fx = (await template()).fx
  repo = fx
  return { fx, site: join(fx.root, 'site') }
}

describe('verifyLive', () => {
  test('a faithful deploy passes: pinned bundles, sidecars, and every alias', async () => {
    const { fx, site } = await deployed()
    const result = await verifyLive(fx.root, { origin: ORIGIN, fetch: origin(site), delayMs: 0 })
    expect(result.failures).toEqual([])
    expect(result.checked.map((url) => new URL(url).pathname)).toEqual([
      '/component/v1.0.0/component.schema.json',
      '/component/v1.0.0/component.schema.json.sha256',
      '/component/v1.1.0/component.schema.json',
      '/component/v1.1.0/component.schema.json.sha256',
      '/component/v1/component.schema.json',
      '/listing/v1/listing.schema.json',
    ])
  })

  test('an alias that is not the newest release restamped fails, after its retries', async () => {
    const { fx, site } = await deployed()
    const alias = join(site, 'component', 'v1', 'component.schema.json')
    writeFileSync(alias, readFileSync(join(site, 'component', 'v1.0.0', 'component.schema.json')))
    const result = await verifyLive(fx.root, {
      origin: ORIGIN,
      fetch: origin(site),
      attempts: 2,
      delayMs: 0,
    })
    expect(result.failures).toEqual([
      expect.stringContaining('/component/v1/component.schema.json: expected sha256'),
    ])
    expect(result.failures[0]).toContain('after 2 attempt(s)')
  })

  test('a pinned path that is missing fails', async () => {
    const { fx, site } = await deployed()
    const result = await verifyLive(fx.root, {
      origin: ORIGIN,
      fetch: origin(join(site, 'nowhere')),
      attempts: 1,
      delayMs: 0,
    })
    expect(result.failures.some((f) => f.includes('v1.0.0/component.schema.json: expected'))).toBe(
      true,
    )
    expect(result.failures.every((f) => f.includes('HTTP 404'))).toBe(true)
  })
})

describe('verifyLive, for packs', () => {
  const packTemplate = pipelineTemplate(async (p) => {
    releaseBeforePacks(p)
    releaseFirstPack(p)
    releaseAgentMajorInPack(p)
    await p.fetch()
    assembleSite({ repoRoot: p.fx.root, siteDir: join(p.fx.root, 'site') })
  })

  async function deployedPacks() {
    const fx = (await packTemplate()).fx
    repo = fx
    return { fx, site: join(fx.root, 'site') }
  }

  test('a faithful deploy answers at every address, old and new, in the order of the ledger', async () => {
    const { fx, site } = await deployedPacks()
    const serve = origin(site)
    let inFlight = 0
    let most = 0
    const result = await verifyLive(fx.root, {
      origin: ORIGIN,
      delayMs: 0,
      fetch: async (url, init) => {
        inFlight += 1
        most = Math.max(most, inFlight)
        // The later a URL is asked for, the sooner it answers.
        await Bun.sleep(20 - inFlight)
        inFlight -= 1
        return serve(url, init)
      },
    })
    expect(result.failures).toEqual([])
    expect(most).toBe(16)
    const paths = result.checked.map((url) => new URL(url).pathname)
    expect(paths.filter((path) => !path.endsWith('.sha256'))).toEqual([
      '/agent/v2.1.0/agent.schema.json',
      '/releases/v2.20.0/agent/agent.schema.json',
      '/releases/v3.0.0/agent/agent.schema.json',
      '/component/v2.1.0/component.schema.json',
      '/releases/v2.20.0/component/component.schema.json',
      '/releases/v3.0.0/component/component.schema.json',
      '/agent/v2/agent.schema.json',
      '/agent/v3/agent.schema.json',
      '/component/v2/component.schema.json',
      '/agent/v2.1.0/agent-context',
      '/releases/v2.20.0/agent/agent-context',
      '/releases/v3.0.0/agent/agent-context',
      '/core/v2.1.0/registry/terms',
      '/releases/v2.20.0/core/registry/terms',
      '/releases/v3.0.0/core/registry/terms',
      '/agent/v2/agent-context',
      '/agent/v3/agent-context',
      '/core/v2/registry/terms',
    ])
    expect(paths.filter((path) => path.endsWith('.sha256'))).toHaveLength(12)
  })

  test('every address that fails is reported', async () => {
    const { fx, site } = await deployedPacks()
    rmSync(join(site, 'releases'), { recursive: true })
    const result = await verifyLive(fx.root, {
      origin: ORIGIN,
      fetch: origin(site),
      attempts: 1,
      delayMs: 0,
    })
    // Two packs, each with two bundles and two interface schemas, and their checksums.
    expect(result.failures).toHaveLength(2 * 4 * 2)
    expect(result.failures.every((failure) => failure.includes(`${ORIGIN}/releases/v`))).toBe(true)
  })
})

describe('verifyLive, for released interface schemas', () => {
  const CONTEXT = 'agent-context.schema.json'

  const interfaceTemplate = pipelineTemplate(async (p) => {
    declareInterfaces(p)
    releaseCoreWith(p, '2.1.0', { 'registry/terms.schema.json': 'Terms' })
    releaseAgentWith(p, '2.0.0', { [CONTEXT]: 'Context, first' })
    releaseAgentWith(p, '2.1.0', { [CONTEXT]: 'Context, second' })
    await p.fetch()
    assembleSite({ repoRoot: p.fx.root, siteDir: join(p.fx.root, 'site') })
  })

  async function verify(change: (site: string) => void) {
    const fx = (await interfaceTemplate()).fx
    repo = fx
    const site = join(fx.root, 'site')
    change(site)
    return verifyLive(fx.root, { origin: ORIGIN, fetch: origin(site), attempts: 1, delayMs: 0 })
  }

  test('a faithful deploy answers at every $id and every exact release', async () => {
    const result = await verify(() => {})
    expect(result.failures).toEqual([])
    const paths = result.checked.map((url) => new URL(url).pathname)
    expect(paths.filter((path) => !path.includes('agent.schema.json'))).toEqual([
      '/agent/v2.0.0/agent-context',
      '/agent/v2.0.0/agent-context.sha256',
      '/agent/v2.1.0/agent-context',
      '/agent/v2.1.0/agent-context.sha256',
      '/core/v2.1.0/registry/terms',
      '/core/v2.1.0/registry/terms.sha256',
      '/agent/v2/agent-context',
      '/core/v2/registry/terms',
    ])
  })

  test('an $id that does not resolve fails, core’s included', async () => {
    const result = await verify((site) => {
      rmSync(join(site, 'agent', 'v2', 'agent-context'))
      rmSync(join(site, 'core', 'v2', 'registry', 'terms'))
    })
    expect(result.failures).toHaveLength(2)
    expect(result.failures[0]).toContain(`${ORIGIN}/agent/v2/agent-context: expected`)
    expect(result.failures[1]).toContain(`${ORIGIN}/core/v2/registry/terms: expected`)
    expect(result.failures.every((failure) => failure.includes('HTTP 404'))).toBe(true)
  })

  test('an $id that serves an older release than the newest fails', async () => {
    const result = await verify((site) =>
      writeFileSync(
        join(site, 'agent', 'v2', 'agent-context'),
        readFileSync(join(site, 'agent', 'v2.0.0', 'agent-context')),
      ),
    )
    expect(result.failures).toEqual([
      expect.stringContaining(`${ORIGIN}/agent/v2/agent-context: expected sha256`),
    ])
  })
})
