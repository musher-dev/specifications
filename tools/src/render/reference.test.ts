/**
 * The reference model loses nothing, and says so where it cannot.
 *
 * Each case here is a construct that appears in a real bundle, written as the
 * subtree it appears as, so a failure names something a reader can go and look
 * at. The last block runs against the three built bundles: it is the drift
 * guard, and a construct entering the contract that this reader has no case for
 * fails there rather than shipping a page that omits whatever it meant.
 */
import { describe, expect, test } from 'bun:test'
import { discoverKinds, type Json } from '../lib/layout.ts'
import { familyBundle } from '../schema/bundle.ts'
import { buildReference, renderReference } from './reference.ts'

function model(defs: { [k: string]: Json }, root: { [k: string]: Json } = {}) {
  return buildReference(
    { $schema: 'x', $id: 'y', title: 'T', type: 'object', $defs: defs, ...root },
    'component',
    'v1',
  )
}

function field(defs: { [k: string]: Json }, type: string, name: string) {
  const found = model(defs)
    .types.find((t) => t.name === type)
    ?.fields.find((f) => f.name === name)
  if (found === undefined) throw new Error(`no ${type}.${name}`)
  return found
}

/**
 * `then` written as a computed key throughout: it is a JSON Schema keyword here,
 * but a static `then` property trips biome's noThenProperty, which exists to
 * catch an accidental thenable. The keyword is the point in a schema fixture.
 */
const THEN = 'then'

/** A one-type bundle whose single field carries `schema`. */
function withField(schema: Json, extra: { [k: string]: Json } = {}) {
  return { T: { type: 'object', additionalProperties: false, properties: { f: schema }, ...extra } }
}

describe('nullable fields', () => {
  test('is decided by a null branch, not by branch count', () => {
    const f = field(withField({ anyOf: [{ type: 'string' }, { type: 'null' }] }), 'T', 'f')
    expect(f.nullable).toBe(true)
    expect(f.shape).toEqual({ kind: 'scalar', type: 'string' })
  })

  test('two live branches with no null branch are an alternation, not nullable', () => {
    const f = field(
      withField({ anyOf: [{ pattern: '^a' }, { pattern: '^b' }], type: 'string', maxLength: 256 }),
      'T',
      'f',
    )
    expect(f.nullable).toBe(false)
    expect(f.shape.kind).toBe('alternation')
  })

  test('a sibling assertion beside anyOf survives as a constraint', () => {
    const f = field(
      withField({ anyOf: [{ pattern: '^a' }, { pattern: '^b' }], type: 'string', maxLength: 256 }),
      'T',
      'f',
    )
    expect(f.constraints).toEqual([{ name: 'maxLength', value: 256 }])
  })

  test('three branches including null are nullable and still a union of two', () => {
    const f = field(
      withField({ anyOf: [{ type: 'string' }, { type: 'integer' }, { type: 'null' }] }),
      'T',
      'f',
    )
    expect(f.nullable).toBe(true)
    expect(f.shape.kind).toBe('alternation')
  })
})

