/**
 * Releases that publish interface schemas (docs/adr/0043): core's from 2.1.0,
 * and agent's from its first.
 */
import {
  CORE_FAMILY,
  canonicalJson,
  familyPaths,
  interfaceUrl,
  METASCHEMA,
  OUTPUTS_DECLARATION_FILE,
} from '../lib/layout.ts'
import type { Pipeline } from './pipeline.ts'

const CORE = familyPaths(CORE_FAMILY, 'v2')
const AGENT = familyPaths('agent', 'v2')

/** An interface schema as its family writes it, under the `$id` its path gives it. */
export function interfaceSchema(family: string, file: string, title: string, major = 'v2'): string {
  return canonicalJson({
    $schema: METASCHEMA,
    $id: interfaceUrl(family, major, file),
    title,
    description: `What ${title} holds.`,
    type: 'object',
    additionalProperties: false,
  })
}

/**
 * Declare what core's and agent's archives deliver, which `release:stage` records:
 * each by its own output, or all by the one `output` named.
 */
export function declareInterfaces(p: Pipeline, output?: string): void {
  const declared = [
    ['core-interfaces', `${CORE.interfaces}/`, 'core-release'],
    ['agent-schema', `${AGENT.src}/`, 'agent-release'],
    ['agent-interfaces', `${AGENT.interfaces}/`, 'agent-release'],
    ['component-schema', `${familyPaths('component', 'v2').src}/`, 'component-release'],
  ]
  p.fx.writeFile(
    OUTPUTS_DECLARATION_FILE,
    [
      'schema_version = 2',
      ...declared.flatMap(([id, definition, own]) => [
        '',
        '[[interfaces]]',
        `id = "${id}"`,
        'format = "json-schema"',
        `definitions = ["${definition}"]`,
        `delivered_by = "${output ?? own}"`,
        'compatibility = "gated"',
      ]),
      '',
    ].join('\n'),
  )
}

/** Files under a family's `interfaces/`, by path, with the title each schema takes. */
export type Interfaces = { readonly [file: string]: string }

/** Give a family these interface schemas and no others. */
export function writeInterfaces(
  p: Pipeline,
  family: string,
  interfaces: Interfaces,
  major = 'v2',
): void {
  const paths = familyPaths(family, major)
  p.fx.remove(paths.interfaces)
  p.fx.writeFile(`${paths.registry}/requirements.json`, canonicalJson({ family }))
  for (const [file, title] of Object.entries(interfaces))
    p.fx.writeFile(`${paths.interfaces}/${file}`, interfaceSchema(family, file, title, major))
}

/** Release core v2 with these interface schemas, and publish it. */
export function releaseCoreWith(p: Pipeline, version: string, interfaces: Interfaces): string {
  p.fx.writeCoreSkeleton('v2')
  writeInterfaces(p, CORE_FAMILY, interfaces)
  p.fx.setManifestVersion(CORE.manifestKey, version)
  p.fx.commit(`feat(core): core ${version}`)
  p.recordAndTag(`${CORE_FAMILY}/v${version}`)
  return p.publish(`${CORE_FAMILY}/v${version}`)
}

/** Release agent v2 with these interface schemas, and publish it. Core must be released. */
export function releaseAgentWith(p: Pipeline, version: string, interfaces: Interfaces): string {
  p.fx.writeSpec('agent', 'v2', p.fx.kindSpec('agent', undefined, 'v2'))
  writeInterfaces(p, 'agent', interfaces)
  return p.releaseKind('agent', 'v2', version, p.fx.bundleDoc('agent', 'v2'))
}
