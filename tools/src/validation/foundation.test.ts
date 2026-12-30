import { afterEach, describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { discoverFamilies, discoverKinds, type Family, type Json, repoLink } from '../lib/layout.ts'
import { FixtureRepo } from '../testing/fixture.ts'
import { MAX_DEPTH, parseDocument, parseDocumentBytes } from './document.ts'
import {
  credential,
  inspectValue,
  type RecordContext,
  type ResolutionContext,
  type ResolvedValue,
  reconcileSpecifications,
  resolutionRecord,
  resolveDeployment,
  sameResolution,
} from './resolution.ts'
import { validateDocument } from './validator.ts'
import { encodeEnvironment, valueFits } from './values.ts'

const families = discoverKinds()
function kind(name: string): Family {
  const found = families.find((f) => f.name === name)
  if (found === undefined) throw new Error(`no ${name} family`)
  return found
}
const componentFamily = kind('component')
const blueprintFamily = kind('blueprint')
const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})
const component = (inputs: object = {}, outputs: object = {}) => ({
  specVersion: 'v2',
  kind: 'COMPONENT',
  metadata: { revision: 1, description: 'A synthetic worker.' },
  spec: {
    type: 'WORKER',
    workload: { source: { image: `example/worker@sha256:${'a'.repeat(64)}` } },
    contract: { inputs, outputs },
  },
})
const input = (schema: object = { type: 'string' }, extra: object = {}) => ({
  description: 'A value',
  schema,
  target: { envVar: 'VALUE' },
  ...extra,
})
function item(
  components: Record<string, object>,
  bindings: Record<string, object>,
  parameters: object = {},
) {
  const root = mkdtempSync(join(tmpdir(), 'musher-foundation-'))
  roots.push(root)
  const itemRoot = join(root, 'app')
  mkdirSync(itemRoot)
  const nodes = Object.fromEntries(
    Object.entries(components).map(([name, c]) => {
      writeFileSync(join(itemRoot, `${name}.yaml`), JSON.stringify(c))
      return [
        name,
        {
          componentRef: `./${name}.yaml`,
          compute: { profile: 'general.standard.small' },
          bindings: bindings[name] ?? {},
        },
      ]
    }),
  )
  const document = {
    specVersion: 'v2',
    kind: 'BLUEPRINT',
    metadata: { slug: 'app', revision: 1, description: 'A synthetic application.' },
    spec: { nodes, parameters },
  }
  const documentPath = join(itemRoot, 'blueprint.yaml')
  writeFileSync(documentPath, JSON.stringify(document))
  const context = {
    itemRoot,
    documentPath,
    checkComponent: (bytes: Uint8Array) =>
      validateDocument(componentFamily, bytes).status === 'VALID',
  }
  return { document: document as unknown as Json, context }
}
test('parser rejects complex keys, malformed bytes, unsafe numbers and deep representation', () => {
  for (const source of ['? [a, b]\n: c\n', '? {a: b}\n: c\n'])
    expect(parseDocument(source)).toMatchObject({ errors: [{ code: 'ERR_NON_STRING_KEY' }] })
  expect(parseDocumentBytes(new Uint8Array([0xc3, 0x28]))).toMatchObject({
    errors: [{ code: 'ERR_INVALID_UTF8' }],
  })
  expect(parseDocument('x: 9007199254740993')).toMatchObject({
    errors: [{ code: 'ERR_INVALID_NUMBER' }],
  })
  expect(parseDocument('x: .nan')).toMatchObject({ errors: [{ code: 'ERR_INVALID_NUMBER' }] })
  expect(
    'errors' in parseDocument(`${'['.repeat(MAX_DEPTH + 1)}0${']'.repeat(MAX_DEPTH + 1)}`),
  ).toBe(true)
  expect(() => parseDocument('x: &a [*a]')).not.toThrow()
})
test('logical values validate without coercion and encode separately', () => {
  const schema = { type: 'integer', minimum: 1, maximum: 65535 }
  expect(valueFits(schema, 5432)).toBe(true)
  expect(valueFits(schema, '5432')).toBe(false)
  expect(valueFits(schema, 65536)).toBe(false)
  expect(
    valueFits({ type: 'array', items: { type: 'string', enum: ['a', 'b'] }, uniqueItems: true }, [
      'a',
      'a',
    ]),
  ).toBe(false)
  expect(encodeEnvironment(['a', 'b'])).toBe('["a","b"]')
  expect(encodeEnvironment(false)).toBe('false')
  expect(() => encodeEnvironment('a\0b')).toThrow()
})
test('definition defaults and secrets are validated', () => {
  const c = component({ value: input({ type: 'number' }, { default: 'banana' }) })
  expect(validateDocument(componentFamily, JSON.stringify(c)).diagnostics).toContainEqual(
    expect.objectContaining({ code: 'ERR_VALUE_CONSTRAINT' }),
  )
  const secret = component({
    value: input({ type: 'string' }, { sensitive: true, default: 'synthetic' }),
  })
  expect(validateDocument(componentFamily, JSON.stringify(secret)).diagnostics).toContainEqual(
    expect.objectContaining({ code: 'ERR_SENSITIVE_LITERAL' }),
  )
})
test('unrelated nodes never inherit existing parameter bindings', () => {
  const c = component({ apiKey: input({ type: 'string' }, { required: false }) })
  const first = item({ web: c }, { web: { apiKey: { parameter: 'key' } } }, { key: {} })
  const result = resolveDeployment(first.document, {
    ...first.context,
    parameters: { key: { value: 'synthetic', sensitive: true } },
  })
  expect(result.status).toBe('VALID')
  const second = item({ web: c, other: c }, { web: { apiKey: { parameter: 'key' } } }, { key: {} })
  const added = resolveDeployment(second.document, {
    ...second.context,
    parameters: { key: { value: 'synthetic', sensitive: true } },
  })
  expect(added.status).toBe('VALID')
  expect(added.inputs['other:in:apiKey']).toBeUndefined()
  expect(added.inputs['web:in:apiKey']).toEqual(result.inputs['web:in:apiKey'])
})
test('a variable is authorized, typed, sensitive and never submitted', () => {
  const setup = item(
    { web: component({ url: input() }) },
    { web: { url: { parameter: 'baseURL' } } },
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a Musher `${{ }}` placeholder is data here, not a template literal
    { baseURL: { from: '${{ variables.errors.reportingURL }}' } },
  )
  const variable = {
    value: 'https://synthetic.invalid',
    sensitive: true,
    identity: 'variable-1',
    version: '7',
    authorized: true,
  }
  const resolved = resolveDeployment(setup.document, {
    ...setup.context,
    variables: { 'errors.reportingURL': variable },
  })
  expect(resolved.status).toBe('VALID')
  const url = resolved.inputs['web:in:url']
  if (url === undefined) throw new Error('web:in:url did not resolve')
  expect(url.sensitive).toBe(true)
  expect(inspectValue(url)).toEqual({ sensitive: true, redacted: true })
  expect(resolveDeployment(setup.document, setup.context).status).toBe('INCOMPLETE')
  expect(
    resolveDeployment(setup.document, {
      ...setup.context,
      variables: { 'errors.reportingURL': { ...variable, authorized: false } },
    }).diagnostics,
  ).toContainEqual(expect.objectContaining({ code: 'ERR_VARIABLE_NOT_AUTHORIZED' }))
  expect(
    resolveDeployment(setup.document, {
      ...setup.context,
      variables: { 'errors.reportingURL': { ...variable, value: 123 } },
    }).diagnostics,
  ).toContainEqual(expect.objectContaining({ code: 'ERR_VALUE_CONSTRAINT' }))
  expect(
    resolveDeployment(setup.document, {
      ...setup.context,
      variables: { 'errors.reportingURL': variable },
      parameters: { baseURL: { value: 'https://other.invalid', sensitive: false } },
    }),
  ).toMatchObject({
    status: 'INVALID',
    inputs: {},
    diagnostics: [
      expect.objectContaining({
        code: 'ERR_PARAMETER_NOT_SUBMITTABLE',
        path: '/spec/parameters/baseURL',
        stage: 'parameters',
      }),
    ],
  })
})
test('a variable failure is reported once per parameter, at its from', () => {
  const setup = item(
    { api: component({ url: input() }), web: component({ url: input() }) },
    { api: { url: { parameter: 'reportingURL' } }, web: { url: { parameter: 'reportingURL' } } },
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a Musher `${{ }}` placeholder is data here, not a template literal
    { reportingURL: { from: '${{ variables.errors.reportingURL }}' } },
  )
  const variable = {
    value: 'https://synthetic.invalid',
    sensitive: false,
    identity: 'variable-1',
    version: '7',
    authorized: false,
  }
  const denied = resolveDeployment(setup.document, {
    ...setup.context,
    variables: { 'errors.reportingURL': variable },
  })
  expect(denied.diagnostics).toEqual([
    expect.objectContaining({
      code: 'ERR_VARIABLE_NOT_AUTHORIZED',
      path: '/spec/parameters/reportingURL/from',
      phase: 'resolution',
      stage: 'parameters',
    }),
  ])
  expect(resolveDeployment(setup.document, setup.context).deferred).toEqual([
    {
      rule: 'BP-PARAM-009',
      path: '/spec/parameters/reportingURL/from',
      missing: 'variable:errors.reportingURL',
    },
  ])
})
test('forwarding retains sensitivity and rejects value cycles', () => {
  const c = component(
    { value: input() },
    {
      value: {
        description: 'Forward',
        schema: { type: 'string' },
        from: { input: 'value' },
      },
    },
  )
  const setup = item(
    { web: c, other: c },
    {
      web: { value: { parameter: 'key' } },
      other: { value: { node: 'web', output: 'value' } },
    },
    // BP-UI-005: a submitted parameter binding a required input is offered.
    { key: { ui: { label: 'Key' } } },
  )
  const result = resolveDeployment(setup.document, {
    ...setup.context,
    parameters: { key: { value: 'synthetic', sensitive: true } },
  })
  expect(result.status).toBe('VALID')
  expect(result.outputs['other:out:value']?.sensitive).toBe(true)
  const cycle = item(
    { web: c, other: c },
    {
      web: { value: { node: 'other', output: 'value' } },
      other: { value: { node: 'web', output: 'value' } },
    },
  )
  expect(resolveDeployment(cycle.document, cycle.context).diagnostics).toContainEqual(
    expect.objectContaining({ code: 'ERR_VALUE_CYCLE' }),
  )
})
test('published dependencies are incomplete without context and invalid with a bad digest', () => {
  const ref = '12345678-1234-1234-1234-123456789abc'
  const d = {
    specVersion: 'v2',
    kind: 'BLUEPRINT',
    metadata: { slug: 'app', revision: 1, description: 'A synthetic application.' },
    spec: {
      nodes: {
        web: { componentRef: ref, revision: 1, compute: { profile: 'general.standard.small' } },
      },
    },
  }
  expect(validateDocument(blueprintFamily, JSON.stringify(d)).status).toBe('INCOMPLETE')
  expect(
    validateDocument(blueprintFamily, JSON.stringify(d), { validationScope: 'structural' }).status,
  ).toBe('VALID')
  const source = JSON.stringify(component())
  const invalid = validateDocument(blueprintFamily, JSON.stringify(d), {
    componentDocuments: { [`${ref}@1`]: { source, digest: 'wrong' } },
  })
  expect(invalid.status).toBe('INVALID')
  const root = mkdtempSync(join(tmpdir(), 'musher-foundation-'))
  roots.push(root)
  const itemRoot = join(root, 'app')
  mkdirSync(itemRoot)
  expect(
    validateDocument(blueprintFamily, JSON.stringify(d), {
      itemRoot,
      componentDocuments: {
        [`${ref}@1`]: { source, digest: createHash('sha256').update(source).digest('hex') },
      },
    }).status,
  ).toBe('VALID')
})
test('credentials persist across retries and rotate only by explicit generation', () => {
  const entries = new Map<string, ResolvedValue>()
  let calls = 0
  const store = {
    getOrCreate(key: string, create: () => ResolvedValue) {
      let entry = entries.get(key)
      if (entry === undefined) {
        entry = create()
        entries.set(key, entry)
      }
      return entry
    },
  }
  const create = () => ({ value: `synthetic-${++calls}`, sensitive: false })
  expect(credential(store, 'install', 'key', 0, create)).toEqual(
    credential(store, 'install', 'key', 0, create),
  )
  expect(calls).toBe(1)
  expect(credential(store, 'install', 'key', 1, create).value).toBe('synthetic-2')
})
function recordSetup() {
  const c = component({ value: input() })
  const setup = item(
    { web: c },
    { web: { value: { parameter: 'level' } } },
    { level: { default: 'info' } },
  )
  const components = {
    web: {
      source: 'IMAGE' as const,
      compute: { identity: 'general.standard.small', version: '1' },
      identity: './web.yaml',
      revision: 1,
      digest: `sha256:${createHash('sha256').update(JSON.stringify(c)).digest('hex')}`,
      imageDigest: `sha256:${'a'.repeat(64)}`,
      volumes: {},
      exposure: {},
    },
  }
  const context: RecordContext = {
    ...setup.context,
    snapshot: {
      formatVersion: 1,
      identity: 'deployment-snapshot',
      version: '1',
      parameters: { level: { value: 'debug', sensitive: true } },
      variables: {},
      credentials: {},
      allocations: {},
    },
    specificationDependencies: {
      core: {},
      component: { core: '2.0.0' },
      blueprint: { core: '2.0.0', component: '2.0.0' },
    },
  }
  const versions = { core: '2.0.0', component: '2.0.0', blueprint: '2.0.0' }
  const bytes = Buffer.from(JSON.stringify(setup.document))
  return { setup, components, context, versions, bytes }
}
test('resolution record pins immutable snapshot without exposing submitted values', () => {
  const { bytes, versions, components, context } = recordSetup()
  const first = resolutionRecord(bytes, versions, components, {}, {}, context)
  expect(first.deploymentSnapshot).toEqual({ identity: 'deployment-snapshot', version: '1' })
  expect(JSON.stringify(first)).not.toContain('debug')
  const second = resolutionRecord(
    bytes,
    versions,
    components,
    {},
    {},
    {
      ...context,
      snapshot: {
        ...context.snapshot,
        version: '2',
        parameters: { level: { value: 'info', sensitive: true } },
      },
    },
  )
  expect(sameResolution(first, second)).toBe(false)
  expect(
    sameResolution(first, resolutionRecord(bytes, versions, components, {}, {}, context)),
  ).toBe(true)
})
test('record rejects arbitrary bytes, mismatched nodes, components and dependency releases', () => {
  const { bytes, versions, components, context } = recordSetup()
  expect(() =>
    resolutionRecord(Buffer.from('blueprint'), versions, components, {}, {}, context),
  ).toThrow()
  expect(() => resolutionRecord(bytes, versions, {}, {}, {}, context)).toThrow()
  for (const mismatch of [
    { identity: 'other' },
    { revision: 2 },
    { digest: 'a'.repeat(64) },
    { source: 'EXTERNAL' as const },
    { exposure: { web: 'PUBLIC' } },
  ])
    expect(() =>
      resolutionRecord(
        bytes,
        versions,
        { web: { ...components.web, ...mismatch } },
        {},
        {},
        context,
      ),
    ).toThrow()
  expect(() =>
    resolutionRecord(bytes, { ...versions, core: '2.1.0' }, components, {}, {}, context),
  ).toThrow()
  expect(() =>
    resolutionRecord(
      bytes,
      versions,
      components,
      {},
      {},
      { ...context, specificationDependencies: { core: {}, component: {}, blueprint: {} } },
    ),
  ).toThrow()
})
/** What every specification of one release or pack pins, given the version of each. */
const manifests = (core: string, component: string) => ({
  core: {},
  component: { core },
  blueprint: { core, component },
})
test('record writes the version of a pack for each specification, whatever its major', () => {
  const { bytes, components, context } = recordSetup()
  const recorded = (
    specifications: Record<string, string>,
    specificationDependencies: RecordContext['specificationDependencies'],
  ) =>
    resolutionRecord(
      bytes,
      specifications,
      components,
      {},
      {},
      {
        ...context,
        specificationDependencies,
      },
    ).specifications

  // Blueprint, component and core are v2 in both, as the document's specVersion is.
  for (const version of ['2.20.0', '3.0.0']) {
    const pack = { core: version, component: version, blueprint: version }
    expect(recorded(pack, manifests(version, version))).toEqual(pack)
  }
  const older = { core: '2.1.0', component: '2.6.0', blueprint: '2.7.0' }
  expect(recorded(older, manifests('2.1.0', '2.6.0'))).toEqual(older)

  for (const [core, component, blueprint] of [
    // Two packs, or a pack beside older releases.
    ['3.0.0', '3.0.0', '3.1.0'],
    ['3.0.0', '2.6.0', '2.7.0'],
    ['2.20.0', '3.0.0', '3.0.0'],
    // Releases of v1, which hold no v2.
    ['1.0.0', '1.0.0', '1.0.0'],
  ] as const)
    expect(() => recorded({ core, component, blueprint }, manifests(core, component))).toThrow(
      'unsupported specification edition',
    )
  // Two packs of one major: what the later one pins is itself, and not the earlier.
  expect(() =>
    recorded(
      { core: '2.20.0', component: '2.21.0', blueprint: '2.21.0' },
      manifests('2.21.0', '2.21.0'),
    ),
  ).toThrow('inconsistent specification dependency editions')
})
describe('the majors of what a record pins', () => {
  /** Specifications whose §2 applies what is given, in a repository of their own. */
  function specifications(
    applies: Record<string, { major: string; applies: Record<string, string> }>,
  ): { blueprint: Family; families: Family[] } {
    const fx = new FixtureRepo()
    roots.push(fx.root)
    for (const [name, { major, applies: applied }] of Object.entries(applies)) {
      const { dir } = fx.paths(name, major)
      const table = Object.entries(applied).map(
        ([other, at]) => `| [${other}](${repoLink(dir, fx.paths(other, at).spec)}) | ${at} |`,
      )
      const prose = fx.kindSpec(name).replace(/^\| \[core\].*$/m, table.join('\n'))
      fx.writeSpec(name, major, name === 'core' ? '## <a id="scope"></a>1. Scope\n' : prose)
    }
    const found = discoverFamilies(fx.root)
    const blueprint = found.find((f) => f.name === 'blueprint')
    if (blueprint === undefined) throw new Error('fixture has no blueprint')
    return { blueprint, families: found }
  }
  const pinned = (core: string, component: string, blueprint: string) => ({
    core,
    component,
    blueprint,
  })

  test('come from what each specification declares: pack 3.0.0 may hold one at v3', () => {
    const { blueprint, families } = specifications({
      core: { major: 'v2', applies: {} },
      component: { major: 'v3', applies: { core: 'v2' } },
      blueprint: { major: 'v2', applies: { core: 'v2', component: 'v3' } },
    })
    const check = (core: string, component: string, own: string) =>
      reconcileSpecifications(
        blueprint,
        families,
        pinned(core, component, own),
        manifests(core, component),
      )
    expect(() => check('3.0.0', '3.0.0', '3.0.0')).not.toThrow()
    // Releases of their own say their major.
    expect(() => check('2.1.0', '3.0.0', '2.7.0')).not.toThrow()
    expect(() => check('2.1.0', '2.6.0', '2.7.0')).toThrow('unsupported specification edition')
    // Nothing at 2.x.y holds component v3, a pack included.
    expect(() => check('2.20.0', '2.20.0', '2.20.0')).toThrow('unsupported specification edition')
  })

  test('are refused where two specifications apply another at different majors', () => {
    const { blueprint, families } = specifications({
      core: { major: 'v3', applies: {} },
      component: { major: 'v2', applies: { core: 'v2' } },
      blueprint: { major: 'v2', applies: { core: 'v3', component: 'v2' } },
    })
    expect(() =>
      reconcileSpecifications(
        blueprint,
        families,
        pinned('3.0.0', '3.0.0', '3.0.0'),
        manifests('3.0.0', '3.0.0'),
      ),
    ).toThrow('inconsistent specification dependency editions')
  })
})
test('reference-free templates validate known values and authored secrets', () => {
  const output = {
    description: 'constant template',
    schema: { type: 'string', minLength: 8 },
    sensitive: true,
    from: { template: 'short' },
  }
  const result = validateDocument(componentFamily, JSON.stringify(component({}, { value: output })))
  expect(result.diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code: 'ERR_VALUE_CONSTRAINT',
        path: '/spec/contract/outputs/value/from/template',
      }),
      expect.objectContaining({
        code: 'ERR_SENSITIVE_LITERAL',
        path: '/spec/contract/outputs/value/from/template',
      }),
    ]),
  )
})
test('unknown submitted parameter keys fail before defaults can hide misspellings', () => {
  const { setup } = recordSetup()
  const result = resolveDeployment(setup.document, {
    ...setup.context,
    parameters: { verbosity: { value: 'debug', sensitive: false } },
  })
  expect(result).toMatchObject({
    status: 'INVALID',
    inputs: {},
    diagnostics: [
      expect.objectContaining({
        code: 'ERR_UNKNOWN_PARAMETER',
        phase: 'resolution',
        stage: 'parameters',
      }),
    ],
  })
})
test('whole-value object and array enum members cannot acquire scalar enum labels', () => {
  for (const [schema, label] of [
    [
      { type: 'object', properties: {}, additionalProperties: false, enum: [{}] },
      '[object Object]',
    ],
    [{ type: 'array', items: { type: 'string' }, enum: [['a']] }, 'a'],
  ] as const) {
    const setup = item(
      { web: component({ value: input(schema) }) },
      { web: { value: { parameter: 'p' } } },
      { p: { ui: { label: 'Value', enumLabels: { [label]: 'Invalid label' } } } },
    )
    expect(
      validateDocument(blueprintFamily, JSON.stringify(setup.document), setup.context).diagnostics,
    ).toContainEqual(expect.objectContaining({ code: 'ERR_UNKNOWN_ENUM_MEMBER' }))
  }
})
test('endpoint ports derive from declarations and allocation views cannot disagree', () => {
  const c = component(
    {},
    {
      port: {
        description: 'port',
        schema: { type: 'integer' },
        from: { endpoint: 'web', property: 'privatePort' },
      },
    },
  )
  const service = {
    ...c,
    spec: {
      ...c.spec,
      type: 'SERVICE',
      workload: {
        source: { image: `example/service@sha256:${'a'.repeat(64)}` },
        endpoints: { web: { protocol: 'HTTP', targetPort: 8080 } },
      },
    },
  }
  const setup = item({ web: service }, {})
  expect(resolveDeployment(setup.document, setup.context)).toMatchObject({
    status: 'VALID',
    outputs: { 'web:out:port': { value: 8080 } },
  })
  const invalid = {
    identity: 'allocation',
    version: '1',
    privateHostname: 'web.internal',
    privatePort: 9090,
  }
  expect(
    resolveDeployment(setup.document, {
      ...setup.context,
      allocations: { web: { web: invalid } },
    }),
  ).toMatchObject({
    status: 'INVALID',
    diagnostics: [
      expect.objectContaining({ code: 'ERR_INVALID_RESOLUTION_CONTEXT', stage: 'allocation' }),
    ],
  })
})
test('malformed allocation context returns diagnostics without throwing', () => {
  const { setup } = recordSetup()
  for (const allocations of [
    null,
    [],
    { web: null },
    { web: { web: null } },
    { web: { web: { identity: 'allocation', version: '1', public: null } } },
  ]) {
    expect(
      resolveDeployment(setup.document, {
        ...setup.context,
        allocations: allocations as unknown as ResolutionContext['allocations'],
      }).status,
    ).toBe('INVALID')
  }
})

