/**
 * The `worklist` behaviour suite (specifications/conformance.md, Worklist cases): a
 * reading of desk v2 §13 over one worklist in memory. It exists to hold the
 * cases to the prose, and is never production storage.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { readFileSync } from 'node:fs'
import type { ValidateFunction } from 'ajv'
import { canonicalJson, deskWorkSchemaPath, isObject, type Json } from '../lib/layout.ts'
import { strictAjv } from '../schema/lint.ts'

type Item = { [key: string]: Json }
type Worklist = { desk: string; items: Item[]; limit?: number }

/** A refused step. Only a refusal desk v2 §13.4 names carries a code. */
class Refusal extends Error {
  readonly code: string | undefined
  constructor(code?: string) {
    super(code ?? 'malformed')
    this.code = code
  }
}

const compiled = new Map<string, ValidateFunction>()

function worklistSchema(repoRoot: string, major: string): ValidateFunction {
  const path = deskWorkSchemaPath(repoRoot, major)
  let validate = compiled.get(path)
  if (validate === undefined) {
    validate = strictAjv().compile(JSON.parse(readFileSync(path, 'utf8')) as object)
    compiled.set(path, validate)
  }
  return validate
}

const text = (value: Json | undefined): string | undefined =>
  typeof value === 'string' ? value : undefined
const list = (value: Json | undefined): Item[] => (Array.isArray(value) ? (value as Item[]) : [])
const isOpen = (item: Item): boolean => item.phase !== 'CLOSED'
const isUnique = (values: readonly (string | undefined)[]): boolean => {
  const present = values.filter((value) => value !== undefined)
  return new Set(present).size === present.length
}
const sourceKey = (source: Json | undefined): string | undefined =>
  isObject(source) ? JSON.stringify([source.system, source.externalId]) : undefined

/** An RFC 3339 UTC instant as a string that sorts in time order, whatever its fraction. */
function instant(time: Json | undefined): string {
  const [seconds = '', fraction = ''] = String(time).slice(0, -1).split('.')
  return `${seconds}.${fraction.padEnd(9, '0')}`
}

/** Whether a worklist is well formed: its schema, then what no single item shows (§13.3). */
export function acceptsWorklist(repoRoot: string, major: string, value: Json): boolean {
  if (!worklistSchema(repoRoot, major)(value)) return false
  const items = (value as unknown as Worklist).items
  const firstClosed = items.findIndex((item) => !isOpen(item))
  const closed = firstClosed === -1 ? [] : items.slice(firstClosed)
  const refs = new Set(items.map((item) => item.ref))
  return (
    closed.every((item) => !isOpen(item)) &&
    closed.every((item, i) => {
      const newer = closed[i - 1]
      return newer === undefined || instant(newer.closedAt) >= instant(item.closedAt)
    }) &&
    isUnique(items.map((item) => text(item.id))) &&
    isUnique(items.map((item) => text(item.ref))) &&
    isUnique(items.map((item) => sourceKey(item.source))) &&
    items.every(
      (item) =>
        isUnique(list(item.checks).map((check) => text(check.id))) &&
        isUnique(list(item.blocks).map((block) => text(block.id))) &&
        list(item.blocks).every(
          (block) => block.item === undefined || (block.item !== item.ref && refs.has(block.item)),
        ),
    )
  )
}

/** The members of `from` that `names` lists and the step gives. */
function pick(from: Item, names: readonly string[]): Item {
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = from[name]
      return value === undefined ? [] : [[name, value]]
    }),
  )
}

function without(item: Item, ...names: readonly string[]): Item {
  return Object.fromEntries(Object.entries(item).filter(([name]) => !names.includes(name)))
}

/** An item with no empty list, as an observation writes it: a list left out is an empty one. */
function tidy(item: Item): Item {
  const empty = ['links', 'checks', 'blocks'].filter(
    (name) => item[name] !== undefined && list(item[name]).length === 0,
  )
  return without(item, ...empty)
}

interface Step extends Item {
  readonly action: string
}