describe('unions selected by key', () => {
  // The real ComponentOutputFrom: every field declared on the type, and a
  // oneOf whose branches say only which keys select a form.
  const from = (extra: { [k: string]: Json } = {}): { [k: string]: Json } => ({
    T: {
      type: 'object',
      additionalProperties: false,
      properties: {
        value: { type: 'string' },
        endpoint: { type: 'string' },
        property: { type: 'string' },
      },
      oneOf: [
        { properties: { value: true }, required: ['value'] },
        { properties: { endpoint: true, property: true }, required: ['endpoint', 'property'] },
      ],
      dependentRequired: { property: ['endpoint'] },
      ...extra,
    },
  })

  test('reads each branch as the keys that select a form, in authored order', () => {
    const type = model(from()).types.find((t) => t.name === 'T')
    expect(type?.choice).toEqual({ forms: [['value'], ['endpoint', 'property']] })
    expect(type?.dependencies).toEqual([{ field: 'property', requires: ['endpoint'] }])
  })

  test('renders the forms as one sentence, and the dependency as another', () => {
    const html = renderReference(model(from()), {
      schemaPath: '/schema.json',
      prosePath: null,
      examplesPath: null,
      sourceUrl: '/source',
      links: null,
    })
    expect(html).toContain(
      'Exactly one of <code>value</code> or <code>endpoint</code> with <code>property</code> is present.',
    )
    expect(html).toContain('<code>property</code> requires <code>endpoint</code>.')
  })

  test('a type with no oneOf has no choice', () => {
    const type = model(withField({ type: 'string' })).types[0]
    expect(type?.choice).toBeUndefined()
    expect(type?.dependencies).toEqual([])
  })

  test('a branch asserting more than its keys is refused', () => {
    const defs = from({
      oneOf: [
        { properties: { value: { const: 'x' } }, required: ['value'] },
        { properties: { endpoint: true }, required: ['endpoint'] },
      ],
    })
    expect(() => model(defs)).toThrow(/not a key-selected branch/)
  })

  test('a branch selecting by a key the type does not declare is refused', () => {
    const defs = from({
      oneOf: [
        { properties: { value: true }, required: ['value'] },
        { properties: { git: true }, required: ['git'] },
      ],
    })
    expect(() => model(defs)).toThrow(/selects by "git"/)
  })

  test('a dependency naming an undeclared field is refused', () => {
    expect(() => model(from({ dependentRequired: { property: ['nope'] } }))).toThrow(
      /must list fields the type declares/,
    )
  })
})

describe('maps', () => {
  test('takes its key name from the resolved value type, not the map property', () => {
    const f = field(
      {
        V: {
          type: 'object',
          additionalProperties: false,
          properties: {},
          'x-additionalPropertiesName': 'endpointName',
        },
        T: {
          type: 'object',
          additionalProperties: false,
          properties: {
            f: {
              type: 'object',
              additionalProperties: { $ref: '#/$defs/V' },
              propertyNames: { pattern: '^[a-z]+$' },
            },
          },
        },
      },
      'T',
      'f',
    )
    expect(f.shape).toMatchObject({
      kind: 'map',
      keyName: 'endpointName',
      named: true,
      keyPattern: '^[a-z]+$',
    })
  })

  test('an unannotated value type falls back and is reported, not dropped', () => {
    const built = model({
      V: { type: 'object', additionalProperties: false, properties: {} },
      T: {
        type: 'object',
        additionalProperties: false,
        properties: { f: { type: 'object', additionalProperties: { $ref: '#/$defs/V' } } },
      },
    })
    const f = built.types.find((t) => t.name === 'T')?.fields[0]
    expect(f?.shape).toMatchObject({ kind: 'map', named: false })
    expect(built.notes.join()).toContain('map key unnamed')
  })

  test('additionalProperties:false is a closed record, never a map', () => {
    const built = model({ T: { type: 'object', additionalProperties: false, properties: {} } })
    expect(built.types[0]?.closed).toBe(true)
  })

  test('additionalProperties inside a negation is not a map', () => {
    // The real ComponentWorkload/allOf/4/if/.../not: it declares no `type`, so
    // requiring type:"object" keeps it out of the map path.
    const built = model({
      T: {
        type: 'object',
        additionalProperties: false,
        properties: { f: { type: 'object' } },
        allOf: [
          {
            if: {
              properties: { f: { not: { additionalProperties: { not: { properties: {} } } } } },
              required: ['f'],
            },
            [THEN]: { required: ['f'] },
          },
        ],
      },
    })
    expect(built.types[0]?.conditions).toHaveLength(1)
    // The property under test: the negation subtree produced no map anywhere.
    expect(JSON.stringify(built)).not.toContain('"kind":"map"')
    expect(built.notes).toEqual([])
  })
})

