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
- **`schema/`**: the bundler (`bundle.ts`, `sources.ts`), the schema policy
  lint (`lint.ts`), and the independent meta-validation (`standards.ts`).
- **`validation/`**: the parser, structural and semantic phases this repository
  runs over documents, and the effective-value resolver.
- **`conformance/`**: the conformance runner, its behavioural cases
  (`behavior.ts`, with `connection-lifecycle.ts`, the synthetic store the
  connection cases observe, and `worklist.ts`, the desk worklist the worklist
  cases change), example validation, and the Ajv-against-Blaze
  parity check.
- **`publication/`**: the ledger, recording and staging a release, verifying
  releases offline and against GitHub, the core and dependency gates, the
  compatibility replay, the compatibility gate for registries and interface
  schemas (`compat-registry.ts`), the change report, the catalog, and the site
  assembler.
- **`render/`**: generated pages and documents: the connection protocol
  registry's projections (`protocols.ts`), the traceability matrix, the
  ADR index, the glossary and its Vale styles (`terminology.ts`), each family
  version's registries (`registry.ts`), the prose and
  field reference, the page chrome they share (`html.ts`), and the post-deploy
  live check.
- **`policy/`**: repository rules: the root's entries, the review gate, commit
  vocabulary and pull request titles (`commits.ts`, `title.ts`), tracked build
  output, generated-document freshness, the term records (`terms.ts`), links,
  and ADRs.
- **`testing/`**: test support only. No task runs anything here.

## <a id="checks"></a>Checks

