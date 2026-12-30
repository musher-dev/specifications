/**
 * Model v2 rules that need more than the schema: figures against the model's
 * own limits, and an engine's parsers against the model's capabilities
 * (model §7 and §11). NON-NORMATIVE.
 */
import { isObject, type Json } from '../lib/layout.ts'
import type { Diagnostic } from './document.ts'

const field = (value: Json | undefined, key: string): Json | undefined =>
  isObject(value) ? value[key] : undefined

/** Each parser an engine can name, and the capability it is there for. */
const PARSERS = { toolCallParser: 'TOOL_CALLS', reasoningParser: 'REASONING' } as const

/** Every engine entry of the document, with where it is. */
function engineEntries(spec: Json | undefined): { at: string; engine: Json }[] {
  const weights = field(spec, 'weights')
  if (!Array.isArray(weights)) return []
  return weights.flatMap((entry, position) => {
    const engines = field(entry, 'engines')
    return isObject(engines)
      ? Object.entries(engines).map(([name, engine]) => ({
          at: `/spec/weights/${position}/engines/${name}`,
          engine,
        }))
      : []
  })
}

/** `MODEL-LIMIT-002`, `MODEL-ENGINE-003` and `MODEL-ENGINE-004`. */
export function modelDiagnostics(document: Json): Diagnostic[] {
  const spec = field(document, 'spec')
  const limits = field(spec, 'limits')
  const out: Diagnostic[] = []

  const within = (figure: Json | undefined, limit: Json | undefined, path: string, of: string) => {
    if (typeof figure !== 'number' || typeof limit !== 'number' || figure <= limit) return
    out.push({
      code: 'ERR_MODEL_LIMIT_EXCEEDED',
      path,
      message: `${figure} tokens is above the model's ${of}, ${limit}`,
      phase: 'semantic',
    })
  }

  const context = field(limits, 'contextTokens')
  for (const half of ['inputTokens', 'outputTokens'])
    within(field(limits, half), context, `/spec/limits/${half}`, 'contextTokens')

  const listed = field(spec, 'capabilities')
  const capabilities = Array.isArray(listed) ? listed : []
  for (const { at, engine } of engineEntries(spec)) {
    const served = field(engine, 'contextTokens')
    if (context !== undefined) within(served, context, `${at}/contextTokens`, 'contextTokens')
    else within(served, field(limits, 'inputTokens'), `${at}/contextTokens`, 'inputTokens')
    for (const [parser, capability] of Object.entries(PARSERS)) {
      if (field(engine, parser) === undefined || capabilities.includes(capability)) continue
      out.push({
        code: 'ERR_MODEL_CAPABILITY_MISSING',
        path: `${at}/${parser}`,
        message: `the model does not list ${capability}`,
        phase: 'semantic',
      })
    }
  }
  return out
}