/** The worklist after one step, and the item it acted on. Throws a `Refusal`. */
function applyStep(
  before: Worklist,
  step: Step,
): { items: Item[]; ref: string; unrecorded?: true } {
  const items = before.items
  const open = items.filter(isOpen)
  const closed = items.filter((item) => !isOpen(item))
  const actor = step.actor as Item
  const find = (ref: Json | undefined): Item => {
    const found = items.find((item) => item.ref === ref)
    if (found === undefined) throw new Refusal('NOT_FOUND')
    return found
  }
  /** Put a changed item back where it was, counting the change once (DESK-ITEM-003). */
  const written = (item: Item, next: Item): Item =>
    canonicalJson(tidy(item)) === canonicalJson(tidy(next))
      ? item
      : { ...tidy(next), updatedAt: step.at as Json, generation: Number(item.generation) + 1 }
  const replace = (item: Item, next: Item) => {
    const result = written(item, next)
    return { items: items.map((i) => (i === item ? result : i)), ref: String(item.ref) }
  }
  const reopened = (item: Item): Item => ({
    ...without(item, 'outcome', 'result', 'closedAt', 'holder', 'delegate', 'shapedAt'),
    phase: 'BACKLOG',
  })
  /** Place an item added or reopened: the bottom of the open items, or the top (DESK-LIST-003). */
  const placed = (item: Item, rest: Item[]) => ({
    items:
      isObject(item.source) && item.source.priority === 'URGENT'
        ? [item, ...open, ...rest]
        : [...open, item, ...rest],
    ref: String(item.ref),
  })
  const reopen = (item: Item, next: Item) =>
    placed(
      written(item, reopened(next)),
      closed.filter((i) => i !== item),
    )

  if (step.action === 'add') {
    const key = sourceKey(step.source)
    const existing = items.find((item) => key !== undefined && sourceKey(item.source) === key)
    if (existing !== undefined) {
      // A reading older than the one kept changes nothing (DESK-LIST-002).
      if (instant((step.source as Item).readAt) < instant((existing.source as Item).readAt))
        return { items, ref: String(existing.ref) }
      // A new `readAt` alone is stored from a feeder, and is neither a change of the item nor
      // recorded (DESK-ITEM-003, DESK-LIST-008). Another role's is not even stored.
      const kept = existing.source as Item
      const given = step.source as Item
      const isFeeder = actor.role === 'FEEDER'
      const read: Item = isFeeder ? given : { ...kept, ...given }
      const isSame =
        canonicalJson(without(kept, 'readAt')) === canonicalJson(without(read, 'readAt'))
      const refreshed = { ...existing, source: isSame && !isFeeder ? kept : read }
      if (step.reopen === true && !isOpen(existing)) return reopen(existing, refreshed)
      return isSame
        ? {
            items: items.map((item) => (item === existing ? refreshed : item)),
            ref: String(existing.ref),
            unrecorded: true,
          }
        : replace(existing, refreshed)
    }
    const added: Item = tidy({
      ...pick(step, ['id', 'ref', 'title', 'summary', 'source', 'links', 'notes']),
      ...(step.checks === undefined
        ? {}
        : { checks: list(step.checks).map((check) => ({ ...check, state: 'OPEN' })) }),
      phase: 'BACKLOG',
      addedBy: actor,
      addedAt: step.at as Json,
      updatedAt: step.at as Json,
      generation: 1,
    })
    return placed(added, closed)
  }

  if (step.action === 'take' && step.next === true) {
    const next = items.find((item) => item.phase === 'READY' && list(item.blocks).length === 0)
    if (next === undefined) throw new Refusal('NOTHING_READY')
    return applyStep(before, { ...without(step, 'next'), action: 'take', ref: next.ref as Json })
  }

  const item = find(step.ref)
  const only = (...phases: readonly string[]): void => {
    if (!phases.includes(String(item.phase))) throw new Refusal('WRONG_PHASE')
  }
  const checks = list(item.checks)
  const blocks = list(item.blocks)
  const oneOf = (parts: Item[], id: Json | undefined): Item => {
    const found = parts.find((part) => part.id === id)
    if (found === undefined) throw new Refusal('NOT_FOUND')
    return found
  }
  const setCheck = (change: (check: Item) => Item) => {
    const check = oneOf(checks, step.checkId)
    if (check.state !== 'OPEN') throw new Refusal('CHECK_SETTLED')
    return replace(item, { ...item, checks: checks.map((c) => (c === check ? change(c) : c)) })
  }

  // Only those who have an item in progress end it (DESK-ITEM-013).
  const heldBy = (...parties: (Json | undefined)[]) => {
    if (!parties.some((party) => isObject(party) && party.name === actor.name))
      throw new Refusal('NOT_HOLDER')
  }

  switch (step.action) {
    case 'reopen':
      only('CLOSED')
      return reopen(item, item)
    case 'shape':
      only('BACKLOG')
      if (item.summary === undefined || checks.length === 0) throw new Refusal('NOT_SHAPED')
      return replace(item, { ...item, phase: 'READY', shapedAt: step.at as Json })
    case 'take': {
      only('BACKLOG', 'READY', 'IN_PROGRESS')
      const holder = isObject(item.holder) ? item.holder.name : undefined
      if (item.phase === 'IN_PROGRESS' && holder !== actor.name) throw new Refusal('ALREADY_TAKEN')
      return replace(item, {
        ...item,
        phase: 'IN_PROGRESS',
        holder: { name: actor.name as Json },
        startedAt: item.startedAt ?? (step.at as Json),
        ...pick(step, ['delegate']),
      })
    }
    case 'return':
      only('IN_PROGRESS')
      heldBy(item.holder)
      return replace(item, {
        ...without(item, 'holder', 'delegate'),
        phase: item.shapedAt === undefined ? 'BACKLOG' : 'READY',
      })
  }

  // Everything else changes an open item only (DESK-ITEM-011).
  only('BACKLOG', 'READY', 'IN_PROGRESS')
  switch (step.action) {
    case 'describe': {
      const guarded = Object.keys(pick(step, ['title', 'summary', 'notes'])).length > 0
      if (guarded && step.generation === undefined) throw new Refusal()
      if (guarded && step.generation !== item.generation) throw new Refusal('CONFLICT')
      return replace(item, {
        ...item,
        ...pick(step, ['title', 'summary', 'standing', 'notes', 'links']),
      })
    }
    case 'add-check':
      return replace(item, {
        ...item,
        checks: [...checks, { id: step.checkId, sentence: step.sentence, state: 'OPEN' } as Item],
      })
    case 'meet-check':
      return setCheck((check) => ({
        ...pick(check, ['id', 'sentence']),
        state: 'MET',
        ...pick(step, ['evidence', 'evidenceLink']),
      }))
    case 'drop-check':
      return setCheck((check) => ({
        ...pick(check, ['id', 'sentence']),
        state: 'DROPPED',
        ...pick(step, ['reason']),
      }))
    case 'reword-check':
      return setCheck((check) => {
        return { ...check, ...pick(step, ['sentence']) }
      })
    case 'block': {
      if (step.item !== undefined) find(step.item)
      const block = {
        id: step.blockId as Json,
        ...pick(step, ['reason', 'note', 'link', 'item']),
        since: step.at as Json,
      }
      return replace(item, { ...item, blocks: [...blocks, block] })
    }
    case 'unblock': {
      const block = oneOf(blocks, step.blockId)
      return replace(item, { ...item, blocks: blocks.filter((b) => b !== block) })
    }
    case 'close': {
      if (item.phase === 'IN_PROGRESS') heldBy(item.holder, item.delegate)
      if (step.outcome === 'COMPLETED') {
        if (checks.some((check) => check.state === 'OPEN')) throw new Refusal('CHECKS_OPEN')
        if (!checks.some((check) => check.state === 'MET') && step.result === undefined)
          throw new Refusal('RESULT_NEEDED')
      }
      const next = written(item, {
        ...without(item, 'blocks'),
        phase: 'CLOSED',
        ...pick(step, ['outcome', 'result']),
        closedAt: step.at as Json,
      })
      return { items: [...open.filter((i) => i !== item), next, ...closed], ref: String(item.ref) }
    }
    case 'move': {
      const beside = step.before ?? step.after
      const anchor = beside === undefined ? undefined : find(beside)
      if (anchor !== undefined && !isOpen(anchor)) throw new Refusal('WRONG_PHASE')
      const rest = open.filter((i) => i !== item)
      let at = step.to === 'top' ? 0 : rest.length
      if (anchor === item) at = open.indexOf(item)
      else if (anchor !== undefined) at = rest.indexOf(anchor) + (step.before === undefined ? 1 : 0)
      return {
        items: [...rest.slice(0, at), item, ...rest.slice(at), ...closed],
        ref: String(item.ref),
      }
    }
    default:
      throw new Error(`unknown worklist action ${step.action}`)
  }
}

