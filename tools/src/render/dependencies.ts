/**
 * Generate each kind family version's `dependencies.json`: `task docs`.
 *
 * For each specification its §2 depends on, the file holds a SHA-256 of that
 * family version's directory. A change to core therefore changes a file in
 * every family that depends on it, in the same commit, so release-please
 * releases them together and nobody has to invent a change in each
 * (docs/adr/0082 §2). `task check:docs` fails when one is stale.
 *
 * A dependency's `CHANGELOG.md` is left out: release-please writes it in the
 * release pull request, after the commits it describes. A dependency's own
 * `dependencies.json` is counted, so a change reaches a family through the ones
 * between.
 *
 * It is tooling for this repository. No release archive carries it.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { readBindings } from '../lib/bindings.ts'
import { listWorkingFiles } from '../lib/git.ts'
import {
  canonicalJson,
  discoverFamilies,
  type Family,
  familyPaths,
  inRepo,
  REPO_ROOT,
} from '../lib/layout.ts'

/**
 * The SHA-256 of what a family version releases: the path, length and bytes of
 * every file in its directory but the changelog and the README, which change
 * nothing a dependent reads (docs/adr/0082, docs/adr/0089 §2).
 */
function directoryHash(repoRoot: string, name: string, major: string): string {
  const { dir, changelog, readme } = familyPaths(name, major, repoRoot)
  const files = listWorkingFiles(repoRoot, dir).filter(
    (file) => file !== changelog && file !== readme,
  )
  if (files.length === 0)
    throw new Error(`${dir} holds no files, but a specification depends on it`)
  const hash = createHash('sha256')
  for (const file of files) {
    const bytes = readFileSync(inRepo(repoRoot, file))
    hash.update(`${file.slice(dir.length + 1)}\0${bytes.length}\0`).update(bytes)
  }
  return hash.digest('hex')
}

/**
 * Every `dependencies.json`, repo-relative, with a builder for the bytes it
 * should hold. A dependency comes before the families that depend on it, whose
 * hashes read its file, so writing them in order leaves every one current.
 */
export function dependencyOutputs(repoRoot: string = REPO_ROOT): [string, () => string][] {
  const outputs = new Map<string, () => string>()
  const families = discoverFamilies(repoRoot)
  const visit = (family: Family, path: readonly Family[]): void => {
    const file = familyPaths(family.name, family.major, repoRoot).dependencies
    const cycle = path.indexOf(family)
    if (cycle !== -1) {
      const names = [...path.slice(cycle), family].map((f) => f.name)
      throw new Error(`specifications depend on each other: ${names.join(' → ')}`)
    }
    if (family.role === 'core' || outputs.has(file)) return
    const declared = readBindings(family)
    if (declared === null) return
    const { dependencies } = declared
    for (const { family: name, line } of dependencies) {
      const dependency = families.find((f) => f.name === name && f.major === line)
      if (dependency !== undefined) visit(dependency, [...path, family])
    }
    outputs.set(file, () =>
      canonicalJson(
        Object.fromEntries(
          dependencies.map(({ family: name, line }) => [
            `${name}/${line}`,
            directoryHash(repoRoot, name, line),
          ]),
        ),
      ),
    )
  }
  for (const family of families) visit(family, [])
  return [...outputs]
}

function main(): void {
  for (const [path, build] of dependencyOutputs()) {
    writeFileSync(inRepo(REPO_ROOT, path), build())
    console.log(`Wrote ${path}`)
  }
}

if (import.meta.main) main()
