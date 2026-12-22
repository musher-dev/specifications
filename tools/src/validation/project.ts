/**
 * Project v2 rules that read the item around the config: the name of its item
 * root, and the component documents its image keys name (project §3 and §4).
 * NON-NORMATIVE.
 */
import { basename } from 'node:path'
import { isObject, type Json } from '../lib/layout.ts'
import type { Diagnostic } from './document.ts'

/** Project §3 and core §4.1: the name of a project's item root. */
export const PROJECT_ITEM_ROOT = '.musher'

/** Project §4: a component document's file name without its `.yaml` or `.yml` ending. */
const stem = (path: string): string => basename(path).replace(/\.ya?ml$/, '')

/**
 * Every semantic diagnostic of a project config inside an item root.
 * `components` is the item's component documents, as core §4.1 defines them.
 */
export function projectDiagnostics(
  document: Json,
  itemRoot: string,
  components: readonly string[],
): Diagnostic[] {
  const out: Diagnostic[] = []
  const reject = (code: string, path: string, message: string) =>
    out.push({ code, path, message, phase: 'semantic' })

  // PROJ-LOC-001: a config marks a project only from inside `.musher/`.
  const directory = basename(itemRoot)
  if (directory !== PROJECT_ITEM_ROOT)
    reject(
      'ERR_PROJECT_LOCATION',
      '',
      `the config sits in "${directory}", not in "${PROJECT_ITEM_ROOT}"`,
    )

  // PROJ-IMG-002: each key names exactly one component document by its stem.
  // The keys are DNS labels (PROJ-IMG-001), so none needs escaping in a pointer.
  const spec = isObject(document) ? document.spec : undefined
  const images = isObject(spec) ? spec.images : undefined
  for (const key of isObject(images) ? Object.keys(images) : []) {
    const named = components.filter((path) => stem(path) === key).length
    if (named !== 1)
      reject(
        'ERR_INVALID_IMAGE_COMPONENT',
        `/spec/images/${key}`,
        named === 0
          ? `no component document of the item is named "${key}"`
          : `${named} component documents of the item are named "${key}"`,
      )
  }
  return out
}
