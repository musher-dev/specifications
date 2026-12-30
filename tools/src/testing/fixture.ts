/**
 * A throwaway git repository for exercising the publication pipeline.
 *
 * The site assembler reads releases out of tags, so proving that a published
 * version stays put needs a repository with a history: one where a bundle can
 * be tagged, then changed on the branch, and the pinned copy checked for
 * movement. Building that against the real repository is not an option, so
 * `git.ts` threads `repoRoot` through every call and this creates a real but
 * disposable one.
 *
 * Git config is neutralised (`git.ts` already sets `GIT_CONFIG_GLOBAL`), and
 * identity and signing are passed per-commit, so a developer's global config,
 * signing key, or hook path cannot change what these tests do.
 */
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { git } from '../lib/git.ts'
import {
  CORE_FAMILY,
  canonicalJson,
  declaredMajor,
  type Json,
  LEDGER_FILE,
  LICENSE_FILE,
  NOTICE_FILE,
  OUTPUTS_DECLARATION_FILE,
  RELEASE_PLEASE_CONFIG_FILE,
  RELEASE_PLEASE_MANIFEST_FILE,
  REPO_ROOT,
  type ReleaseDirPaths,
  readJson,
  releaseDirPaths,
  repoLink,
  SPECIFICATIONS_ROOT,
  specFamily,
} from '../lib/layout.ts'

/** The changelog sections this repository configures: feat, fix and docs visible. */
export const RELEASE_SECTIONS: readonly { type: string; hidden?: boolean }[] = [
  { type: 'feat' },
  { type: 'fix' },
  { type: 'docs' },
  { type: 'perf', hidden: true },
  { type: 'chore', hidden: true },
  { type: 'refactor', hidden: true },
  { type: 'test', hidden: true },
  { type: 'ci', hidden: true },
  { type: 'build', hidden: true },
  { type: 'style', hidden: true },
]

const IDENTITY = [
  '-c',
  'user.name=Fixture',
  '-c',
  'user.email=fixture@example.invalid',
  '-c',
  'commit.gpgsign=false',
  '-c',
  'tag.gpgsign=false',
]

/**
 * Where each layout keeps a family: under its major version until docs/adr/0089
 * §2, directly under `specifications/` after that, and under `families/`, core
 * apart, from docs/adr/0091 §5.
 */
export const LAYOUTS = {
  major: (name: string, major: string) => `${SPECIFICATIONS_ROOT}/${name}/${major}`,
  flat: (name: string) => `${SPECIFICATIONS_ROOT}/${name}`,
  families: (name: string) =>
    name === CORE_FAMILY ? LAYOUTS.flat(name) : `${SPECIFICATIONS_ROOT}/families/${name}`,
}
export type FamilyLayout = keyof typeof LAYOUTS

/** Where each layout keeps the fixture format, which moved with the families (docs/adr/0091 §5). */
export const formatFileIn = (layout: FamilyLayout): string =>
  layout === 'families' ? `${SPECIFICATIONS_ROOT}/conformance.md` : 'docs/conformance.md'

/** The layout of this repository, so that a test may name a fixture's path with `familyPaths`. */
export const PRESENT_LAYOUT: FamilyLayout = existsSync(
  join(REPO_ROOT, SPECIFICATIONS_ROOT, 'families'),
)
  ? 'families'
  : 'flat'

export class FixtureRepo {
  readonly root: string
  /** Where this repository's families are, and where the next one is written. */
  private layout: FamilyLayout

  /**
   * A new, empty repository, or a copy of `template`: its whole directory,
   * `.git` included, copied byte for byte with no git process. The copy shares
   * no object, ref or index with the template, so a test may rewrite any of
   * them. `template.ts` builds the templates.
   */
  constructor(template?: FixtureRepo) {
    this.root = mkdtempSync(join(tmpdir(), 'musher-spec-'))
    this.layout = template?.layout ?? PRESENT_LAYOUT
    if (template === undefined) {
      git(this.root, ['init', '-b', 'main', '--quiet'])
      // A commit otherwise starts `git maintenance` in the background, and a
      // copy taken meanwhile fails on a lock file that is gone when it is read.
      appendFileSync(join(this.root, '.git', 'config'), '[maintenance]\n\tauto = false\n')
    } else cpSync(template.root, this.root, { recursive: true })
  }