test('dynamic output constraints report actual component location and resolution stage', () => {
  const c = component(
    {},
    {
      hostname: {
        description: 'hostname',
        schema: { type: 'string', minLength: 30 },
        from: { endpoint: 'web', property: 'privateHostname' },
      },
    },
  )
  const service = {
    ...c,
    spec: {
      ...c.spec,
      type: 'SERVICE',
      workload: {
        source: { image: `example/service@sha256:${'a'.repeat(64)}` },
        endpoints: { web: { protocol: 'HTTP', targetPort: 8080 } },
      },
    },
  }
  const setup = item({ web: service }, {})
  expect(
    resolveDeployment(setup.document, {
      ...setup.context,
      allocations: {
        web: { web: { identity: 'allocation', version: '1', privateHostname: 'short.internal' } },
      },
    }).diagnostics,
  ).toContainEqual(
    expect.objectContaining({
      code: 'ERR_VALUE_CONSTRAINT',
      phase: 'resolution',
      stage: 'values',
      path: '/spec/nodes/web/componentRef',
      related: [{ artifact: './web.yaml', path: '/spec/contract/outputs/hostname' }],
    }),
  )
})

test('deep concrete syntax is rejected before recursive composition, without misreporting UTF-8', () => {
  const source = `${'['.repeat(10000)}0${']'.repeat(10000)}`
  expect(parseDocument(source)).toMatchObject({ errors: [{ code: 'ERR_DEPTH_EXCEEDED' }] })
  expect(parseDocumentBytes(Buffer.from(source))).toMatchObject({
    errors: [{ code: 'ERR_DEPTH_EXCEEDED' }],
  })
})
