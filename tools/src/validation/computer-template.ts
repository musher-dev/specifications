/**
 * Computer template v2 rules that need more than the schema: where the
 * devcontainer.json is, and a recommended size against its minimum
 * (computer-template §5.2 and §7). NON-NORMATIVE.
 */
import { lstatSync, readlinkSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { isObject, type Json } from '../lib/layout.ts'
import type { Diagnostic } from './document.ts'

/** More links than this in one chain is a loop, which resolves nowhere. */
const LINK_LIMIT = 40

const field = (value: Json | undefined, key: string): Json | undefined =>
  isObject(value) ? value[key] : undefined

/**
 * Where `path` leads once every link on the way is followed, the ones whose
 * target is missing included: core §11 decides containment on the resolved
 * location, whether or not anything is there.
 */
function resolvedLocation(path: string, links = 0): string {
  try {
    return realpathSync(path)
  } catch {
    const parent = dirname(path)
    if (parent === path || links > LINK_LIMIT) return path
    const here = join(resolvedLocation(parent, links), basename(path))
    try {
      if (lstatSync(here).isSymbolicLink())
        return resolvedLocation(resolve(dirname(here), readlinkSync(here)), links + 1)
    } catch {
      // Nothing is there, so there is no link to follow.
    }
    return here
  }
}

/** `path` names a regular file. It is looked at, never read (COMPUTER-DEV-004). */
function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** The path a template gives its devcontainer.json, when it is built from one. */
export function devContainerPath(document: Json): string | undefined {
  const path = field(field(field(field(document, 'spec'), 'source'), 'devContainer'), 'path')
  return typeof path === 'string' ? path : undefined
}

/** `COMPUTER-DEV-002` and `COMPUTER-DEV-003`, which read the item. */
export function devContainerDiagnostics(document: Json, itemRoot: string): Diagnostic[] {
  const path = devContainerPath(document)
  if (path === undefined) return []
  const target = resolvedLocation(join(itemRoot, path))
  const inside = relative(resolvedLocation(itemRoot), target)
  const reject = (code: string, message: string): Diagnostic[] => [
    { code, path: '/spec/source/devContainer/path', message, phase: 'semantic' },
  ]
  if (inside === '..' || inside.startsWith('../') || isAbsolute(inside))
    return reject('ERR_DEV_CONTAINER_ESCAPE', `${path} resolves outside the item root`)
  return isFile(target)
    ? []
    : reject('ERR_DEV_CONTAINER_NOT_FOUND', `${path} is not a file of the item`)
}

/** `COMPUTER-COMPUTE-002`: a recommendation is at or above the minimum beside it. */
export function computeDiagnostics(document: Json): Diagnostic[] {
  const compute = field(field(document, 'spec'), 'compute')
  const minimum = field(compute, 'minimum')
  const recommended = field(compute, 'recommended')
  if (!isObject(minimum) || !isObject(recommended)) return []
  return ['vcpus', 'memoryMiB']
    .filter((figure) => Number(recommended[figure]) < Number(minimum[figure]))
    .map((figure) => ({
      code: 'ERR_INVALID_COMPUTE',
      path: `/spec/compute/recommended/${figure}`,
      message: `the recommended ${figure} is below the minimum`,
      phase: 'semantic',
    }))
}
