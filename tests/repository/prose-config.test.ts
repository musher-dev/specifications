/**
 * `check:prose` reads every specification with the styles meant for it. A
 * section of vale.ini whose glob matches no file applies its styles to nothing,
 * and Vale passes without a word, so a moved file would go unread.
 */
import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CONFORMANCE_FORMAT_FILE,
  discoverFamilies,
  PROSE_CONFIG_FILE,
  REPO_ROOT,
  relativeToRepo,
} from '../../tools/src/lib/layout.ts'

/** Each glob section of a vale.ini, with the settings under it. */
function sections(ini: string): { glob: Bun.Glob; settings: Map<string, string> }[] {
  const found: { glob: Bun.Glob; settings: Map<string, string> }[] = []
  for (const line of ini.split('\n')) {
    const header = /^\[(.+)\]$/.exec(line)?.[1]
    if (header !== undefined) found.push({ glob: new Bun.Glob(header), settings: new Map() })
    const [, key, value] = /^([\w.]+)\s*=\s*(.*)$/.exec(line) ?? []
    if (key !== undefined) found.at(-1)?.settings.set(key, value ?? '')
  }
  return found
}

/** What the last section to match a path and set `key` says, as Vale reads it. */
function setting(ini: string, path: string, key: string): string | undefined {
  return sections(ini)
    .filter(({ glob, settings }) => settings.has(key) && glob.match(path))
    .at(-1)
    ?.settings.get(key)
}

const CONFIG = readFileSync(join(REPO_ROOT, PROSE_CONFIG_FILE), 'utf8')

describe('vale.ini', () => {
  for (const { name, specPath } of discoverFamilies()) {
    const spec = relativeToRepo(specPath)
    test(`styles ${name}'s specification, and lets it say "guarantee"`, () => {
      expect(setting(CONFIG, spec, 'BasedOnStyles')).toContain('MusherSpecifications')
      expect(setting(CONFIG, spec, 'Google.ExcessiveClaims')).toBe('NO')
    })
  }

  test('styles the fixture format', () => {
    expect(setting(CONFIG, CONFORMANCE_FORMAT_FILE, 'BasedOnStyles')).toContain(
      'MusherSpecifications',
    )
  })

  test('styles no decision record, and finds nothing for a path no glob matches', () => {
    expect(existsSync(join(REPO_ROOT, 'docs/adr/README.md'))).toBe(true)
    expect(setting(CONFIG, 'docs/adr/README.md', 'BasedOnStyles')).toBe('')
    expect(setting(CONFIG, 'elsewhere/spec.md', 'BasedOnStyles')).toBeUndefined()
  })
})