`task check` runs these steps in parallel, as Task `deps`: every step reads
the tree and writes only to a scratch directory of its own, or, for the two
that hand a bundle to another program, to `dist/` by an atomic rename, so none
depends on another's result. Each step's output is printed in one block when it
finishes, a failing step does not stop the others, and the run fails once all
have reported. CI runs the same steps in the `Validate / Required` job of the
Validate workflow, as groups of steps named for the check, each group's tasks
in parallel: **Conventions / Check** runs `check:conventions`, **Tools / Lint**
runs `task ci:lint`, **Site / Build** runs `check:published`, then the CI-only
steps listed [below](#ci-only), and **Specifications / Schema** runs `task
contracts:check contracts:breaking ci:test`. Every group runs even when an
earlier one failed.
Every step must pass before a pull request merges. `check:conventions` fails on
any finding, warnings included
([ADR 0037](../docs/adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md)).

Two steps also spread their own work across cores. `check:parity` runs its
Blaze batches concurrently, and `check:compat` replays each release in a
process of its own; both report in the order they would sequentially.

| Task | What it enforces | Script | Rule IDs |
|---|---|---|---|
| `check:format` | Biome formatting and lint of `tools/`, warnings included | `biome ci --error-on-warnings .` | — |
| `check:config` | The repository root holds only `ROOT_ENTRIES`. The `.config/` layout, CFG-01..CFG-08 until [ADR 0037](../docs/adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md), is the conventions' CONF family now | `src/policy/config.ts` | CFG-09 |
| `check:conventions` | The repository against the pinned engineering-conventions release, every family enforced: any finding not waived in `.repo/conventions.toml` fails ([ADR 0037](../docs/adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md)) | `conventions check --fail-on warning` | The release's own |
| `check:types` | TypeScript typecheck of `tools/` | `tsc --noEmit` | — |
| `check:schema` | Every source module is valid JSON Schema 2020-12, `$id`s are unique and canonical, no `$ref` is remote, and repository naming holds | `src/schema/lint.ts` | — |
| `check:generated` | No build output is tracked: nothing under `dist/`, no `schemas/dist/`, no root `catalog.json` | `src/policy/generated.ts` | — |
| `check:examples` | Every example validates against its family's bundle | `src/conformance/examples.ts` | — |
| `check:conformance` | Every case produces its declared outcome, and every declared diagnostic code and requirement ID has a case or a written exclusion | `src/conformance/conformance.ts` | — |
| `check:standards` | An independent JSON Schema toolchain accepts every module and bundle | `src/schema/standards.ts` | — |
| `check:parity` | Ajv and Blaze agree on every structural verdict | `src/conformance/parity.ts` | — |
| `check:published` | Every ledger entry matches git: a tagged entry its tag's tree and ledger, a pending entry `HEAD` and a fresh build | `src/publication/verify.ts` | — |
| `check:editions` | Where core stands, and the core gate on every pending kind family release | `src/publication/core-gate.ts` | — |
| `check:compat` | No released version's accepted documents are rejected by the candidate schema | `src/publication/compat.ts` | — |
| `check:compat:registry` | No registry, protocol record or interface schema drops or narrows what its family version's newest release delivered, and no released prose or example file is gone | `src/publication/compat-registry.ts` | — |
| `check:test` | The tooling test suite | `bun test` | — |
| `check:commits` | Every copy of the commit vocabulary agrees with `.config/commits/committed.toml` | `src/policy/commits.ts` | — |
| `check:docs` | The protocol registry's projections (the component schema's protocol and member enums, the spec.md member and view tables, blueprint's connection-evidence schema), `docs/traceability.md`, the ADR index, `docs/terminology.md` with its generated Vale styles, and every family version's `registry/` match a fresh generation | `src/policy/docs.ts` | — |
| `check:terms` | Term records in `docs/terminology.yaml` are valid, every v2 identifier is claimed by a record, no banned alias is used, and every defined term has a record | `src/policy/terms.ts` | — |
| `check:links` | Every internal Markdown link and anchor resolves | `src/policy/links.ts` | — |
| `check:adr` | ADR numbering, headers and relations, and link-target-only edits to accepted ADRs | `src/policy/adr.ts` | ADR-01..ADR-04 |
| `check:md` | markdownlint over every Markdown file | `markdownlint-cli2` | — |
| `check:spelling` | Prose, tooling sources and schema descriptions spell-check clean | `cspell` | — |
| `check:prose` | Every README, the guides under `docs/` and the v2 specifications pass Vale with the conventions' MusherProse package and this repository's MusherSpecifications style, as `.config/prose/vale.ini` sets them (COPY-01..COPY-04). The decision records, the CHANGELOGs and the two generated pages are left out. Any alert fails. It first runs `setup:prose`, which runs `vale sync` only when `vale.ini` changed since the last sync, and retries a failed download | `vale` | — |
| `check:workflow` | actionlint over `.github/workflows` | `actionlint` | — |

A step named by a tool rather than a script reads its configuration from
[`.config/`](../.config/README.md), or from `biome.json` and `tsconfig.json` here.

### <a id="ci-only"></a>Runs only in CI

These need a pull request, the network or a GitHub token, so `task check` does
not run them. Everything else CI runs, `task check` runs locally.

| Step | Steps named | When | Script |
|---|---|---|---|
| DCO sign-off on every commit | `Commits / Sign-off` | Pull requests | `.github/workflows/validate-pull-request.yml` |
| committed, then `check:title`: the pull request title passes `.config/commits/committed.toml`, and has a listed scope and a lowercase subject | `Title / Conventional Commit` | Pull requests | `committed`, `src/policy/title.ts` |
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
| `docs` | Regenerates the protocol registry's projections, `docs/traceability.md`, the ADR index, `docs/terminology.md` with its Vale styles, and every family version's `registry/` | `src/render/protocols.ts`, `src/render/traceability.ts`, `src/render/adr-index.ts`, `src/render/terminology.ts`, `src/render/registry.ts` | — |
| `changes` | Reports what the branch does to the published contract | `src/publication/changes.ts` | `BASE` variable, default `origin/main`; `-- --diff` |
| `check:title` | Fails unless the pull request title is a Conventional Commit with a type and a scope from `.config/commits/committed.toml` | `src/policy/title.ts` | `PR_TITLE` environment variable, required |
| `check:ledger` | Fails if `published.json` changed a recorded entry | `src/publication/ledger.ts check` | `BASE_REF` environment variable; without it, only parses |
| `check:published:online` | Verifies every tagged release's GitHub release and assets, without caching | `src/publication/fetch.ts --verify-only` | `GITHUB_TOKEN`, else `gh auth token`; `GITHUB_REPOSITORY` |
| `release:record` | Records every pending release in `published.json`, applying the dependency gate. Exits 75, not 1, when all that is in the way is another family that has to release first | `src/publication/record.ts` | — |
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

The bundler's command line is a downstream contract:

```sh
bun tools/src/schema/bundle.ts --stdout <family>/<major> [--version X.Y.Z]
```

It prints one bundle: the major-version alias, or with `--version` the pinned
bundle carrying that release's `$id`. With no arguments it writes every bundle
and the catalog into `dist/`. Downstream repositories run it at a pinned commit
of this repository **without `bun install`**, so `bundle.ts`, `sources.ts` and
everything they import use `node:` built-ins only. `src/schema/bundle.test.ts`
scans the import graph to hold that, and `task changes` relies on the same
contract to build a base commit's bundle with that commit's own bundler.

## Tests

Tests sit beside the code they test, most as `<module>.test.ts`. A few are
named for what they cover across modules instead, such as
`publication/e2e.test.ts`, the whole release flow in order. `bun test` from
`tools/` runs them all (`task check:test`). Nothing in a test touches this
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
