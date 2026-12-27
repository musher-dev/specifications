/**
 * What the three suites over the assembled site share.
 *
 * They are three files, not one, because test files run in parallel and tests
 * within one do not, and each of these assembles a site from its own history.
 */
import { afterEach } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Json } from '../lib/layout.ts'
import type { HeaderRule } from '../publication/site.ts'
import { FixtureRepo } from './fixture.ts'
import { Pipeline } from './pipeline.ts'
import { pipelineTemplate, releaseComponent } from './template.ts'

/** The fixtures a suite makes, each removed after its test. Call it at a test file's top level. */
export function siteFixtures() {
  let repo: FixtureRepo | null = null
  let pipeline: Pipeline | null = null

  function fixture(): FixtureRepo {
    repo = new FixtureRepo()
    pipeline = new Pipeline(repo)
    return repo
  }

  afterEach(() => {
    repo?.cleanup()
    repo = null
    pipeline = null
  })

  const withComponent = pipelineTemplate(async (p) => {
    releaseComponent(p)
    await p.fetch()
  })

  /** A fixture where component 1.0.0 is released and fetched, as `release` leaves it. */
  async function released(): Promise<FixtureRepo> {
    pipeline = await withComponent()
    repo = pipeline.fx
    return repo
  }

  function p(): Pipeline {
    if (pipeline === null) throw new Error('no fixture')
    return pipeline
  }

  /**
   * Release a version the way the pipeline does (record, tag, stage, publish)
   * and verify every published release into the cache the site reads.
   */
  async function release(
    _fx: FixtureRepo,
    family: string,
    major: string,
    version: string,
    doc: Json,
  ) {
    p().releaseKind(family, major, version, doc)
    await p().fetch()
  }

  return { fixture, released, p, release }
}

/** The error a call throws, or undefined when it returns. */
export function thrown(fn: () => unknown): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }
  return undefined
}

export function readSite(fx: FixtureRepo, ...parts: string[]): string {
  return readFileSync(join(fx.root, 'site', ...parts), 'utf8')
}

/** Every file in a site tree, as the `/`-prefixed paths a request would name. */
export function servedPaths(root: string): string[] {
  const found: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir).sort()) {
      const path = join(dir, entry)
      if (statSync(path).isDirectory()) walk(path)
      else found.push(`/${relative(root, path).split(/[\\/]/).join('/')}`)
    }
  }
  walk(root)
  return found.filter((path) => path !== '/_headers')
}

/** Read `_headers` back into the rules it declares. */
export function parseHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    if (line.startsWith('  ')) {
      const rule = rules[rules.length - 1]
      if (rule === undefined) throw new Error(`header before any source: ${line}`)
      ;(rule.headers as string[]).push(line.trim())
      continue
    }
    rules.push({ source: line, headers: [] })
  }
  return rules
}

/**
 * Cloudflare's source matching, written out independently of the generator's
 * own copy: a test that reuses the implementation under test would agree with
 * it about a pattern they both got wrong.
 */
export function matches(source: string, path: string): boolean {
  if (!source.includes('*')) return source === path
  const [head = '', tail = ''] = source.split('*')
  return path.length >= head.length + tail.length && path.startsWith(head) && path.endsWith(tail)
}

/** The headers a request for `path` would actually receive, per rule name. */
export function resolve(rules: readonly HeaderRule[], path: string): Map<string, string[]> {
  const resolved = new Map<string, string[]>()
  for (const rule of rules) {
    if (!matches(rule.source, path)) continue
    for (const header of rule.headers) {
      const [name = '', ...rest] = header.split(':')
      resolved.set(name, [...(resolved.get(name) ?? []), rest.join(':').trim()])
    }
  }
  return resolved
}