describe('conditionals', () => {
  test('the false subschema reads as forbidden, and its else as required', () => {
    const built = model({
      T: {
        type: 'object',
        additionalProperties: false,
        properties: { a: { type: 'string' }, b: { type: 'integer' } },
        if: { properties: { a: { pattern: '^\\.' } }, required: ['a'] },
        [THEN]: { properties: { b: false } },
        else: { required: ['b'] },
      },
    })
    const condition = built.types[0]?.conditions[0]
    expect(condition?.when.kind).toBe('pattern')
    expect(condition?.consequent).toEqual([{ field: 'b', detail: 'must not be present' }])
    expect(condition?.alternative).toEqual([{ field: 'b', detail: 'is required' }])
  })

  test('a required key tested only for its type reads as present', () => {
    // The real BlueprintParameter: a generator forbids a default beside it.
    const built = model({
      T: {
        type: 'object',
        additionalProperties: false,
        properties: { generator: { type: 'object' }, default: { type: 'string' } },
        allOf: [
          {
            if: { properties: { generator: { type: 'object' } }, required: ['generator'] },
            [THEN]: { properties: { default: false } },
          },
        ],
      },
    })
    const condition = built.types[0]?.conditions[0]
    expect(condition?.when).toEqual({ kind: 'present', field: 'generator' })
    expect(condition?.consequent).toEqual([{ field: 'default', detail: 'must not be present' }])
  })

  test('a type test on a key the if does not require stays opaque', () => {
    const built = model({
      T: {
        type: 'object',
        additionalProperties: false,
        properties: { f: { type: 'object' } },
        allOf: [
          {
            $comment: 'why',
            if: { properties: { f: { type: 'object' } } },
            [THEN]: { required: ['f'] },
          },
        ],
      },
    })
    expect(built.types[0]?.conditions[0]?.when.kind).toBe('opaque')
  })

  test('a $ref narrowed by a sibling required reports both halves', () => {
    const built = model({
      P: { type: 'object', additionalProperties: false, properties: {} },
      T: {
        type: 'object',
        additionalProperties: false,
        properties: { h: { $ref: '#/$defs/P' }, k: { type: 'string' } },
        allOf: [
          {
            if: { properties: { k: { const: 'X' } }, required: ['k'] },
            [THEN]: {
              properties: { h: { $ref: '#/$defs/P', required: ['readiness'] } },
              required: ['h'],
            },
          },
        ],
      },
    })
    const detail = built.types.find((t) => t.name === 'T')?.conditions[0]?.consequent[0]?.detail
    expect(detail).toContain('is a P')
    expect(detail).toContain('`readiness` required')
    expect(detail).toContain('is required')
  })

  test('a condition it cannot phrase is opaque and keeps its comment', () => {
    const built = model({
      T: {
        type: 'object',
        additionalProperties: false,
        properties: { f: { type: 'object' } },
        allOf: [
          {
            $comment: 'why this shape',
            if: { not: { properties: {} } },
            [THEN]: { required: ['f'] },
          },
        ],
      },
    })
    expect(built.types[0]?.conditions[0]?.when.kind).toBe('opaque')
    expect(built.types[0]?.conditions[0]?.comment).toBe('why this shape')
  })
})

describe('refusals and totality', () => {
  test('an unhandled keyword throws by name', () => {
    expect(() => model(withField({ type: 'array', prefixItems: [{ type: 'string' }] }))).toThrow(
      /declares "prefixItems"/,
    )
  })

  test('a deprecated field is marked, and the annotation is refused off a field', () => {
    const shape = { type: 'array', items: { type: 'string' } }
    expect(field(withField({ ...shape, deprecated: true }), 'T', 'f').deprecated).toBe(true)
    expect(field(withField(shape), 'T', 'f').deprecated).toBe(false)
    const html = renderReference(model(withField({ ...shape, deprecated: true })), {
      schemaPath: '/schema.json',
      prosePath: null,
      examplesPath: null,
      sourceUrl: '/source',
      links: null,
    })
    expect(html).toContain('<span class="badge">deprecated</span>')
    const inItems = { type: 'array', items: { type: 'string', deprecated: true } }
    expect(() => model(withField(inItems))).toThrow(/declares "deprecated"/)
  })

  test('an array type throws rather than being guessed at', () => {
    expect(() => model(withField({ type: ['string', 'null'] }))).toThrow(/array "type"/)
  })

  test('a title below the root is ignored, not rendered', () => {
    const f = field(withField({ type: 'string', title: 'Restated Key' }), 'T', 'f')
    expect(JSON.stringify(f)).not.toContain('Restated Key')
  })

  test('is total on the bundle shape the test fixture writes', () => {
    const built = buildReference(
      { $schema: 'x', $id: 'y', title: 'Musher component Document', type: 'object' },
      'component',
      'v1',
    )
    expect(built.types).toHaveLength(0)
    expect(built.root.fields).toHaveLength(0)
    expect(built.title).toBe('Musher component Document')
  })

  test('a documented null default is a value, not an absence', () => {
    const f = field(
      withField({ anyOf: [{ type: 'string' }, { type: 'null' }], default: null }),
      'T',
      'f',
    )
    expect(f.documented).toEqual({ value: null })
  })

  test('a field with no default carries none', () => {
    expect(field(withField({ type: 'string' }), 'T', 'f').documented).toBeUndefined()
  })
})

