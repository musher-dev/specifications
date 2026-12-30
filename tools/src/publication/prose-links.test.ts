import { describe, expect, test } from 'bun:test'
import { dirname } from 'node:path'
import {
  CONFORMANCE_FORMAT_FILE,
  familyPaths,
  repoLink,
  SPECIFICATIONS_ROOT,
} from '../lib/layout.ts'
import {
  linkTargets,
  releasedText,
  repoTarget,
  sourcePaths,
  staysAsWritten,
} from './prose-links.ts'

const COMPONENT = familyPaths('component', 'v2')
const CORE = familyPaths('core', 'v2')
const SITE = 'https://specifications.musher.dev'
const BLOB = 'https://github.com/musher-dev/specifications/blob'

const source = {
  file: COMPONENT.spec,
  tag: 'component/v2.1.0',
  versions: { core: '2.3.0', component: '2.1.0' },
}
const released = (text: string) => releasedText(text, source)

describe('releasedText', () => {
  test('links a required specification to the page of the version required', () => {
    expect(released('See [core §4](../core/spec.md#envelope).')).toBe(
      `See [core §4](${SITE}/reference/core/v2.3.0/spec/#envelope).`,
    )
  })

  test('links any other file to GitHub at the tag', () => {
    const adr = repoLink(dirname(COMPONENT.spec), 'docs/adr/0045-x.md')
    expect(released(`[ADR](${adr}) and [corpus](conformance/)`)).toBe(
      `[ADR](${BLOB}/component/v2.1.0/docs/adr/0045-x.md) and ` +
        `[corpus](${BLOB}/component/v2.1.0/${COMPONENT.conformance})`,
    )
  })

  test('links a specification of the same pack to that pack’s page', () => {
    const packed = { ...source, tag: 'v3.0.0', versions: { core: '3.0.0', component: '3.0.0' } }
    expect(releasedText('[core](../core/spec.md#envelope) [ADR](a.md)', packed)).toBe(
      `[core](${SITE}/reference/releases/v3.0.0/core/spec/#envelope) ` +
        `[ADR](${BLOB}/v3.0.0/${COMPONENT.dir}/a.md)`,
    )
  })

  test('links a specification the release does not require to GitHub at the tag', () => {
    expect(released('[blueprint](../blueprint/spec.md#nodes)')).toBe(
      `[blueprint](${BLOB}/component/v2.1.0/${familyPaths('blueprint', 'v2').spec}#nodes)`,
    )
  })

  test('resolves from the directory the text was written in', () => {
    const file = CONFORMANCE_FORMAT_FILE
    const text = `[core](${repoLink(dirname(file), CORE.spec)}#phases)`
    expect(releasedText(text, { ...source, file })).toBe(
      `[core](${SITE}/reference/core/v2.3.0/spec/#phases)`,
    )
  })

  test.each([
    ['a fragment', '[§4](#envelope)'],
    ['a full URL', '[x](https://example.com/a)'],
    ['a mail link', '[x](mailto:a@example.com)'],
    ['a link quoted in a code span', 'Write `[core](../core/spec.md)`.'],
    ['a link in a fenced block', '```md\n[core](../core/spec.md)\n```\n'],
    ['a link in a tilde fence', '~~~\n[core](../core/spec.md)\n~~~\n'],
  ])('leaves %s as written', (_name, text) => {
    expect(released(text)).toBe(text)
  })

  test('rewrites a link whose text is code, and one after a fenced block', () => {
    expect(released('```\na\n```\n[`kind`](../core/spec.md)')).toBe(
      `\`\`\`\na\n\`\`\`\n[\`kind\`](${SITE}/reference/core/v2.3.0/spec/)`,
    )
  })

  test('refuses a link that leaves the repository', () => {
    expect(() => released('[x](../../../../etc/passwd)')).toThrow(/escapes the repository/)
  })

  test('leaves no relative link', () => {
    const text = released('[a](../core/spec.md) [b](conformance/) [c](#d) [e](//cdn.example)')
    expect(linkTargets(text).filter((target) => !staysAsWritten(target))).toEqual([])
  })
})

test('repoTarget names the family a path leads to, in either layout, and nothing for another file', () => {
  expect(repoTarget(COMPONENT.spec, '../core/spec.md#a').family).toBe('core')
  const nested = `${SPECIFICATIONS_ROOT}/component/v2/spec.md`
  expect(repoTarget(nested, '../../core/v2/spec.md#a').family).toBe('core')
  expect(repoTarget(COMPONENT.spec, 'CHANGELOG.md').family).toBeNull()
})

describe('sourcePaths', () => {
  test('finds a path under the specifications directory, however it is reached', () => {
    expect(sourcePaths(`"clause": "${CORE.spec}#envelope"`)).toEqual([`${CORE.spec}#envelope`])
    expect(sourcePaths(`see \`../../${CORE.dir}/\`, twice ../../${CORE.dir}/`)).toEqual([
      `../../${CORE.dir}/`,
    ])
  })

  test('finds nothing in a full URL or in a word that only looks like one', () => {
    expect(sourcePaths(`[x](${BLOB}/core/v2.0.0/${CORE.spec})`)).toEqual([])
    expect(sourcePaths(`${SITE}/core/v2/core.schema.json`)).toEqual([])
    expect(sourcePaths('The specifications/schemas split')).toEqual([])
  })
})