  /** A family's paths in this repository, whether or not it has been written. */
  paths(family: string, major: string): ReleaseDirPaths {
    return releaseDirPaths(LAYOUTS[this.layout](family, major))
  }

  /** Write a file relative to the repository root. */
  writeFile(path: string, contents: string): void {
    const absolute = join(this.root, path)
    mkdirSync(dirname(absolute), { recursive: true })
    writeFileSync(absolute, contents, 'utf8')
  }

  /** Delete a file or directory relative to the repository root. */
  remove(path: string): void {
    rmSync(join(this.root, path), { recursive: true, force: true })
  }

  /**
   * Write a family's root schema module where its layout has one, which is all a
   * bundle is built from. With `bundleDoc` as the module, the built bundle is
   * exactly `canonicalJson(bundleDoc(…))`: the bundler sets the same `$schema`
   * and alias `$id` the document already carries. A family is found by its
   * `spec.md`, so one that has none yet gets one.
   */
  writeSources(family: string, major: string, rootModule: Json): string {
    this.ensureSpec(family, major)
    const path = `${this.paths(family, major).src}/${family}.schema.json`
    this.writeFile(path, canonicalJson(rootModule))
    return path
  }

  /**
   * Write a family version's `spec.md`: `prose` under the title that declares its
   * major version, which is how a tool learns it (docs/adr/0089 §2). Prose that
   * already opens with one is written as it is.
   */
  writeSpec(family: string, major: string, prose: string): void {
    const title = `# Musher ${family} Specification, version ${major.slice(1)}\n\n`
    this.writeFile(
      this.paths(family, major).spec,
      declaredMajor(prose) === null ? `${title}${prose}` : prose,
    )
  }

  /** Write a one-section `spec.md` where the family has none that declares `major`. */
  private ensureSpec(family: string, major: string): void {
    const spec = join(this.root, this.paths(family, major).spec)
    if (existsSync(spec) && declaredMajor(readFileSync(spec, 'utf8')) === major) return
    this.writeSpec(family, major, '## <a id="scope"></a>1. Scope\n')
  }

  /**
   * Give a family version every part the layout says a release carries (prose,
   * an example, a conformance index) without overwriting any a test wrote.
   *
   * A released tag missing one of them fails loudly, so a test that cuts a
   * release to exercise something else has to carry them.
   */
  writeFamilySkeleton(family: string, major: string): void {
    const paths = this.paths(family, major)
    this.ensureSpec(family, major)
    const parts: [string, string, string][] = [
      [paths.examples, `${paths.examples}/minimal.yaml`, 'kind: COMPONENT\n'],
      [paths.conformance, `${paths.conformance}/cases.json`, canonicalJson({ cases: [] })],
    ]
    for (const [part, file, contents] of parts) {
      if (!existsSync(join(this.root, part))) this.writeFile(file, contents)
    }
  }

  /**
   * Give the base family every part the layout says it carries (prose and a
   * conformance index) and nothing else: no `schemas/`, no `examples/`. Core
   * ships neither (docs/adr/0022), so a fixture that wrote them would be testing
   * a tree the lint rejects.
   */
  writeCoreSkeleton(major = 'v1', prose = '## <a id="scope"></a>1. Core scope\n'): void {
    const paths = this.paths(CORE_FAMILY, major)
    if (!existsSync(join(this.root, paths.spec))) this.writeSpec(CORE_FAMILY, major, prose)
    if (!existsSync(join(this.root, paths.conformance))) {
      this.writeFile(`${paths.conformance}/cases.json`, canonicalJson({ cases: [] }))
    }
  }