describe('what the model refuses or keeps', () => {
  test('every enum member survives, whatever its type', () => {
    const f = field(withField({ type: 'string', enum: ['A', 1, null, 'B'] }), 'T', 'f')
    expect(f.shape).toEqual({ kind: 'enum', type: 'string', values: ['A', 1, null, 'B'] })
  })

  test('an untyped enum is not relabelled as a string', () => {
    const f = field(withField({ enum: [1, 2] }), 'T', 'f')
    expect(f.shape).toEqual({ kind: 'enum', type: undefined, values: [1, 2] })
  })

  for (const keyword of ['allOf', 'not', 'if', 'properties']) {
    test(`${keyword} in shape position is refused, not rendered as an untyped value`, () => {
      // Legitimate inside a conditional, where predicateOf and effectsOf read
      // it; meaningless here, and returning `any` would drop a whole type.
      expect(() => model(withField({ type: 'object', [keyword]: {} }))).toThrow(
        new RegExp(`carries "${keyword}" where a shape is expected`),
      )
    })
  }

  test('a note from the root type is recorded once, not twice', () => {
    const built = buildReference(
      {
        $schema: 'x',
        $id: 'y',
        title: 'T',
        type: 'object',
        additionalProperties: false,
        properties: { m: { type: 'object', additionalProperties: { type: 'string' } } },
      },
      'component',
      'v1',
    )
    expect(built.notes).toHaveLength(1)
  })
})

describe('determinism', () => {
  test('types come out sorted however they went in', () => {
    const forward = model({ A: { type: 'object' }, B: { type: 'object' }, C: { type: 'object' } })
    const reverse = model({ C: { type: 'object' }, B: { type: 'object' }, A: { type: 'object' } })
    expect(forward.types.map((t) => t.name)).toEqual(['A', 'B', 'C'])
    expect(JSON.stringify(forward)).toBe(JSON.stringify(reverse))
  })
})

describe('the published bundles', () => {
  // Kinds only: core publishes no bundle to render.
  const families = discoverKinds()

  for (const family of families) {
    const bundle = JSON.parse(familyBundle(family) ?? 'null') as Json

    test(`${family.name}: builds, with every construct accounted for`, () => {
      const built = buildReference(bundle, family.name, family.major)
      expect(built.types.length + built.root.fields.length).toBeGreaterThan(0)
    })

    test(`${family.name}: every opaque condition carries the comment explaining it`, () => {
      const built = buildReference(bundle, family.name, family.major)
      for (const type of built.types) {
        for (const condition of type.conditions) {
          if (condition.when.kind !== 'opaque') continue
          // The only readable form of a condition no phrasing does justice to.
          expect(condition.comment).toBeString()
        }
      }
    })
  }

  test('every map in every bundle names its key', () => {
    // The reference falls back to a generic label rather than failing, so
    // without this a newly added map would quietly ship a page saying `name`.
    const notes = families.flatMap(
      (family) =>
        buildReference(
          JSON.parse(familyBundle(family) ?? 'null') as Json,
          family.name,
          family.major,
        ).notes,
    )
    expect(notes).toEqual([])
  })
})

test('a null default remains an annotation in rendered reference', () => {
  const html = renderReference(model(withField({ type: 'string', default: null })), {
    schemaPath: '/schema.json',
    prosePath: null,
    examplesPath: null,
    sourceUrl: '/source',
    links: null,
  })
  expect(html).toContain('documented default <code>null</code>')
  expect(html).not.toContain('absent means')
})
