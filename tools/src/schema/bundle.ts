/**
 * Compile each family's authored module into one self-contained schema
 * document.
 *
 * The bundle is the artifact consumers actually fetch. Every reference resolves
 * inside `$defs`, so validation never touches the network.
 *
 * It is build output, not a tracked file (docs/adr/0023). In-process consumers
 * call `familyBundle`; only a tool that hands a path to another program calls
 * `ensureBundleFile`, which writes it under `dist/`.
 *
 * The command line, for this repository's own use:
 *
 *   bun tools/src/schema/bundle.ts                               dist/ + catalog
 *   bun tools/src/schema/bundle.ts --stdout component/v2         alias bundle
 *   bun tools/src/schema/bundle.ts --stdout component/v2 --version X.Y.Z
 *
 * `task changes` runs a base commit's copy without `bun install`, so this module,
 * `sources.ts`, and everything they import use `node:` builtins and nothing
 * else. `bundle.test.ts` scans the import graph to hold that.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseBindings } from '../lib/bindings.ts'
import {
  bundleUrl,
  CATALOG_FILE,
  CORE_FAMILY,
  canonicalJson,
  declaredMajor,
  discoverKinds,
  familyPaths,
  inRepo,
  isObject,
  type Json,
  METASCHEMA,
  REPO_ROOT,
  releaseDirPaths,
  walkObjects,
} from '../lib/layout.ts'
import { buildCatalog } from '../publication/catalog.ts'
import {
  isVersion,
  packManifestVersion,
  packTag,
  pinnedUrl,
  readManifest,
} from '../publication/releases.ts'
import { fsReader, type ModuleReader } from './sources.ts'

/** A family version by name. A discovered `Family` is one, and so is a release. */
export interface FamilyRef {
  readonly name: string
  readonly major: string
  /** Where the working tree lives; `REPO_ROOT` when absent. */
  readonly repoRoot?: string
}

export interface BuildOptions {
  /** Where the modules are read. Defaults to the family's working tree. */
  readonly reader?: ModuleReader
  /** The bundle's `$id`. Defaults to the major-version alias URL. */
  readonly id?: string
}

const MODULE_SUFFIX = '.schema.json'

function label(family: FamilyRef): string {
  return `${family.name}/${family.major}`
}

function parseModule(reader: ModuleReader, path: string): { [k: string]: Json } {
  const bytes = reader.read(path)
  if (bytes === null) throw new Error(`${path}: listed but could not be read`)
  const doc = JSON.parse(bytes.toString('utf8')) as Json
  if (!isObject(doc)) throw new Error(`${path}: root must be an object`)
  return doc
}

/**
 * Build a family's bundle, as canonical JSON text. Null when no module is
 * authored.
 *
 * A family has exactly one module, its entry point. `check:schema` refuses a
 * second, and so does this, rather than drop it: lint.ts says why embedding one
 * is not supported. The output is canonicalized, so the same sources give the
 * same bytes from the working tree and from any ref.
 */