  /** A minimal but realistic bundle: alias `$id`, as the bundler emits. Also a valid root module. */
  bundleDoc(family: string, major: string, extra: { [k: string]: Json } = {}): Json {
    return {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: `https://specifications.musher.dev/${family}/${major}/${family}.schema.json`,
      title: `Musher ${family} Document`,
      type: 'object',
      ...extra,
    }
  }

  setManifest(entries: { [path: string]: string }): void {
    this.writeFile(RELEASE_PLEASE_MANIFEST_FILE, canonicalJson(entries))
  }

  /** Set one package's manifest version, keeping the others. */
  setManifestVersion(key: string, version: string): void {
    const path = join(this.root, RELEASE_PLEASE_MANIFEST_FILE)
    const current = existsSync(path) ? (readJson(path) as { [k: string]: string }) : {}
    this.setManifest({ ...current, [key]: version })
  }

  /** The release-please config the core gate reads its releasable types from. */
  writeReleaseConfig(
    sections: readonly { type: string; hidden?: boolean }[] = RELEASE_SECTIONS,
  ): void {
    this.writeFile(
      RELEASE_PLEASE_CONFIG_FILE,
      canonicalJson({
        'changelog-sections': sections.map((s) => ({ ...s, section: s.type })) as unknown as Json,
      }),
    )
  }

  /** The repository-level files every release archive carries. */
  writeRepositoryFiles(): void {
    this.writeFile(LICENSE_FILE, 'Apache License 2.0 (fixture)\n')
    this.writeFile(NOTICE_FILE, 'Fixture notice\n')
    this.writeFile(formatFileIn(this.layout), '# Conformance (fixture)\n')
    this.writeReleaseConfig()
    this.writeDeclarations()
  }

  /**
   * The `.repo/` declaration `release:stage` reads the release record from:
   * one schema interface per kind family, delivered by that family's bundle.
   */
  writeDeclarations(families: readonly string[] = ['component', 'blueprint', 'listing']): void {
    this.writeFile(
      OUTPUTS_DECLARATION_FILE,
      [
        'schema_version = 2',
        ...families.flatMap((family) => [
          '',
          '[[interfaces]]',
          `id = "${family}-schema"`,
          'format = "json-schema"',
          `definitions = ["${this.paths(family, 'v1').src}/"]`,
          `delivered_by = "${family}-release"`,
          'compatibility = "gated"',
        ]),
        '',
      ].join('\n'),
    )
  }

  /**
   * A kind family spec.md: `prose`, then a §2 carrying the "Left to the family"
   * and dependency tables the core gate reads the cited core major version from.
   */
  kindSpec(family: string, prose = '## <a id="scope"></a>1. Scope\n', coreLine = 'v1'): string {
    const core = repoLink(this.paths(family, coreLine).dir, this.paths(CORE_FAMILY, coreLine).spec)
    return [
      prose.trimEnd(),
      '',
      '## <a id="envelope"></a>2. Envelope',
      '',
      '| Left to the family | This family |',
      '|---|---|',
      `| \`kind\` | \`${family.toUpperCase().replace(/-/g, '_')}\` |`,
      '| `metadata` | [§3](#metadata) |',
      '| Fields accepting `null` | none |',
      '| Item document | No, it sits inside an item |',
      '',
      '**Normative dependencies**',
      '',
      '| Specification | Major version |',
      '|---|---|',
      `| [core](${core}) | ${coreLine} |`,
      '',
    ].join('\n')
  }

  setLedger(ledger: Json): void {
    this.writeFile(LEDGER_FILE, canonicalJson(ledger))
  }

