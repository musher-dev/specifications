/**
 * `check:title`: the pull request title against the vocabulary, and the
 * release-please title accepted as configured.
 */
import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  inRepo,
  REPO_ROOT,
  SPECIFICATIONS_ROOT,
  VALIDATE_PULL_REQUEST_WORKFLOW_FILE,
} from '../../tools/src/lib/layout.ts'
import { readVocabulary, titleProblems, unreleasedFiles, type Vocabulary } from './title.ts'

const VOCABULARY: Vocabulary = {
  types: ['feat', 'fix', 'chore', 'docs', 'refactor'],
  scopes: ['core', 'component', 'repo', 'deps'],
  requireScope: false,
}

describe('titleProblems', () => {
  const passes = [
    'refactor(repo): reorganize the repository for its first release',
    'feat(component): add restartPolicy',
    'fix: an unscoped fix',
    'feat(core)!: a breaking change',
    'chore(release): release component 1.0.0',
    'chore(release): release core 2.10.3',
    'chore(release): release 1.0.0',
    'chore(release): release listing 1.1.0-rc.1',
  ]
  for (const title of passes) {
    test(`accepts ${JSON.stringify(title)}`, () => {
      expect(titleProblems(title, VOCABULARY)).toEqual([])
    })
  }

  const fails: [string, string][] = [
    ['chore(main): release component 1.0.0', 'scope "main"'],
    ['wip(repo): not a type', 'type "wip"'],
    ['feat(component): Capitalised subject', 'must start with a lowercase letter'],
    ['feat(component): ends with a period.', 'must not end with a period'],
    ['Add a thing', 'not a Conventional Commits title'],
    ['feat(component):missing space', 'not a Conventional Commits title'],
  ]
  for (const [title, expected] of fails) {
    test(`rejects ${JSON.stringify(title)}`, () => {
      expect(titleProblems(title, VOCABULARY).join('\n')).toContain(expected)
    })
  }

  test('requireScope refuses an unscoped title', () => {
    expect(titleProblems('fix: unscoped', { ...VOCABULARY, requireScope: true })).toEqual([
      'a scope is required',
    ])
  })
})

describe('readVocabulary', () => {
  test('reads this repository’s committed.toml, and requires a scope', () => {
    const vocabulary = readVocabulary()
    expect(vocabulary.types).toContain('chore')
    expect(vocabulary.scopes).toContain('repo')
    expect(vocabulary.scopes).not.toContain('main')
    expect(vocabulary.requireScope).toBe(true)
  })
})

describe('unreleasedFiles', () => {
  const types = new Set(['feat', 'fix', 'docs'])
  const within = (file: string) => `${SPECIFICATIONS_ROOT}/${file}`
  const component = (file: string) => within(`families/component/${file}`)
  const unreleased = (title: string, ...changed: string[]) => unreleasedFiles(title, changed, types)

  test('names what a releasing type would release a pack for, when no pack carries it', () => {
    const readmes = [within('README.md'), within('core/README.md'), component('README.md')]
    for (const readme of readmes)
      expect(unreleased('docs(component): say more', 'README.md', readme)).toEqual([readme])
    expect(unreleased('docs(repo): say more', ...readmes)).toEqual(readmes)
    expect(unreleased('chore(core)!: say more', within('core/README.md'))).toEqual([
      within('core/README.md'),
    ])
    expect(unreleased('fix(release): correct a note', within('CHANGELOG.md'))).toEqual([
      within('CHANGELOG.md'),
    ])
  })

  test('passes a type that releases nothing, and one released file among the changes', () => {
    expect(unreleased('chore(component): say more', component('README.md'))).toEqual([])
    for (const file of [
      component('spec.md'),
      component('schemas/component.schema.json'),
      component('examples/README.md'),
      `${component('conformance')}/cases.json`,
      component('registry/requirements.json'),
      component('protocols/categories.json'),
      within('core/interfaces/validation-result.schema.json'),
      within('conformance.md'),
    ]) {
      expect(unreleased('docs(component): say more', within('README.md'), file)).toEqual([])
    }
  })

  test('passes a change that is not under specifications/, which releases nothing', () => {
    expect(unreleased('docs(repo): say more', 'README.md', 'docs/publication.md')).toEqual([])
  })
})

describe('the command line', () => {
  const run = (env: { [key: string]: string }) =>
    spawnSync('bun', ['run', join(import.meta.dir, 'title.ts')], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH ?? '', ...env },
    })

  test('fails when PR_TITLE is unset', () => {
    const result = run({})
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('PR_TITLE is not set')
  })

  test('passes a valid title and fails an invalid one', () => {
    expect(run({ PR_TITLE: 'feat(component): add restartPolicy' }).status).toBe(0)
    expect(run({ PR_TITLE: 'chore(main): release component 1.0.0' }).status).toBe(1)
    expect(run({ PR_TITLE: 'fix: an unscoped fix' }).status).toBe(1)
  })

  test('reads the files changed once it is told the base, as the workflow does', () => {
    const title = { PR_TITLE: 'feat(component): add restartPolicy' }
    expect(run(title).stdout).toContain('BASE_SHA is not set')
    const told = run({ ...title, BASE_SHA: 'HEAD' })
    expect(told.status).toBe(0)
    expect(told.stdout).not.toContain('BASE_SHA is not set')
    expect(run({ ...title, BASE_SHA: 'no-such-commit' }).status).not.toBe(0)
    const workflow = readFileSync(inRepo(REPO_ROOT, VALIDATE_PULL_REQUEST_WORKFLOW_FILE), 'utf8')
    const step = workflow.split('- name: ').find((text) => text.includes('run: task check:title'))
    expect(step).toMatch(/BASE_SHA: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/)
  })
})