export function buildBundle(family: FamilyRef, options: BuildOptions = {}): string | null {
  const reader = options.reader ?? fsReader(family.repoRoot ?? REPO_ROOT)
  const { src } = releaseDirPaths(reader.familyDir(family.name, family.major))
  const names = reader
    .list(src)
    .filter((name) => name.endsWith(MODULE_SUFFIX))
    .sort()
  if (names.length === 0) return null

  const rootName = `${family.name}${MODULE_SUFFIX}`
  if (!names.includes(rootName)) {
    throw new Error(`${label(family)}: missing ${src}/${rootName}`)
  }
  const others = names.filter((name) => name !== rootName)
  if (others.length > 0) {
    throw new Error(
      `${label(family)}: ${src} holds ${others.join(', ')} beside ${rootName}, but a family ` +
        'has one module (check:schema)',
    )
  }

  const root = parseModule(reader, `${src}/${rootName}`)
  const defs: { [k: string]: Json } = isObject(root.$defs) ? { ...root.$defs } : {}

  const bundle: { [k: string]: Json } = {}
  for (const [field, value] of Object.entries(root)) {
    if (field === '$defs') continue
    bundle[field] = value
  }

  // The bundle's $id is its real publication URL, the file a consumer fetches.
  // Source modules carry extensionless conceptual identifiers instead; they are
  // never served on their own.
  bundle.$schema = METASCHEMA
  bundle.$id = options.id ?? bundleUrl(family.name, family.major)
  if (Object.keys(defs).length > 0) bundle.$defs = defs

  let dnsLabel: string | undefined
  for (const { node } of walkObjects(bundle)) {
    if (node['x-musher-grammar'] === undefined) continue
    if (node['x-musher-grammar'] !== DNS_LABEL_GRAMMAR) {
      throw new Error(
        `${label(family)}: unknown core grammar x-musher-grammar: ${JSON.stringify(node['x-musher-grammar'])}`,
      )
    }
    dnsLabel ??= dnsLabelPattern(reader, family)
    node.pattern = dnsLabel
    node.maxLength = 63
    delete node['x-musher-grammar']
  }
  assertSelfContained(bundle, family)
  return canonicalJson(bundle)
}

/** The one shared grammar a schema source may name (core §5.1). */
const DNS_LABEL_GRAMMAR = 'dns-label'
/** The anchors core gives the DNS-label grammar's section, newest first. */
const DNS_LABEL_ANCHORS = ['<a id="dns-label-grammar"></a>', '<a id="label-grammar"></a>']

/**
 * The core major a family's §2 "Normative dependencies" table cites, read
 * through `reader` so a bundle built at a ref reads that ref's prose. Null for a
 * spec with no table, which the caller reports.
 */
export function citedCoreMajor(reader: ModuleReader, family: FamilyRef): string | null {
  const { spec: path } = releaseDirPaths(reader.familyDir(family.name, family.major))
  const spec = reader.read(path)
  if (spec === null) return null
  const bindings = parseBindings(spec.toString('utf8'))
  return bindings?.dependencies.find((d) => d.family === CORE_FAMILY)?.line ?? null
}

/**
 * The core spec a family's bundle reads its shared grammars from, or null when
 * its §2 cites none or does not parse. Only the cache key uses this lenient
 * form; a bundle that needs the grammar reports why it cannot find it.
 */
function coreSpecPath(reader: ModuleReader, family: FamilyRef): string | null {
  try {
    const major = citedCoreMajor(reader, family)
    return major === null ? null : releaseDirPaths(reader.familyDir(CORE_FAMILY, major)).spec
  } catch {
    return null
  }
}

/** The DNS-label pattern, as the core major the family cites states it. */
function dnsLabelPattern(reader: ModuleReader, family: FamilyRef): string {
  const major = citedCoreMajor(reader, family)
  const path = major === null ? null : releaseDirPaths(reader.familyDir(CORE_FAMILY, major)).spec
  if (path === null) {
    throw new Error(
      `${label(family)}: names a core grammar, but its §2 cites no core major to read it from`,
    )
  }
  const core = reader.read(path)?.toString('utf8')
  if (core !== undefined && declaredMajor(core) !== major) {
    throw new Error(
      `${label(family)}: names a core grammar of core ${major}, but ${path} declares ` +
        `${declaredMajor(core)}`,
    )
  }
  const anchor = DNS_LABEL_ANCHORS.find((a) => core?.includes(a))
  const section = anchor === undefined ? undefined : core?.split(anchor)[1]?.split('\n#')[0]
  const pattern = section?.match(/\x60(\^\[a-z\][^\x60]+\$)\x60/)?.[1]
  if (!pattern) throw new Error(`${label(family)}: the DNS-label grammar is missing from ${path}`)
  return pattern
}