  /**
   * Move every family and the fixture format to where `layout` keeps them, with
   * the links, the manifest keys and the declarations that name a family.
   */
  layOut(layout: FamilyLayout): void {
    const families = this.specs().map((spec) => {
      const name = specFamily(spec) as string
      const major = declaredMajor(this.read(spec)) as string
      const to = releaseDirPaths(LAYOUTS[layout](name, major))
      return { from: releaseDirPaths(posix.dirname(spec)), to }
    })
    this.move(formatFileIn(this.layout), formatFileIn(layout))
    this.layout = layout
    const moved = new Map(families.map(({ from, to }) => [from.spec, to.spec]))
    for (const { from, to } of families) {
      this.replaceIn(from.spec, /\]\(([^)#\s]+\/spec\.md)/g, (link, href) => {
        const target = moved.get(posix.join(from.dir, href as string))
        return target === undefined ? link : `](${repoLink(to.dir, target)}`
      })
      for (const file of [RELEASE_PLEASE_MANIFEST_FILE, OUTPUTS_DECLARATION_FILE])
        this.replaceIn(
          file,
          new RegExp(`${from.dir}(/schemas(?:/src)?)?(?=[/"])`, 'g'),
          (_, src) => (src === undefined ? to.dir : to.src),
        )
      this.move(from.dir, to.dir)
      this.move(`${to.dir}${from.src.slice(from.dir.length)}`, to.src)
    }
  }

  /** Every family's `spec.md`, repo-relative, whichever layout it is in. */
  private specs(): string[] {
    return [...new Bun.Glob(`${SPECIFICATIONS_ROOT}/**/spec.md`).scanSync(this.root)]
      .filter((path) => specFamily(path) !== null)
      .sort()
  }

  /** Move a file or a directory, which may be to a place inside itself or above it. */
  private move(from: string, to: string): void {
    const source = join(this.root, from)
    if (from === to || !existsSync(source)) return
    const aside = join(this.root, '.moving')
    renameSync(source, aside)
    const parent = dirname(source)
    if (readdirSync(parent).length === 0) rmdirSync(parent)
    mkdirSync(dirname(join(this.root, to)), { recursive: true })
    renameSync(aside, join(this.root, to))
  }

  private read(path: string): string {
    return readFileSync(join(this.root, path), 'utf8')
  }

  private replaceIn(
    path: string,
    from: RegExp,
    to: (match: string, group: string | undefined) => string,
  ): void {
    if (existsSync(join(this.root, path))) this.writeFile(path, this.read(path).replace(from, to))
  }

  /** Commit everything. A `body` becomes the message body, where footers live. */
  commit(message: string, body?: string): void {
    git(this.root, ['add', '-A'])
    const bodyArgs = body === undefined ? [] : ['-m', body]
    git(this.root, [...IDENTITY, 'commit', '--allow-empty', '-m', message, ...bodyArgs, '--quiet'])
  }

  /** Create and switch to a branch at HEAD. */
  branch(name: string): void {
    git(this.root, ['checkout', '-q', '-b', name])
  }

  checkout(name: string): void {
    git(this.root, ['checkout', '-q', name])
  }

  /** Merge a branch with a merge commit, as a non-squash merge would. */
  merge(name: string, message: string): void {
    git(this.root, [...IDENTITY, 'merge', '--no-ff', '-q', '-m', message, name])
  }

  /** Git's tree id for a path at a ref. */
  treeId(ref: string, path: string): string {
    return git(this.root, ['rev-parse', `${ref}:${path}`])
  }

  tag(name: string): void {
    git(this.root, [...IDENTITY, 'tag', name])
  }

  /** Move a tag, which the release-tags ruleset forbids, and which a test forges to prove it is caught. */
  forceTag(name: string, ref: string): void {
    git(this.root, [...IDENTITY, 'tag', '-f', name, ref])
  }

  /** Whether any tag matches `pattern`, as `git tag --list` reads one. */
  hasTag(pattern: string): boolean {
    return git(this.root, ['tag', '--list', pattern]) !== ''
  }

  /** Whether the spec at `path` already carries a §2 bindings section. */
  hasBindings(path: string): boolean {
    const absolute = join(this.root, path)
    return existsSync(absolute) && readFileSync(absolute, 'utf8').includes('<a id="envelope">')
  }

  head(): string {
    return git(this.root, ['rev-parse', 'HEAD'])
  }

  cleanup(): void {
    rmSync(this.root, { recursive: true, force: true })
  }
}
