/**
 * `release:stage`: what it refuses before it reads a pack, and what it leaves
 * behind. `pack-release.test.ts` covers what a staged pack holds.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git } from '../lib/git.ts'
import { CONFORMANCE_FORMAT_FILE } from '../lib/layout.ts'
import type { FixtureRepo } from '../testing/fixture.ts'
import { proposePack, releaseBeforePacks, releaseFirstPack } from '../testing/pack.ts'
import { pipelineTemplate } from '../testing/template.ts'
import { archiveEnv, resolveBaseLedgerRef, StageError, stageRelease } from './stage.ts'

const TAG = 'v2.20.0'
const ARCHIVE = 'specifications-pack-v2.20.0.tar.gz'

let repo: FixtureRepo | null = null
const scratch: string[] = []

afterEach(() => {
  repo?.cleanup()
  repo = null
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const template = pipelineTemplate((p) => {
  releaseBeforePacks(p)
  releaseFirstPack(p)
})

async function withPack() {
  const p = await template()
  repo = p.fx
  return { fx: p.fx, p }
}

function outDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'musher-stage-test-'))
  scratch.push(dir)
  return dir
}

function stage(fx: FixtureRepo, tag: string, out: string, baseLedgerRef = 'main') {
  return stageRelease(fx.root, tag, out, { baseLedgerRef })
}

function refusal(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(StageError)
    return (error as Error).message
  }
  throw new Error('expected a StageError')
}

describe('stageRelease', () => {
  test('stages packs alone, and only one that is tagged', async () => {
    const { fx } = await withPack()
    expect(refusal(() => stage(fx, 'component/v2.1.0', outDir()))).toContain(
      'not the tag of a pack',
    )
    expect(refusal(() => stage(fx, 'v9.9.9', outDir()))).toContain('does not exist')
  })

  test('refuses prose whose link leaves the repository', async () => {
    const { fx, p } = await withPack()
    fx.writeFile(CONFORMANCE_FORMAT_FILE, '[x](../../elsewhere.md)\n')
    const tag = proposePack(p, '2.20.1')
    p.recordAndTag(tag)
    const out = outDir()
    expect(() => stage(fx, tag, out)).toThrow(/escapes the repository/)
    expect(readdirSync(out)).toEqual([])
  })

  test('refuses when the default branch ref cannot be read', async () => {
    const { fx } = await withPack()
    expect(refusal(() => stage(fx, TAG, outDir(), 'origin/main'))).toContain(
      'origin/main: its ledger cannot be read',
    )
  })

  test('the base ledger ref is BASE_LEDGER_REF, else origin/main', () => {
    expect(resolveBaseLedgerRef({})).toBe('origin/main')
    expect(resolveBaseLedgerRef({ BASE_LEDGER_REF: '' })).toBe('origin/main')
    expect(resolveBaseLedgerRef({ BASE_LEDGER_REF: 'upstream/main' })).toBe('upstream/main')
  })

  test('clears only this tag’s outputs before staging', async () => {
    const { fx } = await withPack()
    const out = outDir()
    writeFileSync(join(out, ARCHIVE), 'stale')
    writeFileSync(join(out, 'component-v2.1.0.tar.gz'), 'another release')
    stage(fx, TAG, out)
    expect(readFileSync(join(out, ARCHIVE)).toString()).not.toBe('stale')
    expect(readFileSync(join(out, 'component-v2.1.0.tar.gz'), 'utf8')).toBe('another release')

    // A refusal leaves none of them either.
    refusal(() => stage(fx, TAG, out, 'agent/v2.1.0'))
    expect(readdirSync(out)).toEqual(['component-v2.1.0.tar.gz'])
    git(fx.root, ['tag', '-d', TAG])
    writeFileSync(join(out, 'SHA256SUMS'), 'stale')
    refusal(() => stage(fx, TAG, out))
    expect(readdirSync(out)).toEqual(['component-v2.1.0.tar.gz'])
  })

  test('tar and gzip run without TAR_OPTIONS or GZIP', () => {
    const env = archiveEnv({ TAR_OPTIONS: '--mtime=now', GZIP: '-1', PATH: '/bin' })
    expect(env).toEqual({ PATH: '/bin', LC_ALL: 'C' })
  })
})
