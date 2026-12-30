import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import {
  discoverKinds,
  familyPaths,
  inRepo,
  isObject,
  REPO_ROOT,
  sourceModules,
} from '../lib/layout.ts'

/** The `$defs` entry of that name in a family's schema source. */
function definition(name: string, key: string): Record<string, unknown> {
  const family = discoverKinds().find(
    (candidate) => candidate.name === name && candidate.major === 'v2',
  )
  for (const module of family ? sourceModules(family) : []) {
    const { $defs } = JSON.parse(readFileSync(module, 'utf8'))
    if (isObject($defs) && isObject($defs[key])) return $defs[key]
  }
  throw new Error(`${name} defines no ${key}`)
}

/** One property of a definition, without what is written for its own reader. */
function property(name: string, key: string, member: string): Record<string, unknown> {
  const { properties } = definition(name, key) as {
    properties: Record<string, Record<string, unknown>>
  }
  const found = properties[member]
  if (found === undefined) throw new Error(`${name} ${key} has no ${member}`)
  const { $comment: _, description: __, ...rules } = found
  return rules
}

describe('what a model document takes from the families it applies', () => {
  // MODEL-LICENSE-001 and MODEL-URL-001 define their fields by listing's rules,
  // and MODEL-LIMIT-003 its bounds by a protocol's. A schema cannot say so, so
  // these hold the copies to the originals.
  test('its licence is a listing licence', () => {
    expect(property('model', 'ModelSpec', 'license')).toEqual(
      property('listing', 'ListingSpec', 'license'),
    )
  })

  test.each(['modelCardURL', 'documentationURL', 'licenseURL', 'usagePolicyURL'])(
    'its %s is a listing URL on the https scheme alone',
    (member) => {
      const { pattern, ...rest } = property('listing', 'ListingSpec', 'homepageURL')
      const characters = `${pattern}`.slice(`${pattern}`.lastIndexOf(')') + 1)
      expect(characters).toBe('[!-~]+$')
      expect(property('model', 'ModelSpec', member)).toEqual({
        ...rest,
        pattern: `^[Hh][Tt][Tt][Pp][Ss]://${characters}`,
      })
    },
  )

  test('its dimensions have the bounds of the embeddings protocol', () => {
    const protocol = `${familyPaths('component', 'v2').protocols}/openai-embeddings.json`
    const { members } = JSON.parse(readFileSync(inRepo(REPO_ROOT, protocol), 'utf8'))
    const dimensions = members.find((member: { name: string }) => member.name === 'dimensions')
    expect(property('model', 'ModelSpec', 'dimensions')).toEqual(dimensions.schema)
  })
})
