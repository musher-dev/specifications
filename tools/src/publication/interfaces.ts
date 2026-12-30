/**
 * The interface schemas a release published: the JSON Schemas under its
 * family's `interfaces/`, of what is not an authored document (docs/adr/0043).
 *
 * Each is served at its `$id` and at the exact version, from the archive of the
 * family's own release. A kind family's archive also carries the interfaces of
 * each family it depends on, which are that family's to serve, so only the ones
 * at the archive's own root are read here. A pack's archive holds each
 * specification's once, in that specification's directory.
 *
 * What a release published is read from the tree the ledger records for it. The
 * ledger holds no hash of an archive, so that tree is what an archive's members
 * are held to, as `bundleSha256` is what a bundle is held to. `fetch.ts` does it
 * for the archive it downloads, `site.ts` for the cache it serves from and
 * `verify-live.ts` for what the origin answers.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { readTreeAtRef, treeId } from '../lib/git.ts'
import {
  filesUnder,
  hasPart,
  interfaceUrl,
  isObject,
  type Json,
  LEDGER_FILE,
  packArchiveDir,
  releaseDirPaths,
  requireTreeAtRef,
} from '../lib/layout.ts'
import type { RecordedRelease } from './ledger.ts'
import { isPacked, pinnedInterfaceUrl, type Release, sha256 } from './releases.ts'

/** One interface schema, as one release published it. */
export interface InterfaceSchema {
  /** Its path below `interfaces/`, such as `registry/terms.schema.json`. */
  readonly file: string
  /** Its `$id`, which is the address its newest release is served at. */
  readonly id: string
  /** The address this release's bytes are served at for good. */
  readonly url: string
  readonly title: string
  readonly description: string
  readonly sha256: string
  readonly bytes: Buffer
}

const isSchema = (file: string): boolean => file.endsWith('.schema.json')

/**
 * The interface schemas a tagged release published, in name order: none for a
 * family that has none, and for a release older than its family's first.
 *
 * Throws when a release that must carry some carries none, when the tag no
 * longer holds the tree the ledger records, and when a schema's `$id` is not the
 * address its path gives it, since nothing could then be served there.
 */
export function releasedInterfaces(
  repoRoot: string,
  { release, entry }: RecordedRelease,
): InterfaceSchema[] {
  const { tag, family, major, version } = release
  const dir = releaseDirPaths(entry.path).interfaces
  const files = [...readTreeAtRef(repoRoot, tag, dir)].filter(([path]) => isSchema(path))
  if (files.length === 0) {
    if (hasPart(family, major, 'interfaces', version))
      requireTreeAtRef(repoRoot, tag, dir, `${family}/${major} interfaces`)
    return []
  }
  const tree = treeId(repoRoot, tag, entry.path)
  if (tree !== entry.tree) {
    throw new Error(
      `${tag}: ${entry.path} has tree ${tree ?? '<absent>'} at the tag, but ${LEDGER_FILE} ` +
        `records ${entry.tree}`,
    )
  }
  return files.map(([path, bytes]) => {
    const file = path.slice(dir.length + 1)
    const doc = JSON.parse(bytes.toString('utf8')) as Json
    const id = interfaceUrl(family, major, file)
    if (!isObject(doc) || doc.$id !== id) {
      throw new Error(
        `${tag}: ${path} has $id ${JSON.stringify(isObject(doc) ? doc.$id : undefined)}, but it ` +
          `is served at ${id}`,
      )
    }
    return {
      file,
      id,
      url: pinnedInterfaceUrl(release, file),
      title: typeof doc.title === 'string' ? doc.title : file,
      description: typeof doc.description === 'string' ? doc.description : '',
      sha256: sha256(bytes),
      bytes,
    }
  })
}

/**
 * A specification's interface schemas in its release's archive, keyed by `file`. Throws unless
 * they are the `published` ones and no others, byte for byte.
 */
export function archivedInterfaces(
  archive: Buffer,
  release: Pick<Release, 'tag' | 'family' | 'major'>,
  published: readonly InterfaceSchema[],
): Map<string, Buffer> {
  const root = isPacked(release)
    ? packArchiveDir(release.family)
    : `${release.family}-${release.major}`
  const members = releaseDirPaths(root).interfaces
  const scratch = mkdtempSync(join(tmpdir(), 'musher-archive-'))
  try {
    const tar = spawnSync('tar', ['-xzf', '-', '-C', scratch, members], { input: archive })
    if (tar.error !== undefined) throw new Error(`tar could not be run: ${tar.error.message}`)
    if (tar.status !== 0) {
      throw new Error(`cannot read ${members}/ in its archive: ${tar.stderr.toString().trim()}`)
    }
    const dir = join(scratch, members)
    const found = new Map(
      filesUnder(dir)
        .filter(isSchema)
        .map((path) => [relative(dir, path), readFileSync(path)] as const),
    )
    for (const file of new Set([...published.map((schema) => schema.file), ...found.keys()])) {
      const inTree = published.find((schema) => schema.file === file)?.sha256 ?? '<absent>'
      const bytes = found.get(file)
      const inArchive = bytes === undefined ? '<absent>' : sha256(bytes)
      if (inArchive === inTree) continue
      throw new Error(
        `its archive's ${members}/${file} has sha256 ${inArchive}, but the tree ${LEDGER_FILE} ` +
          `records holds ${inTree}`,
      )
    }
    return found
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}
