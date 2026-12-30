/**
 * Packs in a fixture repository, recorded and staged by the tools that record and
 * stage one here (`Pipeline`).
 */
import { SPECIFICATIONS_ROOT } from '../lib/layout.ts'
import { PACK_OUTPUT_ID } from '../publication/release-record.ts'
import { packTag } from '../publication/releases.ts'
import {
  declareInterfaces,
  releaseAgentWith,
  releaseCoreWith,
  writeInterfaces,
} from './interfaces.ts'
import type { Pipeline } from './pipeline.ts'

/** Propose the pack `version`, as release-please does: the one version the manifest holds. */
export function proposePack(p: Pipeline, version: string): string {
  p.fx.setManifest({ [SPECIFICATIONS_ROOT]: version })
  p.fx.commit(`chore(release): propose pack ${version}`)
  return packTag(version)
}

/** Record what is committed as the pack `version`, tag it, and publish its assets. */
export function releasePack(p: Pipeline, version: string): string {
  const tag = proposePack(p, version)
  p.recordAndTag(tag)
  return p.publish(tag)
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
  declareInterfaces(p, PACK_OUTPUT_ID)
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