/** Run a worklist case's steps in order: `apply`'s observation. */
export function applyWorklist(repoRoot: string, major: string, input: Json): Json {
  if (!isObject(input) || !Array.isArray(input.steps)) throw new Error('apply requires steps')
  const start = input.worklist as Json
  if (!acceptsWorklist(repoRoot, major, start))
    throw new Error('the starting worklist is not well formed')
  let worklist = start as unknown as Worklist
  const forbidden = list(input.notAllowed)
  const results: Json[] = []
  const changes: Json[] = []
  for (const step of input.steps as unknown as Step[]) {
    const actor = step.actor as Item
    try {
      if (forbidden.some((f) => f.role === actor.role && f.action === step.action))
        throw new Refusal('NOT_ALLOWED')
      const { items, ref, unrecorded } = applyStep(worklist, step)
      const next = { ...worklist, items }
      // A change that would leave the list malformed is refused (DESK-LIST-007).
      if (!acceptsWorklist(repoRoot, major, next as unknown as Json)) throw new Refusal()
      if (
        unrecorded !== true &&
        canonicalJson(next as unknown as Json) !== canonicalJson(worklist as unknown as Json)
      )
        changes.push({ ref, actor, at: step.at as Json })
      const inProgress = items.filter((item) => item.phase === 'IN_PROGRESS').length
      const over =
        step.action === 'take' && worklist.limit !== undefined && inProgress > worklist.limit
      results.push({ status: 'DONE', ref, ...(over ? { overLimit: true } : {}) })
      worklist = next
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      results.push({ status: 'REFUSED', ...(error.code === undefined ? {} : { code: error.code }) })
    }
  }
  return { results, worklist: worklist as unknown as Json, changes }
}
