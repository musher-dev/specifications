import { afterEach, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { discoverKinds, isObject, sourceModules } from '../lib/layout.ts'
import { devContainerDiagnostics } from './computer-template.ts'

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

describe('what a computer template takes from component', () => {
  // COMPUTER-SRC-002 and COMPUTER-COMPUTE-001 define their fields by component's
  // rules. A schema cannot say so, so these hold the copies to the originals.
  test('its image is a component image reference whose digest is mandatory', () => {
    const reference = definition('component', 'ComponentImageReference')
    const image = definition('computer-template', 'ComputerTemplateImage')
    const digest = '@sha256:[0-9a-f]{64}'
    expect(`${reference.pattern}`.endsWith(`(?:${digest})?$`)).toBe(true)
    expect(image.pattern).toBe(`${reference.pattern}`.replace(`(?:${digest})?$`, `${digest}$`))
    expect(image.maxLength).toBe(reference.maxLength)
  })

  test('its compute figures have the same shape and bounds', () => {
    const { $comment: _, ...figures } = definition(
      'computer-template',
      'ComputerTemplateComputeResources',
    )
    expect(figures).toEqual(definition('component', 'ComponentComputeResources'))
  })
})

describe('where a devcontainer.json is (COMPUTER-DEV-002, COMPUTER-DEV-003)', () => {
  const made: string[] = []
  afterEach(() => {
    for (const path of made.splice(0)) rmSync(path, { recursive: true })
  })

  /** An item root with a sibling directory outside it, and the codes a path earns. */
  function item(): { root: string; outside: string; codes: () => string[] } {
    const base = mkdtempSync(join(tmpdir(), 'computer-template-'))
    made.push(base)
    const root = join(base, 'item')
    const outside = join(base, 'outside')
    mkdirSync(root)
    mkdirSync(outside)
    const document = {
      spec: { source: { devContainer: { path: '.devcontainer/devcontainer.json' } } },
    }
    return {
      root,
      outside,
      codes: () => devContainerDiagnostics(document, root).map((found) => found.code),
    }
  }

  test('a directory of that name is not a file', () => {
    const { root, codes } = item()
    mkdirSync(join(root, '.devcontainer', 'devcontainer.json'), { recursive: true })
    expect(codes()).toEqual(['ERR_DEV_CONTAINER_NOT_FOUND'])
  })

  test('a linked parent directory leads outside, whether or not the file is there', () => {
    const { root, outside, codes } = item()
    symlinkSync('../outside', join(root, '.devcontainer'))
    expect(codes()).toEqual(['ERR_DEV_CONTAINER_ESCAPE'])
    writeFileSync(join(outside, 'devcontainer.json'), '{}')
    expect(codes()).toEqual(['ERR_DEV_CONTAINER_ESCAPE'])
  })

  test('a link to a missing target outside is an escape', () => {
    const { root, codes } = item()
    symlinkSync('../nowhere', join(root, '.devcontainer'))
    expect(codes()).toEqual(['ERR_DEV_CONTAINER_ESCAPE'])
  })

  test('a link that leads to itself is not a file', () => {
    const { root, codes } = item()
    symlinkSync('.devcontainer', join(root, '.devcontainer'))
    expect(codes()).toEqual(['ERR_DEV_CONTAINER_NOT_FOUND'])
  })

  test('a link inside the item is followed', () => {
    const { root, codes } = item()
    mkdirSync(join(root, 'shared'))
    writeFileSync(join(root, 'shared', 'devcontainer.json'), 'not JSON')
    symlinkSync('shared', join(root, '.devcontainer'))
    expect(codes()).toEqual([])
  })
})
