/**
 * Hold the agent briefing to the two interfaces it copies (docs/adr/0084 §4),
 * and to payloads a host would really write. An interface schema refers to no
 * other file, so the copies can only be held equal by a test.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { agentInterfacePath, discoverKinds, REPO_ROOT } from '../../tools/src/lib/layout.ts'
import { strictAjv } from '../../tools/src/schema/lint.ts'

type Schema = Record<string, unknown> & { $defs: Record<string, unknown> }

const agent = discoverKinds().find((family) => family.name === 'agent')
if (agent === undefined) throw new Error('no agent family')
const { major } = agent
const read = (name: Parameters<typeof agentInterfacePath>[2]): Schema =>
  JSON.parse(readFileSync(agentInterfacePath(REPO_ROOT, major, name), 'utf8')) as Schema

const context = read('agent-context')
const computer = read('computer')
const briefing = read('agent-briefing')

/** What a schema says, without the members that only a file's root carries. */
function body(schema: Schema): Record<string, unknown> {
  const root = new Set(['$schema', '$id', '$comment', '$defs', 'title'])
  return Object.fromEntries(Object.entries(schema).filter(([key]) => !root.has(key)))
}

describe('the briefing copies its parts', () => {
  test.each([
    ['BriefingAgent', context],
    ['BriefingComputer', computer],
  ] as const)('%s', (name, source) => {
    expect(briefing.$defs[name]).toEqual(body(source))
    for (const [key, value] of Object.entries(source.$defs)) {
      expect(briefing.$defs[key]).toEqual(value)
    }
  })
})

const ajv = strictAjv()
const validBriefing = ajv.compile(briefing)
const validComputer = ajv.compile(computer)
const scout = { slug: 'scout', profile: { displayName: 'Scout' }, channels: [], surfaces: [] }

describe('a briefing', () => {
  test('needs only the agent context', () => {
    expect(validBriefing({ agent: scout })).toBe(true)
    expect(validBriefing({})).toBe(false)
  })

  test('says where the agent stands', () => {
    expect(
      validBriefing({
        agent: scout,
        assignment: {
          organization: { name: 'Example' },
          desk: {
            slug: 'research',
            name: 'Research',
            purpose: 'Answers questions.',
            position: { key: 'head-of-research', title: 'Head of Research' },
          },
          sponsor: { displayName: 'Sam' },
          actsAs: 'SPONSOR',
        },
        computer: { isolation: 'CONTAINER', vcpus: 2 },
        engine: {
          harness: { name: 'Claude Code', version: '2.1' },
          model: { name: 'claude-opus-5-6' },
        },
      }),
    ).toBe(true)
  })

  test("carries the agent's expertise, and still its deprecated title", () => {
    const profile = { displayName: 'Scout', expertise: 'Research' }
    expect(validBriefing({ agent: { ...scout, profile } })).toBe(true)
    expect(
      validBriefing({ agent: { ...scout, profile: { ...profile, title: 'Researcher' } } }),
    ).toBe(true)
  })

  test.each([
    ['without its title', { key: 'lead' }],
    ['without its key', { title: 'Lead' }],
    ['with a key outside the grammar', { key: 'Team_Lead', title: 'Lead' }],
    ['with a title over 200 characters', { key: 'lead', title: 'x'.repeat(201) }],
    ['with a title over two lines', { key: 'lead', title: 'Team\nlead' }],
    ['with anything else', { key: 'lead', title: 'Lead', vacant: false }],
  ])('refuses a position %s', (_, position) => {
    const desk = { slug: 'research', name: 'Research', position }
    expect(validBriefing({ agent: scout, assignment: { desk } })).toBe(false)
  })

  // AGENT-CHARTER-003: the two stand side by side, each in a member of its own.
  test("holds the agent's charter and its desk's, neither in place of the other", () => {
    const desk = { slug: 'research', name: 'Research' }
    const own = { ...scout, charter: 'It never merges its own changes.' }
    const deskOwn = { ...desk, charter: '## Owns\n\nThe research library.' }
    expect(validBriefing({ agent: own, assignment: { desk: deskOwn } })).toBe(true)
    expect(validBriefing({ agent: own, assignment: { desk } })).toBe(true)
    expect(validBriefing({ agent: scout, assignment: { desk: deskOwn } })).toBe(true)
    expect(validBriefing({ agent: own })).toBe(true)
    expect(
      validBriefing({ agent: own, assignment: { charter: 'It owns the research library.' } }),
    ).toBe(false)
  })

  test.each([
    ['a credential', { agent: scout, credentials: { TOKEN: 'x' } }],
    [
      "a position in the agent's own profile",
      { agent: { ...scout, profile: { displayName: 'Scout', position: 'lead' } } },
    ],
    ['a grant', { agent: scout, assignment: { access: [] } }],
    ['another value of acts as', { agent: scout, assignment: { actsAs: 'MEMBER' } }],
  ])('refuses %s', (_, value) => {
    expect(validBriefing(value)).toBe(false)
  })
})

describe('a computer', () => {
  test.each([
    ['nothing known', {}],
    [
      'a hosted container',
      { isolation: 'CONTAINER', devContainer: false, vcpus: 0.5, memoryMiB: 512 },
    ],
    [
      'a dev container',
      {
        isolation: 'CONTAINER',
        devContainer: true,
        os: { family: 'LINUX', name: 'Ubuntu', version: '24.04' },
        cpuArchitecture: 'x86_64',
        vcpus: 8,
        memoryMiB: 16384,
        diskGiB: 100,
      },
    ],
    [
      'a virtual machine with an accelerator',
      { isolation: 'VIRTUAL_MACHINE', accelerator: { name: 'NVIDIA L4', count: 1, memoryGiB: 24 } },
    ],
    [
      'a laptop used directly',
      { isolation: 'NONE', os: { family: 'MACOS' }, cpuArchitecture: 'arm64' },
    ],
  ])('describes %s', (_, value) => {
    expect(validComputer(value)).toBe(true)
  })

  test.each([
    [
      'a dev container that is not a container',
      { isolation: 'VIRTUAL_MACHINE', devContainer: true },
    ],
    ['a fifth isolation', { isolation: 'DEV_CONTAINER' }],
    ['no processor', { vcpus: 0 }],
    ['an unknown fact written as null', { memoryMiB: null }],
    ['a host name', { hostname: 'build-1' }],
  ])('refuses %s', (_, value) => {
    expect(validComputer(value)).toBe(false)
  })
})
