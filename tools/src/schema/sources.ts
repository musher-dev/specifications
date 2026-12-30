/**
 * Where a bundle's source modules are read from.
 *
 * The bundler never touches the filesystem or git itself. It asks a reader, so
 * the same compile runs over the working tree, over a base branch for a review
 * report, and over a release tag, without a temporary checkout, and without a
 * second copy of the build that could disagree with the first.
 *
 * Paths are repo-relative and POSIX, the way `lib/layout.ts` names them.
 *
 * `node:` imports only, like `bundle.ts`: this is part of the command
 * `task changes` runs at a base commit without `bun install`.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { readBlobAtRef, readTreeAtRef } from '../lib/git.ts'
import { familyAtRef, familyPaths, inRepo } from '../lib/layout.ts'

export interface ModuleReader {
  /**
   * The names of the files directly inside a repo-relative directory, in no
   * promised order. Empty when the directory does not exist.
   */
  list(dir: string): string[]
  /** A repo-relative file's bytes, or null when it does not exist. */
  read(path: string): Buffer | null
  /** The directory this tree keeps a family version in, whether or not it exists. */
  familyDir(name: string, major: string): string
}

/** Read the working tree of the repository at `repoRoot`. */
export function fsReader(repoRoot: string): ModuleReader {
  return {
    list(dir) {
      const absolute = inRepo(repoRoot, dir)
      let entries: string[]
      try {
        entries = readdirSync(absolute)
      } catch {
        return []
      }
      return entries.filter((entry) => statSync(inRepo(absolute, entry)).isFile())
    },
    read(path) {
      try {
        return readFileSync(inRepo(repoRoot, path))
      } catch {
        return null
      }
    },
    familyDir: (name, major) => familyPaths(name, major, repoRoot).dir,
  }
}

/**
 * Read the tree a git ref names, through `git ls-tree` and `git cat-file`.
 *
 * The bundler lists a directory and then reads every module in it, so listing
 * a directory reads all of its files in one batch (`readTreeAtRef`), and a
 * read of one of them is answered from that batch. The batch belongs to this
 * reader and to the one commit the ref named when the directory was listed; a
 * path no listing covered is read from git directly.
 *
 * A ref keeps its families where the layout of its day put them, which may not
 * be where the working tree does (`familyAtRef`).
 */
export function gitReader(repoRoot: string, ref: string): ModuleReader {
  const listed = new Map<string, Buffer>()
  const dirs = new Map<string, string>()
  return {
    familyDir(name, major) {
      const key = `${name}/${major}`
      const dir =
        dirs.get(key) ??
        familyAtRef(repoRoot, ref, name, major)?.dir ??
        familyPaths(name, major, repoRoot).dir
      dirs.set(key, dir)
      return dir
    },
    list(dir) {
      const names: string[] = []
      for (const [path, bytes] of readTreeAtRef(repoRoot, ref, dir)) {
        if (!path.startsWith(`${dir}/`)) continue
        const name = path.slice(dir.length + 1)
        if (name.includes('/')) continue
        listed.set(path, bytes)
        names.push(name)
      }
      return names
    },
    read: (path) => listed.get(path) ?? readBlobAtRef(repoRoot, ref, path),
  }
}
