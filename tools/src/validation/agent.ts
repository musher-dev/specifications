/**
 * Agent v2 rules that compare two parts of one document: the names a channel,
 * a credential slot, a grant and the placement give to the accounts, slots and
 * channels the document declares (agent §4.2, §5 and §6). NON-NORMATIVE.
 *
 * The listing rules the family applies, the charter's Markdown and the media
 * on disk, run through the listing helpers in semantic.ts.
 */
import { isObject, type Json } from '../lib/layout.ts'
import type { Diagnostic } from './document.ts'

const members = (value: Json | undefined): Record<string, Json> => (isObject(value) ? value : {})
const token = (value: string) => value.replaceAll('~', '~0').replaceAll('/', '~1')

/** Every semantic diagnostic of an agent document's own references. */
export function agentDiagnostics(document: Json): Diagnostic[] {
  const out: Diagnostic[] = []
  const reject = (code: string, path: string, message: string) =>
    out.push({ code, path, message, phase: 'semantic' })
  const spec = members(isObject(document) ? document.spec : undefined)
  const accounts = members(spec.accounts)
  const credentials = members(spec.credentials)
  const channels = members(spec.channels)

  // AGENT-ACCOUNT-001: a channel's or a slot's account is a declared account.
  const account = (owner: Json, base: string): void => {
    const name = members(owner).account
    if (typeof name === 'string' && !Object.hasOwn(accounts, name))
      reject('ERR_UNKNOWN_ACCOUNT', `${base}/account`, `account "${name}" is not declared`)
  }
  for (const [name, slot] of Object.entries(credentials))
    account(slot, `/spec/credentials/${token(name)}`)
  for (const [name, channel] of Object.entries(channels))
    account(channel, `/spec/channels/${token(name)}`)

  // AGENT-ACCESS-001: a grant's via is a declared credential slot.
  if (Array.isArray(spec.access))
    for (const [index, grant] of spec.access.entries()) {
      const via = members(grant).via
      if (typeof via === 'string' && !Object.hasOwn(credentials, via))
        reject(
          'ERR_UNKNOWN_CREDENTIAL',
          `/spec/access/${index}/via`,
          `credential slot "${via}" is not declared`,
        )
    }

  // AGENT-PLACE-001 and AGENT-PLACE-002: home and frontDoor name declared
  // channels, and the front door is one the agent reads.
  const placement = members(spec.placement)
  for (const field of ['home', 'frontDoor'] as const) {
    const name = placement[field]
    if (typeof name !== 'string') continue
    const path = `/spec/placement/${field}`
    if (!Object.hasOwn(channels, name)) {
      reject('ERR_UNKNOWN_CHANNEL', path, `channel "${name}" is not declared`)
      continue
    }
    if (field === 'frontDoor' && members(channels[name]).direction === 'OUTBOUND')
      reject('ERR_CHANNEL_NOT_INBOUND', path, `channel "${name}" is OUTBOUND`)
  }
  return out
}