/** Refuse to emit a bundle that would make a validator reach over the network. */
function assertSelfContained(bundle: { [k: string]: Json }, family: FamilyRef): void {
  const defs = isObject(bundle.$defs) ? bundle.$defs : {}
  for (const { node } of walkObjects(bundle)) {
    const ref = node.$ref
    if (typeof ref !== 'string') continue
    if (!ref.startsWith('#/$defs/')) {
      throw new Error(`${label(family)}: bundle contains a non-local $ref: ${ref}`)
    }
    const target = decodeURIComponent(ref.slice('#/$defs/'.length))
    if (!(target in defs)) {
      throw new Error(`${label(family)}: bundle $ref ${ref} does not resolve`)
    }
  }
}

const memo = new Map<string, string | null>()

/**
 * The working tree's alias bundle, built in memory once per distinct set of
 * source bytes.
 *
 * Keyed on the bytes rather than the family, so a caller that edits a module
 * between two calls (a test, a watch loop) gets the new bundle, not a stale
 * one. Reading a handful of small files is cheap; parsing, embedding and
 * canonicalizing them on every validator compile is what is saved.
 */
export function familyBundle(family: FamilyRef): string | null {
  const repoRoot = family.repoRoot ?? REPO_ROOT
  const disk = fsReader(repoRoot)
  const src = familyPaths(family.name, family.major, repoRoot).src
  // Read each module once, and both key and build from those bytes: a module
  // written between hashing and building must not be cached under a key that
  // describes other bytes.
  const snapshot = new Map<string, Buffer>()
  const hash = createHash('sha256').update(`${repoRoot}\0${label(family)}\0`)
  for (const name of disk.list(src).sort()) {
    const bytes = disk.read(`${src}/${name}`)
    if (bytes === null) continue
    snapshot.set(name, bytes)
    hash.update(`${name}\0`)
    hash.update(bytes)
    hash.update('\0')
  }
  // The bundle inlines the core grammar its §2 cites, so the key covers both
  // the family's own prose and that core spec.
  const specBytes = disk.read(familyPaths(family.name, family.major, repoRoot).spec)
  if (specBytes) hash.update(specBytes)
  const corePath = coreSpecPath(disk, family)
  const coreBytes = corePath === null ? null : disk.read(corePath)
  hash.update('\0')
  if (coreBytes) hash.update(coreBytes)
  const key = hash.digest('hex')
  const cached = memo.get(key)
  if (cached !== undefined) return cached
  const reader: ModuleReader = {
    familyDir: disk.familyDir,
    list: (dir) => (dir === src ? [...snapshot.keys()] : disk.list(dir)),
    read: (path) =>
      path.startsWith(`${src}/`) && !path.slice(src.length + 1).includes('/')
        ? (snapshot.get(path.slice(src.length + 1)) ?? null)
        : path === corePath
          ? coreBytes
          : path === familyPaths(family.name, family.major, repoRoot).spec
            ? specBytes
            : disk.read(path),
  }
  const built = buildBundle(family, { reader })
  memo.set(key, built)
  return built
}

/** The bundle of a family's own release: the same bytes as the alias but for an exact-version `$id`. */
export function pinnedBundle(
  family: FamilyRef,
  version: string,
  options: { readonly reader?: ModuleReader } = {},
): string | null {
  return buildBundle(family, { ...options, id: bundleUrl(family.name, `v${version}`) })
}

/** A family's bundle as the pack `version` publishes it, whatever major the family is at. */
export function packedBundle(
  family: FamilyRef,
  version: string,
  options: { readonly reader?: ModuleReader } = {},
): string | null {
  const release = { tag: packTag(version), family: family.name, version }
  return buildBundle(family, { ...options, id: pinnedUrl(release) })
}

/**
 * A family's bundle as the exact release `version` publishes it: a pack where the
 * manifest names one, and else a release of the family's own, which must then be
 * of its major. Null when no module is authored.
 */
export function exactBundle(family: FamilyRef, version: string): string | null {
  if (packManifestVersion(readManifest(family.repoRoot ?? REPO_ROOT)) !== null)
    return packedBundle(family, version)
  if (`v${version.split('.')[0]}` !== family.major)
    throw new RangeError(`--version ${version} is not in ${label(family)}`)
  return pinnedBundle(family, version)
}

