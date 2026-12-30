/**
 * Packs in a fixture repository.
 *
 * `releasePack` is a stand-in: no tool records or stages a pack yet, so it writes
 * the ledger entry, the archive and the assets that docs/adr/0091 §3 and §6
 * describe by itself. It is the only place that does. Once `record.ts` and
 * `stage.ts` make a pack, it calls them, as `Pipeline` does for a release of one
 * family, and nothing else here changes.
 */
import { spawnSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseBindings } from '../lib/bindings.ts'
import {
  CORE_FAMILY,
  conformanceFormatFile,
  discoverFamilies,
  familyPaths,
  LEDGER_FILE,
  LICENSE_FILE,
  NOTICE_FILE,
  packArchiveDir,
} from '../lib/layout.ts'
import {
  type Pack,
  type PackedSpecification,
  packsOf,
  readLedger,
  serializeLedger,
} from '../publication/ledger.ts'
import { assetNames, isCore, packTag, sha256 } from '../publication/releases.ts'
import { packedBundle } from '../schema/bundle.ts'
import { gitReader } from '../schema/sources.ts'
import {
  declareInterfaces,
  releaseAgentWith,
  releaseCoreWith,
  writeInterfaces,
} from './interfaces.ts'
import type { Pipeline } from './pipeline.ts'

/** Record what is committed as the pack `version`, tag it, and publish its assets. */
export function releasePack(p: Pipeline, version: string): string {
  const { fx } = p
  const tag = packTag(version)
  const ledger = readLedger(fx.root)
  const packs = packsOf(ledger)
  const last = Object.values(packs).at(-1)
  const pack: { [name: string]: PackedSpecification } = {}
  const bundles = new Map<string, string>()
  for (const { name, major, specPath } of discoverFamilies(fx.root)) {
    const path = familyPaths(name, major, fx.root).dir
    const tree = fx.treeId('HEAD', path)
    const before = last?.[name]
    const contents = {
      path,
      tree,
      major,
      changedIn: before?.tree === tree ? before.changedIn : version,
    }
    if (isCore(name)) {
      pack[name] = { ...contents, bundleSha256: null }
      continue
    }
    const ref = { name, major, repoRoot: fx.root }
    const bundle = packedBundle(ref, version, { reader: gitReader(fx.root, 'HEAD') })
    const cited = parseBindings(readFileSync(specPath, 'utf8'))?.dependencies ?? []
    if (bundle === null) throw new Error(`${name} has no schema to pack`)
    bundles.set(name, bundle)
    pack[name] = {
      ...contents,
      bundleSha256: sha256(bundle),
      applies: {
        core: 'v2',
        ...Object.fromEntries(cited.map(({ family, line }) => [family, line])),
      },
    }
  }
  const next = { version: 3 as const, releases: ledger.releases, packs: { ...packs, [tag]: pack } }
  fx.writeFile(LEDGER_FILE, serializeLedger(next))
  fx.commit(`chore(release): release ${tag}`)
  fx.tag(tag)

  const assets = Object.fromEntries(
    [...bundles].map(([family, bundle]) => [assetNames({ tag, family, version }).bundle, bundle]),
  )
  const { archive } = assetNames({ tag, family: CORE_FAMILY, version })
  p.source.publish(tag, { ...assets, [archive]: packArchive(fx.root, pack, bundles) })
  return tag
}

/** The archive of docs/adr/0091 §6, without the two records nothing here reads. */
function packArchive(root: string, pack: Pack, bundles: ReadonlyMap<string, string>): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'musher-pack-'))
  const put = (from: string, to: string): void => {
    mkdirSync(dirname(join(dir, to)), { recursive: true })
    cpSync(from, join(dir, to), { recursive: true })
  }
  try {
    for (const [name, { path }] of Object.entries(pack)) {
      const to = packArchiveDir(name)
      put(join(root, path), to)
      rmSync(join(dir, to, 'schemas'), { recursive: true, force: true })
      const bundle = bundles.get(name)
      if (bundle !== undefined) writeFileSync(join(dir, to, `${name}.schema.json`), bundle)
    }
    put(join(root, conformanceFormatFile(root)), 'conformance.md')
    for (const file of [LICENSE_FILE, NOTICE_FILE]) put(join(root, file), file)
    const tar = spawnSync('tar', ['-czf', '-', '-C', dir, ...readdirSync(dir).sort()])
    if (tar.status !== 0) throw new Error(`tar failed: ${tar.stderr}`)
    return tar.stdout
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export const CONTEXT = 'agent-context.schema.json'
export const TERMS = 'registry/terms.schema.json'

/** Core, component and agent, each released on its own at 2.1.0. */
export function releaseBeforePacks(p: Pipeline): void {
  const { fx } = p
  declareInterfaces(p)
  releaseCoreWith(p, '2.1.0', { [TERMS]: 'Terms' })
  const component = fx.paths('component', 'v2')
  for (const part of [component.registry, component.protocols])
    fx.writeFile(`${part}/fixture.json`, '{}\n')
  fx.writeSpec('component', 'v2', fx.kindSpec('component', undefined, 'v2'))
  p.releaseKind('component', 'v2', '2.1.0', fx.bundleDoc('component', 'v2'))
  releaseAgentWith(p, '2.1.0', { [CONTEXT]: 'Context, released alone' })
}

/** The first pack, 2.20.0: the same three, with an agent context of its own. */
export function releaseFirstPack(p: Pipeline): void {
  const { fx } = p
  // Component does not apply agent, so only the pack says which agent it means.
  const prose = '## <a id="scope"></a>1. Scope\n\nSee [agent](../agent/spec.md#scope).\n'
  fx.writeSpec('component', 'v2', fx.kindSpec('component', prose, 'v2'))
  writeInterfaces(p, 'agent', { [CONTEXT]: 'Context, in a pack' })
  fx.commit('feat: what the first pack holds')
  releasePack(p, '2.20.0')
}

/** A pack in which component alone changed: 2.21.0. */
export function releaseComponentInPack(p: Pipeline): void {
  const { fx } = p
  fx.writeSources('component', 'v2', fx.bundleDoc('component', 'v2', { minProperties: 1 }))
  fx.commit('feat(component): a rule of its own')
  releasePack(p, '2.21.0')
}

/** Pack 3.0.0, which brings agent v3 and holds core and component at v2. */
export function releaseAgentMajorInPack(p: Pipeline): void {
  const { fx } = p
  fx.writeSpec('agent', 'v3', fx.kindSpec('agent', undefined, 'v2'))
  fx.writeSources('agent', 'v3', fx.bundleDoc('agent', 'v3'))
  writeInterfaces(p, 'agent', { [CONTEXT]: 'Context, third major' }, 'v3')
  fx.commit('feat(agent)!: a new major')
  releasePack(p, '3.0.0')
}
