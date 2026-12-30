/**
 * Check what the origin actually serves after a deploy (`task site:verify-live`,
 * docs/adr/0023 §4).
 *
 * For every tagged kind family release it GETs the pinned bundle and its
 * `.sha256` sidecar and compares them with the ledger's `bundleSha256`. For
 * every released major it GETs the alias and compares it with the newest
 * pinned bundle restamped with the alias `$id`; for an unreleased major, with
 * the bundle built from the working tree the deploy was built from.
 *
 * Every interface schema a release published must answer too, at the exact
 * release and at its `$id`, with the bytes the ledger's tree holds.
 *
 * A fresh deploy can take a moment to reach the edge, so each URL is retried
 * before it counts as a failure. Several are asked for at once, and reported in
 * the order of the ledger whichever answers first.
 *
 * The origin defaults to https://specifications.musher.dev; `--origin=<url>` or
 * `SITE_ORIGIN` overrides it, e.g. for a preview deployment.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { basename } from 'node:path'
import { discoverKinds, REPO_ROOT, SCHEMA_ORIGIN } from '../lib/layout.ts'
import { type FetchLike, REQUEST_TIMEOUT_MS } from '../publication/github.ts'
import { type InterfaceSchema, releasedInterfaces } from '../publication/interfaces.ts'
import { readLedger, taggedEntries } from '../publication/ledger.ts'
import { aliasUrl, pinnedUrl, sha256, stampId } from '../publication/releases.ts'
import { familyBundle } from '../schema/bundle.ts'

export interface LiveOptions {
  readonly origin?: string
  readonly fetch?: FetchLike
  /** Attempts per URL before it fails. */
  readonly attempts?: number
  readonly delayMs?: number
}

export interface LiveResult {
  readonly failures: string[]
  readonly checked: string[]
}

interface Expectation {
  readonly url: string
  readonly sha256: string
  /** What the expected hash is, for the message. */
  readonly source: string
}

/** What one URL answered: the body expected of it, or why it is a failure. */
interface Answer {
  readonly url: string
  readonly body?: Buffer
  readonly failure?: string
}

/** Requests in flight at once: the origin is a CDN, and most of the time is spent waiting on it. */
const CONCURRENCY = 16

/** `run` over every item, at most `CONCURRENCY` at a time, answering in the items' own order. */
async function inParallel<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = []
  const queue = items.entries()
  const worker = async (): Promise<void> => {
    for (const [index, item] of queue) results[index] = await run(item)
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  return results
}

function onOrigin(origin: string, canonical: string): string {
  return `${origin.replace(/\/$/, '')}${new URL(canonical).pathname}`
}

export async function verifyLive(repoRoot: string, options: LiveOptions = {}): Promise<LiveResult> {
  const origin = options.origin ?? SCHEMA_ORIGIN
  const doFetch: FetchLike = options.fetch ?? ((url, init) => fetch(url, init))
  const attempts = Math.max(1, options.attempts ?? 5)
  const delayMs = options.delayMs ?? 10_000

  /** GET with retries until the body hashes to `sha256`, or the last answer that did not. */
  const check = async (expected: Expectation): Promise<Answer> => {
    let last = 'not requested'
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      if (attempt > 1 && delayMs > 0) await Bun.sleep(delayMs)
      try {
        const response = await doFetch(expected.url, {
          headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'musher-specifications-tools' },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
        if (!response.ok) {
          last = `HTTP ${response.status}`
          continue
        }
        const body = Buffer.from(await response.arrayBuffer())
        const actual = sha256(body)
        if (actual === expected.sha256) return { url: expected.url, body }
        last = `sha256 ${actual}`
      } catch (error) {
        last = (error as Error).message
      }
    }
    return {
      url: expected.url,
      failure:
        `${expected.url}: expected sha256 ${expected.sha256} (${expected.source}), got ${last} ` +
        `after ${attempts} attempt(s)`,
    }
  }

  /** A file for good at `url`, and the checksum beside it. */
  const withSidecar = (canonical: string, hash: string, source: string): Expectation[] => {
    const url = onOrigin(origin, canonical)
    const sidecar = `${hash}  ${basename(new URL(canonical).pathname)}\n`
    return [
      { url, sha256: hash, source },
      { url: `${url}.sha256`, sha256: sha256(sidecar), source: 'sha256sum sidecar' },
    ]
  }

  const tagged = taggedEntries(repoRoot, readLedger(repoRoot))
  const bundles: Expectation[] = []
  /** Each released major's alias, and the newest pinned bundle of it: the entries are oldest first. */
  const newest = new Map<string, string>()
  for (const { release, entry } of tagged) {
    if (entry.bundleSha256 === null) continue
    const expected = withSidecar(pinnedUrl(release), entry.bundleSha256, `ledger ${release.tag}`)
    bundles.push(...expected)
    newest.set(aliasUrl(release.family, release.major), (expected[0] as Expectation).url)
  }
  const pinned = await inParallel(bundles, check)

  const others: Expectation[] = []
  for (const [alias, url] of newest) {
    // Without the pinned bytes nothing says what the alias must be, and their failure is reported.
    const body = pinned.find((answer) => answer.url === url)?.body
    if (body === undefined) continue
    others.push({
      url: onOrigin(origin, alias),
      sha256: sha256(stampId(body, alias)),
      source: 'newest pinned bundle restamped',
    })
  }

  /** Each published `$id`, and the newest release of it. */
  const published = new Map<string, { tag: string; schema: InterfaceSchema }>()
  for (const recorded of tagged) {
    const { tag } = recorded.release
    for (const schema of releasedInterfaces(repoRoot, recorded)) {
      others.push(...withSidecar(schema.url, schema.sha256, `the tree of ${tag}`))
      published.set(schema.id, { tag, schema })
    }
  }
  for (const [id, { tag, schema }] of published) {
    others.push({
      url: onOrigin(origin, id),
      sha256: schema.sha256,
      source: `the $id of an interface schema, newest in ${tag}`,
    })
  }

  const released = new Set(tagged.map(({ release }) => `${release.family}/${release.major}`))
  for (const family of discoverKinds(repoRoot)) {
    if (!family.hasSchema || released.has(`${family.name}/${family.major}`)) continue
    const bundle = familyBundle(family)
    if (bundle === null) continue
    others.push({
      url: onOrigin(origin, aliasUrl(family.name, family.major)),
      sha256: sha256(bundle),
      source: 'working tree build',
    })
  }

  const answers = [...pinned, ...(await inParallel(others, check))]
  return {
    failures: answers.flatMap(({ failure }) => failure ?? []),
    checked: answers.flatMap(({ url, failure }) => (failure === undefined ? url : [])),
  }
}

async function main(): Promise<void> {
  const flag = process.argv.find((arg) => arg.startsWith('--origin='))
  const origin = flag?.slice('--origin='.length) || process.env.SITE_ORIGIN || SCHEMA_ORIGIN
  const result = await verifyLive(REPO_ROOT, { origin })
  for (const url of result.checked) console.log(`  ✓ ${url}`)
  if (result.failures.length > 0) {
    for (const failure of result.failures) console.error(`  ✗ ${failure}`)
    console.error(`\n${result.failures.length} problem(s) found on ${origin}.`)
    process.exit(1)
  }
  console.log(`${result.checked.length} URL(s) on ${origin} serve the recorded bytes.`)
}

if (import.meta.main) await main()