/**
 * Write a family's alias bundle to `dist/<family>/<major>/<family>.schema.json`
 * and return that absolute path, or null when no module is authored.
 *
 * For a tool that must hand another program a file. Rewrites only when the
 * bytes differ, so a CLI that caches by modification time is not invalidated
 * for nothing.
 *
 * `check:standards` and `check:parity` run in parallel and both call this, so
 * the bytes go to a file of this process's own beside the bundle and are
 * renamed over it. A rename within one directory is atomic: a reader sees the
 * old bundle or the new one, never a partly written file.
 */
export function ensureBundleFile(family: FamilyRef): string | null {
  const bundle = familyBundle(family)
  if (bundle === null) return null
  const path = inRepo(family.repoRoot ?? REPO_ROOT, familyPaths(family.name, family.major).bundle)
  let current: string | null = null
  try {
    current = readFileSync(path, 'utf8')
  } catch {
    current = null
  }
  if (current !== bundle) {
    mkdirSync(dirname(path), { recursive: true })
    const partial = `${path}.${process.pid}.tmp`
    try {
      writeFileSync(partial, bundle, 'utf8')
      renameSync(partial, path)
    } catch (error) {
      rmSync(partial, { force: true })
      throw error
    }
  }
  return path
}

const FAMILY_ARGUMENT = /^([a-z][a-z0-9-]*)\/(v\d+)$/

function usage(message: string): never {
  process.stderr.write(
    `${message}\n\nUsage:\n` +
      '  bun tools/src/schema/bundle.ts\n' +
      '  bun tools/src/schema/bundle.ts --stdout <family>/<major> [--version X.Y.Z]\n',
  )
  process.exit(2)
}

function printOne(args: readonly string[]): void {
  const target = args[1]
  const match = target === undefined ? null : FAMILY_ARGUMENT.exec(target)
  if (match?.[1] === undefined || match[2] === undefined) {
    usage(`--stdout needs <family>/<major>, e.g. component/v2; got ${target ?? 'nothing'}`)
  }
  const family: FamilyRef = { name: match[1], major: match[2] }

  let version: string | undefined
  const rest = args.slice(2)
  if (rest.length > 0) {
    if (rest[0] !== '--version' || rest.length !== 2)
      usage(`unexpected arguments: ${rest.join(' ')}`)
    version = rest[1] as string
    if (!isVersion(version)) usage(`--version must be X.Y.Z; got ${version}`)
  }

  let bundle: string | null
  try {
    bundle = version === undefined ? buildBundle(family) : exactBundle(family, version)
  } catch (error) {
    if (error instanceof RangeError) usage(error.message)
    throw error
  }
  if (bundle === null) {
    process.stderr.write(`${family.name}/${family.major}: no schema modules authored\n`)
    process.exit(1)
  }
  process.stdout.write(bundle)
}

function writeAll(): void {
  let written = 0
  // Kind families only: core has no schema by design (docs/adr/0022),
  // and a kind family that has not authored one has nothing to say either.
  for (const family of discoverKinds()) {
    if (!family.hasSchema) continue
    const path = ensureBundleFile(family)
    if (path === null) {
      console.log(`  · ${label(family)}: no modules authored yet`)
      continue
    }
    const kb = (readFileSync(path).length / 1024).toFixed(1)
    console.log(`  ✓ ${familyPaths(family.name, family.major).bundle} (${kb} KiB)`)
    written += 1
  }

  const catalog = inRepo(REPO_ROOT, CATALOG_FILE)
  mkdirSync(dirname(catalog), { recursive: true })
  writeFileSync(catalog, canonicalJson(buildCatalog()), 'utf8')
  console.log(`  ✓ ${CATALOG_FILE}`)

  console.log(written === 0 ? 'Nothing to bundle.' : `Bundled ${written} family/families.`)
}

function main(): void {
  const args = process.argv.slice(2)
  if (args.length === 0) {
    writeAll()
  } else if (args[0] === '--stdout') {
    printOne(args)
  } else {
    usage(`unknown argument ${args[0]}`)
  }
}

if (import.meta.main) main()
