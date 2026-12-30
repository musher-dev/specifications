# Checks

Everything this repository checks on a change, in one list:
[`checks.ts`](checks.ts). `task check` runs all of it. **Nothing here is
normative.**

- **Run everything:** `task check`
- **Run one check:** `task check:<name>`
- **Run a group, as CI does:** the group's task, such as `task ci:lint`

A run starts its checks together. A failing one does not stop the others, and
each prints its output in one block when it finishes. The run then lists every
check with its time, slowest first. In CI the same table is in the step
summary, and the figures are in the run's `check-times` artifact. The times
overlap, so they add up to more than the run took.

## Add a check

1. Add its task, `check:<name>`, to
   [`taskfiles/check.Taskfile.yml`](../taskfiles/check.Taskfile.yml).
2. Add its entry to [`checks.ts`](checks.ts): what a pass proves, and its group.
3. Run `task docs`, which writes the tables below.

The suite fails when a task has no entry, or an entry no task. Which code
belongs here and which in `tools/` is in
[ADR 0081](../docs/adr/0081-tests-holds-the-checks-and-one-list-of-them.md).

## <a id="requirements"></a>When a rule changes

Two checks hold a `spec.md`'s rules to their cases.

- **`check:requirements` fails on a rule with no requirement ID.** Give it an ID
  and a case, or cite the ID that already states it. If neither is right, list
  it in [`unnumbered-rules.yaml`](specifications/unnumbered-rules.yaml), which
  says what each class of reason means. None of them is for a gap: a rule that
  binds a document, an implementation, a platform or a workload takes an ID. An
  entry fails once its sentence changes, so remove it when you add the ID.
- **`check:requirements:text` fails when a requirement is reworded**, or is new.
  Read the cases it names against the new text and change what no longer
  matches. Then record that you did, with the ID it prints:

  ```sh
  task requirements:accept -- COMP-EP-007
  ```

  This writes
  [`requirement-fingerprints.json`](specifications/requirement-fingerprints.json).
  `task docs` does not, so a rewording is never accepted unread. A new line
  break or link target is not a rewording.

`check:conformance` fails on an ID that no case cites. Where no case could show
the rule, say why in
[`exemptions.ts`](../tools/src/conformance/exemptions.ts). Where the fixture
format only lacks the shape, open an issue, and give the entry an expiry date.
That file and `unnumbered-rules.yaml` have a code owner, so an exemption is
always reviewed.

## The list

<!-- checks:start -->

| Check | Group, by its task | What a pass proves |
| --- | --- | --- |
| `check:format` | `ci:lint` | Biome finds no fault, warnings included, in `tools/` and `tests/` |
| `check:types` | `ci:lint` | `tools/` and `tests/` typecheck |
| `check:config` | `ci:lint` | The repository root holds only `ROOT_ENTRIES` (CFG-09) |
| `check:commits` | `ci:lint` | Every copy of the commit vocabulary agrees with `.config/commits/committed.toml` |
| `check:terms` | `ci:lint` | Term records in `docs/terminology.yaml` are valid, every v2 identifier is claimed by a record, no banned alias is used, and every defined term has a record |
| `check:links` | `ci:lint` | Every internal Markdown link and anchor resolves, and no file a release carries names a path in the source tree of the specifications |
| `check:adr` | `ci:lint` | ADR numbering, headers and relations hold, and an accepted ADR changed only in its link targets (ADR-01..ADR-04) |
| `check:md` | `ci:lint` | markdownlint finds no fault in any Markdown file |
| `check:spelling` | `ci:lint` | Prose, tooling sources and schema descriptions are spelled correctly |
| `check:prose` | `ci:lint` | Vale raises no alert on a README, a guide under `docs/` or a specification (COPY-01..COPY-04). Decision records, CHANGELOGs and the two generated pages are left out |
| `check:workflow` | `ci:lint` | actionlint finds no fault in a workflow |
| `check:workflow:security` | `ci:lint` | zizmor finds no security issue in a workflow (GHA-33) |
| `check:secrets` | `ci:lint` | gitleaks finds no secret in any commit |
| `check:schema` | `contracts:check` | Every source module is valid JSON Schema 2020-12, `$id`s are unique and canonical, no `$ref` is remote, repository naming holds, and each `spec.md` title declares the major version the rest agree on |
| `check:generated` | `contracts:check` | No build output is tracked: nothing under `dist/`, no `schemas/dist/`, no root `catalog.json` |
| `check:examples` | `contracts:check` | Every example validates against its family's bundle |
| `check:docs` | `contracts:check` | Every generated document matches a fresh generation: the protocol registry's projections, `docs/traceability.md`, the ADR index, `docs/terminology.md` with its Vale styles, each family version's `registry/` and each kind family's `dependencies.json` |
| `check:compat` | `contracts:breaking` | No released version's accepted documents are rejected by the candidate schema, nor its rejected ones accepted unless declared |
| `check:compat:registry` | `contracts:breaking` | No registry, protocol record or interface schema drops or narrows what its family version's newest release delivered, and no released prose or example file is gone |
| `check:conformance` | `ci:test` | Every case produces its declared outcome, and every declared diagnostic code and requirement ID has a case or a written exclusion |
| `check:requirements` | `ci:test` | Every sentence of a `spec.md` that says MUST, SHALL or REQUIRED is in a block that declares or cites a requirement ID, or is [listed with a reason](specifications/unnumbered-rules.yaml) |
| `check:requirements:text` | `ci:test` | No requirement was reworded since someone last confirmed that its cases still pin it |
| `check:standards` | `ci:test` | An independent JSON Schema toolchain accepts every module and bundle |
| `check:parity` | `ci:test` | Ajv and Blaze agree on every structural verdict |
| `check:editions` | `ci:test` | Every pending kind family release passes the core gate; also reports where core stands |
| `check:test` | `ci:test` | The unit tests of `tools/` and `tests/` pass |
| `check:published` | `check:published` | Every ledger entry matches git: a tagged entry its tag's tree and ledger, a pending entry `HEAD` and a fresh build |
| `check:conventions` | `check:conventions` | The repository meets the pinned engineering-conventions release: a finding not waived in `.repo/conventions.toml` fails ([ADR 0037](../docs/adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md)) |

These need more than a working tree, so `task check` leaves them out:

| Check | When it runs | What a pass proves |
| --- | --- | --- |
| `check:title` | On a pull request, in CI | Its title has a listed type and scope, and a lowercase subject, and releases no family for a change to its README alone |
| `check:ledger` | On a pull request, in CI | `published.json` changes no entry the base branch holds |
| `check:published:online` | By hand | Every tagged release's GitHub release and assets are as the ledger records |
| `check:secrets:staged` | Before each commit | gitleaks finds no secret in the staged changes |
| `check:workflow:files` | Before each commit | actionlint finds no fault in the staged workflows |

<!-- checks:end -->
