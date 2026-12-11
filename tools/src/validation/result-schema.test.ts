/**
 * The runner holds every result it produces to core's validation result schema
 * (core v2 §6.1 and §7, docs/adr/0044), and the schema holds the status rules
 * it states.
 */
import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BehaviorCase } from '../conformance/behavior.ts'
import {
  CORE_FAMILY,
  discoverFamilies,
  type Json,
  REPO_ROOT,
  validationResultSchemaPath,
} from '../lib/layout.ts'
import {
  asResult,
  observationProblems,
  resultProblem,
  resultSchema,
  schemaErrors,
} from './result-schema.ts'
import { componentWarnings } from './semantic.ts'
import { validateDocument } from './validator.ts'

const families = discoverFamilies(REPO_ROOT)
const kinds = families.filter((f) => f.role === 'kind')
const core = families.find((f) => f.name === CORE_FAMILY)
if (core === undefined) throw new Error('no core family in this checkout')
const schema = resultSchema(REPO_ROOT, core.major)

describe('the validation result schema', () => {
  test('ships with core', () => {
    expect(existsSync(validationResultSchemaPath(REPO_ROOT, core.major))).toBe(true)
  })

  // Every result the runner produces across the corpus, and every behavioural
  // observation, is held to the schema by `check:conformance` itself
  // (runCase and runBehaviorCases with `checkResults`). These pin the checks.
  test('a runner result is checked without its ok shorthand', () => {
    const valid = { ok: true, ...(result('VALID', [warning]) as object) }
    expect(asResult(valid)).toEqual(result('VALID', [warning]))
    expect(resultProblem(schema, valid)).toBeNull()
    expect(resultProblem(schema, { ok: false, ...(result('INVALID', []) as object) })).toContain(
      '/',
    )
  })

  test('a validate observation is a result; any other is checked diagnostic by diagnostic', () => {
    expect(observationProblems(schema, 'validate', result('INVALID', [error]))).toEqual([])
    expect(observationProblems(schema, 'validate', result('INVALID', []))).toHaveLength(1)
    expect(observationProblems(schema, 'resolve', { diagnostics: [error, warning] })).toEqual([])
    expect(
      observationProblems(schema, 'resolve', { diagnostics: [error, { code: 'X' }] }),
    ).toHaveLength(1)
    expect(observationProblems(schema, 'resolve', { value: 1 })).toEqual([])
  })

  test('accepts every fixture expectation', () => {
    const rejected: string[] = []
    for (const family of kinds) {
      const path = join(family.conformanceDir, 'behavior.json')
      if (!existsSync(path)) continue
      for (const c of JSON.parse(readFileSync(path, 'utf8')) as BehaviorCase[])
        for (const d of c.diagnostics ?? [])
          if (!schema.expectedDiagnostic(d))
            rejected.push(`${family.name}/${c.id}: ${schemaErrors(schema.expectedDiagnostic)}`)
    }
    expect(rejected).toEqual([])
  })

  const error = { code: 'ERR_UNKNOWN_FIELD', severity: 'ERROR', phase: 'structural', path: '/x' }
  const warning = {
    code: 'WARN_ENDPOINT_SERVER_NAME',
    severity: 'WARNING',
    phase: 'semantic',
    path: '/spec/workload/endpoints/web',
  }
  const deferred = { rule: 'COMP-EP-019', path: '', missing: 'platform:privilegedPorts' }
  const result = (status: string, diagnostics: Json[], deferredList: Json[] = []): Json => ({
    status,
    validationScope: 'document',
    phase: 'semantic',
    diagnostics,
    deferred: deferredList,
  })

  test('INVALID needs an ERROR diagnostic, and a warning alone is not one', () => {
    expect(schema.result(result('INVALID', [error]))).toBe(true)
    expect(schema.result(result('INVALID', [warning]))).toBe(false)
    expect(schema.result(result('INVALID', []))).toBe(false)
  })

  test('VALID and INCOMPLETE carry warnings but no ERROR', () => {
    expect(schema.result(result('VALID', [warning]))).toBe(true)
    expect(schema.result(result('VALID', [error]))).toBe(false)
    expect(schema.result(result('VALID', [], [deferred]))).toBe(false)
    expect(schema.result(result('INCOMPLETE', [warning], [deferred]))).toBe(true)
    expect(schema.result(result('INCOMPLETE', [], []))).toBe(false)
    expect(schema.result(result('INCOMPLETE', [error], [deferred]))).toBe(false)
  })

  test('a diagnostic carries a severity, and a stage exactly in the resolution phase', () => {
    const { severity: _severity, ...unrated } = error
    expect(schema.diagnostic(unrated)).toBe(false)
    expect(schema.diagnostic({ ...error, stage: null })).toBe(false)
    expect(schema.diagnostic({ ...error, stage: 'values' })).toBe(false)
    expect(schema.diagnostic({ ...error, phase: 'resolution' })).toBe(false)
    expect(schema.diagnostic({ ...error, phase: 'resolution', stage: 'values' })).toBe(true)
    expect(schema.diagnostic({ ...error, artifact: 'listing.yaml' })).toBe(true)
    expect(schema.diagnostic({ ...error, extra: true })).toBe(false)
  })

  test('an expected diagnostic defaults its severity, and needs only a code', () => {
    expect(schema.expectedDiagnostic({ code: 'ERR_UNKNOWN_FIELD' })).toBe(true)
    expect(schema.expectedDiagnostic({ code: 'ERR_X', phase: 'semantic', stage: 'values' })).toBe(
      false,
    )
    expect(schema.expectedDiagnostic({ code: 'ERR_X', severity: 'INFO' })).toBe(false)
    expect(schema.expectedDiagnostic({ code: 'ERR_X', message: 'text' })).toBe(false)
  })
})

describe('WARN_ENDPOINT_SERVER_NAME', () => {
  const component = (tls?: Json): Json => ({
    spec: {
      workload: {
        endpoints: { web: { targetPort: 8443, protocol: 'HTTPS', ...(tls ? { tls } : {}) } },
      },
    },
  })
  test('is reported for an HTTPS endpoint that verifies without a serverName', () => {
    expect(componentWarnings(component()).map((d) => d.code)).toEqual(['WARN_ENDPOINT_SERVER_NAME'])
    expect(componentWarnings(component({ verify: 'SYSTEM' }))).toHaveLength(1)
  })
  test('is not reported under NONE, with a serverName, or on another protocol', () => {
    expect(componentWarnings(component({ verify: 'NONE' }))).toEqual([])
    expect(componentWarnings(component({ serverName: 'web.example.internal' }))).toEqual([])
    expect(
      componentWarnings({
        spec: { workload: { endpoints: { web: { targetPort: 80, protocol: 'HTTP' } } } },
      }),
    ).toEqual([])
  })
  test('never changes the status of a result', () => {
    const family = kinds.find((f) => f.name === 'component')
    if (family === undefined) throw new Error('no component family')
    const result = validateDocument(
      family,
      [
        'specVersion: v2',
        'kind: COMPONENT',
        'metadata: { revision: 1 }',
        'spec:',
        '  type: SERVICE',
        '  workload:',
        '    source: { image: example/web:1 }',
        '    endpoints:',
        '      web: { targetPort: 8443, protocol: HTTPS }',
        '  contract: { inputs: {}, outputs: {} }',
        '',
      ].join('\n'),
    )
    expect(result.status).toBe('VALID')
    expect(result.phase).toBe('semantic')
    expect(result.diagnostics.map((d) => [d.code, d.severity])).toEqual([
      ['WARN_ENDPOINT_SERVER_NAME', 'WARNING'],
    ])
  })
})
