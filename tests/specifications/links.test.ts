import { afterEach, expect, test } from 'bun:test'
import {
  CONFORMANCE_FORMAT_FILE,
  Failures,
  familyPaths,
  REPO_ROOT,
} from '../../tools/src/lib/layout.ts'
import { FixtureRepo } from '../../tools/src/testing/fixture.ts'
import { checkReleasedFiles } from './links.ts'

const CORE = familyPaths('core', 'v1')
let repo: FixtureRepo | null = null
afterEach(() => {
  repo?.cleanup()
  repo = null
})

/** What the check says of a tree whose only fault is `path` holding `text`. */
function faults(path?: string, text = ''): readonly string[] {
  const fx = new FixtureRepo()
  repo = fx
  fx.writeFile(CONFORMANCE_FORMAT_FILE, '# Fixture format\n')
  fx.writeCoreSkeleton()
  if (path === CORE.spec) fx.writeSpec('core', 'v1', text)
  else if (path !== undefined) fx.writeFile(path, text)
  const failures = new Failures()
  checkReleasedFiles(fx.root, failures)
  return failures.messages
}

test('a release cut from this tree names no path under the specifications directory', () => {
  const failures = new Failures()
  expect(checkReleasedFiles(REPO_ROOT, failures)).toBeGreaterThan(1000)
  expect(failures.messages).toEqual([])
})

test('a tree with no fault passes, links to other files included', () => {
  expect(faults()).toEqual([])
  expect(faults(CORE.spec, `[format](../../${CONFORMANCE_FORMAT_FILE}) [§1](#scope)\n`)).toEqual([])
})

test.each([
  ['a case', `${CORE.conformance}/parser/001-x/metadata.json`, `{"clause": "${CORE.spec}#scope"}`],
  ['a schema description', `${CORE.interfaces}/x.schema.json`, `{"description": "${CORE.dir}/x"}`],
  ['the prose', CORE.spec, `The corpus is \`${CORE.conformance}/\`.\n`],
  ['the fixture format', CONFORMANCE_FORMAT_FILE, `See \`${CORE.spec}\`.\n`],
])('names a source path in %s', (_name, path, text) => {
  expect(faults(path, text)).toEqual([
    expect.stringContaining(`${path}: a release carries this file, and it names ${CORE.dir}/`),
  ])
})
