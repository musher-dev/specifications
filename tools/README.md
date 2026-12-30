# Tools

The scripts that build and check this repository's artifacts. **Nothing here is
normative.** The contract is each family's `spec.md`, its schema sources and its
conformance corpus. These scripts are one non-normative reading of them, and
where a script and the prose disagree, the script has a defect.

The runtime is [Bun](https://bun.sh), at the version
[`tools/.bun-version`](.bun-version) names. CI installs that version from the file, and a release job installs the
version its tag's copy names. Bun runs the TypeScript directly, so there is no
build step. Dependencies are pinned by `bun.lock`, and `task setup` installs
them.

A task in [`taskfiles/`](../taskfiles/) that runs one of these scripts runs it
from this directory as `bun run src/<group>/<script>.ts`, so the script can
also be run by hand from `tools/` with the same command. The other tasks call a
tool, as the Script column of the tables below shows.

## Groups

- **`lib/`**: shared helpers. `layout.ts` spells every repository path, `git.ts`
  reads refs, `outline.ts` indexes a `spec.md`'s sections and requirement IDs,
  `bindings.ts` reads what a kind family's §2 fixes and the specifications it
  depends on, `references.ts` parses the `${{ }}` placeholder grammar, and
  `protocols.ts` reads and checks component's connection protocol registry.
- **`schema/`**: the bundler (`bundle.ts`, `sources.ts`) and the schema policy
  lint (`lint.ts`).
- **`validation/`**: the parser, structural and semantic phases this repository
  runs over documents, and the effective-value resolver.
- **`conformance/`**: the conformance runner, its behavioural cases
  (`behavior.ts`, with `connection-lifecycle.ts`, the synthetic store the
  connection cases observe, and `worklist.ts`, the desk worklist the worklist
  cases change), and `exemptions.ts`, every exemption a check allows, with why.
- **`publication/`**: the ledger, recording and staging a release, verifying
  releases offline and against GitHub, the core and dependency gates, the change
  report, the catalog, and the site assembler.
- **`render/`**: generated pages and documents: the connection protocol
  registry's projections (`protocols.ts`), the traceability matrix, the
  ADR index, the glossary and its Vale styles (`terminology.ts`), each family
  version's registries (`registry.ts`), each kind family's dependency hashes
  (`dependencies.ts`), the prose and
  field reference, the page chrome they share (`html.ts`), and the post-deploy
  live check.
- **`policy/`**: the rules other code reads as well as a check: the commit
  vocabulary (`commits.ts`), the term records (`terms.ts`) and the ADRs
  (`adr.ts`).
- **`testing/`**: test support only. No task runs anything here.

## <a id="checks"></a>Checks

The checks themselves are in [`tests/`](../tests/README.md), over the code here.
Every check, what a pass proves and the group CI runs it in are listed in
[tests/README.md](../tests/README.md), generated from
[`tests/checks.ts`](../tests/checks.ts). Every group runs in the `Validate /
Required` job, even when an earlier one failed, and every check must pass
before a pull request merges.

Each check reads the tree and writes only to a scratch directory of its own,
or, for the two that hand a bundle to another program, to `dist/` by an atomic
rename, so none depends on another's result.

Two steps also spread their own work across cores. `check:parity` runs its
Blaze batches concurrently, and `check:compat` replays each family
version's releases in a process of its own, evaluating once a case
that more than one release carries; both report in the order they would sequentially.

A check that runs a tool rather than a script reads its configuration from
[`.config/`](../.config/README.md), or from `biome.json` and `tsconfig.json` here.

### <a id="ci-only"></a>Runs only in CI

These need a pull request, the network or a GitHub token, so `task check` does
not run them. Everything else CI runs, `task check` runs locally.

| Step | Steps named | When | Script |
|---|---|---|---|
| DCO sign-off on every commit | `Commits / Sign-off` | Pull requests | `.github/workflows/validate-pull-request.yml` |
| committed, then `check:title`: the pull request title passes `.config/commits/committed.toml`, and has a listed scope and a lowercase subject | `Title / Conventional Commit` | Pull requests | `committed`, `tests/repository/title.ts` |
| `check:ledger`: `published.json` edits no entry the base branch holds | `Site / Build` | Pull requests | `src/publication/ledger.ts check` |
| `site:fetch`, then `site:build` | `Site / Build` | Every run | `src/publication/fetch.ts`, `src/publication/site.ts` |

The `Commits / Sign-off` and `Title / Conventional Commit` steps run in the
`Validate Pull Request / Title` job, which runs on every edit of the pull
request, its body included. On a pull request Dependabot opened, the
`Title / Dependabot subject case` job lowercases the subject first, and the
`Title / Conventional Commit` steps read the title from the API after it, so
they judge the corrected one. Those steps also run
`amannn/action-semantic-pull-request` with `requireScope: true`, as COMMIT-04
asks, on the types and scopes it reads from `.config/commits/committed.toml`.

## Build, release and site tasks

These are not part of `task check`. Each takes the variables (`NAME=value` on
the command line) and environment variables shown.

| Task | What it does | Script | Takes |
|---|---|---|---|
| `bundle` | Builds every bundle and the catalog into `dist/`, then runs `docs` | `src/schema/bundle.ts` | — |
| `docs` | Regenerates the protocol registry's projections, `docs/traceability.md`, the ADR index, `docs/terminology.md` with its Vale styles, every family version's `registry/`, and every kind family's `dependencies.json` | `src/render/protocols.ts`, `src/render/traceability.ts`, `src/render/adr-index.ts`, `src/render/terminology.ts`, `src/render/registry.ts`, `src/render/dependencies.ts` | — |
| `requirements:accept` | Records that a requirement's text was read against its cases ([When a rule changes](../tests/README.md#requirements)) | [`tests/specifications/requirement-fingerprints.ts`](../tests/specifications/requirement-fingerprints.ts) `accept` | `-- <ID>...`, required |
| `changes` | Reports what the branch does to the published contract | `src/publication/changes.ts` | `BASE` variable, default `origin/main`; `-- --diff` |
| `check:title` | Fails unless the pull request title is a Conventional Commit with a type and a scope from `.config/commits/committed.toml` | [`tests/repository/title.ts`](../tests/repository/title.ts) | `PR_TITLE` environment variable, required |
| `check:ledger` | Fails if `published.json` changed a recorded entry | `src/publication/ledger.ts check` | `BASE_REF` environment variable; without it, only parses |
| `check:published:online` | Verifies every tagged release's GitHub release and assets, without caching | `src/publication/fetch.ts --verify-only` | `GITHUB_TOKEN`, else `gh auth token`; `GITHUB_REPOSITORY` |
| `release:record` | Records every pending release in `published.json`, applying the dependency gate. Exits 75, not 1, when all that is in the way is another family that has to release first | `src/publication/record.ts` | — |
| `release:plan` | Writes which releases `release.yml` has to finish: every tag in the ledger with no published release, each after what it requires, with the assets it attaches | `src/publication/release-plan.ts` | `RELEASES`, a file holding GitHub's list of releases, and `PLAN`, the file to write: variables, both required; `TAG` and `CUT` environment variables |
| `release:stage` | Verifies a tagged release and stages its assets into `dist/release/` | `src/publication/stage.ts` | `TAG` variable, required; `SOURCE_DATE_EPOCH`, default `0`; `BASE_LEDGER_REF`, default `origin/main` |
| `site:fetch` | Verifies every tagged release on GitHub and caches its bundle in `.cache/releases/` | `src/publication/fetch.ts` | `GITHUB_TOKEN`, else `gh auth token`; `GITHUB_REPOSITORY`; `ALLOW_PENDING_RELEASES=1` turns an unpublished tagged release into a warning and records it in `.cache/releases/pending.json` |
| `site:build` | Runs `site:fetch` when the ledger has a tagged entry, then assembles `site/`, leaving out releases `pending.json` lists | `src/publication/site.ts` | As `site:fetch`, including `GITHUB_TOKEN` and `ALLOW_PENDING_RELEASES` |
| `site:deploy` | Uploads `site/` to Cloudflare Pages | `wrangler pages deploy` | `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, both required; `PAGES_PROJECT` variable |
| `site:verify-live` | Fetches every pinned URL and alias from the origin and compares hashes | `src/render/verify-live.ts` | `ORIGIN` variable, else `SITE_ORIGIN`, else the production host |

`check:adr` also reads `BASE_REF`, falling back to `origin/main`. How these
tasks fit together in a release is in [Publication](../docs/publication.md).

## Layout module

`src/lib/layout.ts` is the only place a repository path is spelled. Every other
script asks it where a family's prose, schema sources, examples and corpus live.
It finds each family where the tree, or a ref, keeps it, and refuses one kept in
two places: released tags hold the layouts of their day.
A guard test in `src/lib/layout.test.ts` fails the suite when a line of code in
any other module outside `testing/` quotes a string beginning `specifications/`
or `conformance/`, assembles a path from `'schemas', 'dist'` or
`'schemas', 'src'` segments, or passes `'.github'` or `'.config'` as a segment
with another after it. Comments are not read, and a fixture path written as one
string, such as `'.config/README.md'`, passes.

The layout distinguishes two roles of family, as
[specifications/README.md](../specifications/README.md#kind-family) defines
them. **Core** is the base family: it defines no `kind`, carries prose, a
parser-phase corpus, its registries and the schemas of its interfaces, and has
no document schema and no examples. Every other family is a **kind** family,
which fixes what core leaves to it in its §2 and publishes a bundle. A part
added after a family's first release, such as `registry/`, has a floor in
`PART_SINCE`: a release older than it does not carry the part, so the 2.0.0
tags still verify. `discoverFamilies` lists core first, and
`discoverKinds` lists only kind families. A tool reading a released ref asks
through `requireAtRef` and its variants, which throw a `LayoutError` when a path
the layout names is absent, rather than returning nothing and passing.

## Bundler CLI

`bundle.ts` can print one bundle:

```sh
bun tools/src/schema/bundle.ts --stdout <family>/<major> [--version X.Y.Z]
```

That is the major-version alias, or with `--version` the pinned bundle carrying
that release's `$id`. With no arguments it writes every bundle and the catalog
into `dist/`.

The command is for this repository's own use. A consumer downloads a released
schema instead ([Using the schemas](../docs/using-schemas.md#which-url)).
`task changes` runs a base commit's own bundler **without `bun install`**, so
`bundle.ts`, `sources.ts` and everything they import use `node:` built-ins only.
`src/schema/bundle.test.ts` scans the import graph to hold that.

## Tests

Tests sit beside the code they test, most as `<module>.test.ts`. A few are
named for what they cover across modules instead, such as
`publication/e2e.test.ts`, the whole release flow in order. `task check:test`
runs them all. Nothing in a test touches this
repository's own history. The support modules in `src/testing/` provide what the
tests need instead:

- **`fixture.ts`**: `FixtureRepo`, a throwaway git repository with helpers to
  write families, sources, ledgers and release configuration, and to commit,
  branch and tag. Git configuration is neutralised, so a developer's global
  config cannot change a result.
- **`pipeline.ts`**: `Pipeline`, the release flow run locally against a
  `FixtureRepo`: record, tag, stage, publish and fetch, in the order CI runs
  them.
- **`release-source.ts`**: `FakeReleaseSource`, an in-memory stand-in for GitHub
  releases, with a toggle for every property `fetch.ts` refuses on.
