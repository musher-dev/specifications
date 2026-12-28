/**
 * Which sentences are rules, which IDs hold them, and what a fingerprint reads.
 */
import { describe, expect, test } from 'bun:test'
import { readBlocks, readDeclarations, readRules } from './requirement-text.ts'

const DECLARED = new Set(['CORE-ENV-001', 'CORE-ENV-002'])
const rules = (...lines: string[]) =>
  readRules(lines.join('\n'), DECLARED).map(({ line, sentence, ids }) => [line, sentence, ids])
const fingerprints = (text: string) =>
  readDeclarations(text, 'spec.md').map(({ fingerprint }) => fingerprint)

describe('readRules', () => {
  test('finds an obliging sentence, joined across lines and without its links', () => {
    expect(rules('One. A tool MUST', 'read [§2](#two). It MAY stop.')).toEqual([
      [1, 'A tool MUST read §2.', []],
    ])
  })

  test('takes the IDs a block declares, and the declared ones it cites', () => {
    expect(
      rules(
        '| <a id="CORE-ENV-001"></a>`CORE-ENV-001` | It MUST be `v2`. |',
        '',
        'It MUST hold, by [`CORE-ENV-002`](#CORE-ENV-002).',
        '',
        'It MUST hold, by CORE-ENV-999.',
      ).map(([, , ids]) => ids),
    ).toEqual([['CORE-ENV-001'], ['CORE-ENV-002'], []])
  })

  test('says when the ID is only cited', () => {
    const text = '<a id="CORE-ENV-001"></a>It MUST a.\n\nIt MUST b, by CORE-ENV-001.'
    expect(readRules(text, DECLARED).map((rule) => rule.citedOnly)).toEqual([false, true])
  })

  test('gives a list or table to the paragraph before it, and a later paragraph to none', () => {
    const text = [
      '<a id="CORE-ENV-001"></a>**`CORE-ENV-001`**: each of these:',
      '',
      '- it MUST a;',
      '',
      '| It MUST b |',
      '',
      'It MUST c.',
      '',
      '- it MUST d',
    ]
    expect(rules(...text).map(([, , ids]) => ids)).toEqual([
      ['CORE-ENV-001'],
      ['CORE-ENV-001'],
      [],
      [],
    ])
  })

  test('reads no rule in the BCP 14 paragraph, a heading, a fence or a code span', () => {
    expect(
      rules(
        'The key words "MUST", "MUST NOT" and "REQUIRED" are to be read as BCP 14 says.',
        '',
        '## It MUST',
        '',
        '```yaml',
        'a: MUST',
        '```',
        '',
        '`sslMode` is `PREFERRED` or `REQUIRED`.',
      ),
    ).toEqual([])
  })

  test('reads a rule in a block quote, and on past a closed fence', () => {
    expect(rules('> It MUST a.', '', '````', '```', '````', '', 'It MUST b.')).toEqual([
      [1, 'It MUST a.', []],
      [7, 'It MUST b.', []],
    ])
  })

  test('keeps the sentence that says what is REQUIRED', () => {
    expect(rules('- `via` names the slot. REQUIRED: a reader needs it.')).toEqual([
      [1, '- `via` names the slot. REQUIRED: a reader needs it.', []],
    ])
  })
})

describe('readBlocks', () => {
  test('does not take a wrapped line that begins with a number for a list', () => {
    expect(readBlocks('at most\n280. Then more').map((block) => block.kind)).toEqual(['paragraph'])
    expect(readBlocks('1. a\n2. b').map((block) => block.kind)).toEqual(['item', 'item'])
  })
})

describe('a fingerprint', () => {
  const rule =
    '<a id="CORE-ENV-001"></a>**`CORE-ENV-001`**: it MUST match [§2](#two), `[a-z](?:b)`.'

  test('survives a new wrap, a retargeted link and an added anchor', () => {
    const same = rule
      .replace('it MUST match', 'it\nMUST   match')
      .replace('(#two)', '(../core/v2/spec.md#second_(old))')
      .replace('**`', '<a id="alias"></a>**`')
    expect(fingerprints(same)).toEqual(fingerprints(rule))
  })

  test('survives a table drawn with other spacing', () => {
    const row = '<a id="CORE-ENV-001"></a>See:\n\n| A | B |\n|---|---|\n| a | b |'
    expect(fingerprints(row.replace('|---|---|\n| a | b |', '| --- | :-: |\n|a|  b|'))).toEqual(
      fingerprints(row),
    )
  })

  test('changes with a word, a link’s text, or a pattern that looks like a link', () => {
    for (const reworded of [
      rule.replace('MUST', 'SHOULD'),
      rule.replace('[§2]', '[§3]'),
      rule.replace('(?:b)', '(?:c)'),
    ])
      expect(fingerprints(reworded)).not.toEqual(fingerprints(rule))
  })

  test('covers the table under the paragraph, and not the paragraph after it', () => {
    const text = `${rule}\n\n| a | b |\n\nWhy.`
    expect(fingerprints(text.replace('| b', '| c'))).not.toEqual(fingerprints(text))
    expect(fingerprints(text.replace('Why.', 'Because.'))).toEqual(fingerprints(text))
  })
})
