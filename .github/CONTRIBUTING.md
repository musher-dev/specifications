# Contributing

Thank you for helping shape the Musher document specifications. This repository
defines a public contract, so the bar for changes is deliberately higher than
for an ordinary codebase.

## Where to start

The [README](../README.md) routes you by task under "I want to…": use a schema,
implement a validator, change a specification, or understand a decision. To
change a specification, read what a family holds in
[specifications/README.md](../specifications/README.md#anatomy), then continue
below.

## Ground rules

1. **The prose is normative, and so are its executable forms.**
   [What is normative](../specifications/README.md#what-is-normative) says
   exactly what that covers. A change here obligates the CLI, the API and every
   SDK, so propose accordingly.
2. **No behavioural change without conformance cases** that fail before the
   change and pass after it. [Which cases a change needs](#which-cases) says
   which, and [specifications/conformance.md](../specifications/conformance.md) defines the
   format.
3. **Edit sources, never build output.** Bundles and the catalog are built, and
   nothing under `dist/` is committed.
4. **Validation never becomes stricter within a major version.** The rule, and
   the one pre-publication exception, are in
   [Governance → Compatibility review](../docs/governance.md#compatibility-review).
5. **Shared rules live in core.** A family cites the
   [core specification](../specifications/core/spec.md). It does not restate
   core's rules. What core is, and why it has no schema, is in
   [How the families relate](../specifications/README.md#how-the-families-relate).

## Development environment

You need git and [mise](https://mise.jdx.dev), on Linux or macOS. At the
repository root, trust the configuration and install every CLI that
[`.config/mise/config.toml`](../.config/mise/config.toml) pins, at the pinned
version. CI installs from the same file.

```sh
mise trust
mise install --locked
```

Then, in a shell where [mise is activated](https://mise.jdx.dev/getting-started.html#activate-mise):

```sh
task setup     # install tool dependencies, the Vale styles and git hooks
task check     # run every check CI runs, except the CI-only steps
```

A few steps need a pull request or the network and run only in CI; they are
listed in [tools/README.md → Runs only in CI](../tools/README.md#ci-only).

This repository has no dev container of its own
([ADR 0074](../docs/adr/0074-the-repository-has-no-dev-container-of-its-own.md)).
Musher's own developers work in the organization's shared one, which reads the
same pins, so nothing in it is needed to contribute here.

The tasks live in [`taskfiles/`](../taskfiles/), included by the root
`Taskfile.yml`. Every linter, formatter and hook config lives in
[`.config/`](../.config/README.md), and every caller names its config with the
tool's own flag. Adding one has a fixed shape, which that page describes.

## Making a change

```sh
# 1. State the rule in the prose first. spec.md is where the rule is defined.
$EDITOR specifications/families/component/spec.md

# 2. Express it in the authored modules
$EDITOR specifications/families/component/schemas/component.schema.json

# 3. Optional: build the bundle into dist/ to read it. Every check builds it in memory.
task bundle

# 4. Add cases proving the new behaviour, in that family's corpus.
#    <NNN> is the next free number in the phase: list the directory to find it.
ls specifications/families/component/conformance/structural/
mkdir -p specifications/families/component/conformance/structural/<NNN>-my-new-rule

# 5. Index every new case in the corpus's cases.json. An unindexed case runs nowhere.
$EDITOR specifications/families/component/conformance/cases.json

# 6. Verify
task check
```

`task changes` reports what your branch does to the contract. It lists fields
added and removed, required fields, enum members, patterns, bounds, defaults,
diagnostics and requirement IDs, and says which of those can reject a document
that validates today. It only reports; `check:compat` is the gate. CI runs it on
every pull request and writes it to the job summary.

### <a id="which-cases"></a>Which cases a change needs

A change that adds or tightens a constraint needs a failing case that violates
it and a passing case that meets it. A new optional field needs a passing case
that uses the field, which fails before the change because core rejects an
unknown field with `ERR_UNKNOWN_FIELD`. It also needs a failing case for each
constraint the field's value carries, such as an enum, a pattern or a bound. A
correction needs the case that was wrong, fixed.

A case is a `case.yaml` when the rule is decided by reading one document. It is a
`tree/` when the rule is decided by reading the item the document sits in, such
as a slug checked against its directory or a reference checked against a file.
See [specifications/conformance.md](../specifications/conformance.md#case-trees).

A case lives inside the family it tests, at
`specifications/families/<family>/conformance/`. A commit that adds or corrects a
case therefore enters the next release, like a change to its prose or
schema (see [Commit messages](#commit-messages)).

Adding a diagnostic code or a requirement ID to a `spec.md` obliges you to add a
case for it. `check:conformance` fails otherwise. The only way out is an entry
in [`exemptions.ts`](../tools/src/conformance/exemptions.ts) saying why the code
or ID cannot be exercised.

A new rule needs a requirement ID, and rewording a requirement means reading its
cases again. What each check then asks for is in
[When a rule changes](../tests/README.md#requirements).

### How your pull request merges

There is no blanket review requirement. Whoever opens a pull request, person
or agent, merges it: turn on auto-merge with `gh pr merge --auto --squash`, and
it merges once the required checks, `Validate / Required` and
`Validate Pull Request / Title`, are green. A pull request that touches a path
listed in [`.github/CODEOWNERS`](CODEOWNERS) also waits for a code owner's
review. CODEOWNERS lists only what holds the gate itself: the organization's
common critical paths (`.github/`, `Taskfile.yml`, `taskfiles/` and
`.config/`), `.repo/`, the list of checks and the lists of what a check lets
pass. Never push to `main` and never bypass a check. The organization's
rulesets, held in musher-dev/.github-private, protect `main` and the release
tags.

That is a deliberate trade, not an oversight. It puts the weight on the checks,
which is where it belongs for a repository whose contract can be verified by
machine. [ADR 0015](../docs/adr/0015-selective-code-owner-review.md) explains
it, and docs/governance.md still asks for a maintainer's eyes on a change of
consequence even where nothing blocks the merge.

`task check` runs every step CI runs except the
[CI-only steps](../tools/README.md#ci-only). What each one
proves is listed in [tests/README.md](../tests/README.md).

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/), checked by
[committed](https://github.com/crate-ci/committed) against
`.config/commits/committed.toml`: in a `commit-msg` git hook locally, and on
the pull request title in the Validate Pull Request workflow, which the ruleset
requires. There `task check:title` also requires a scope and a lowercase
subject, which committed cannot. `main` squash-merges under the title, so the
title is the subject that lands, and editing it re-runs the check.

```
<type>(<scope>): <description>
```

Types: `feat`, `fix`, `perf`, `docs`, `chore`, `refactor`, `test`, `ci`,
`build`, `style`, `revert`.

Scopes: `core`, `component`, `blueprint`, `listing`, `agent`, `desk`, `project`,
`computer-template`, `model`, `conformance`, `tools`, `ci`, `docs`, `repo`, `release`,
`deps`, `deps-dev`.

Use the family's own scope, such as `component`, for a change under
`specifications/families/<family>/`, conformance cases included, and `core` for one
under `specifications/core/`. The changelog has one list for all of them, and the
scope is what tells its reader which specification a line is about. `conformance` is
for `specifications/conformance.md`, the fixture format, alone.

`release` is release-please's: it titles its release pull request
`chore(release): release <X.Y.Z>`.

`deps` and `deps-dev` are Dependabot's: a dependency update arrives as
`build(deps):`, `build(deps-dev):`, or `ci(deps):`. See
[ADR 0016](../docs/adr/0016-dependency-update-policy.md).

`.config/commits/committed.toml` is the one source of these two lists. Two
places repeat them because they cannot read that file: this page and the
prefixes in `.github/dependabot.yml`. `task check:commits` fails when either
disagrees with it.

### How a commit reaches a release

Core and every family are released together, as one pack
([Publication → From commit to release](../docs/publication.md#from-commit-to-release)).
[release-please](https://github.com/googleapis/release-please) goes by the **paths a
commit changes**, not by its scope: a commit of a type below that says Yes, with any
file under `specifications/`, releases a pack.

Pick the type by what the change does to what is released:

| Change under `specifications/` | Type | Releases |
|---|---|---|
| Adds a field, a rule, a family, or a case pinning a new rule | `feat` | Yes, a minor version |
| Corrects a rule, a schema, or a case that was wrong | `fix` | Yes, a patch |
| Changes prose without changing a rule | `docs` | Yes, a patch |
| Changes nothing a release holds, such as a `README.md` | `refactor`, `chore`, `test`, `ci`, `build`, `style`, `perf` | No |
| Reverts an earlier commit | `revert` | No |

**A change that no pack holds must not release one.** A pack holds each
specification's prose, schema, examples, corpus, registries, interfaces and
protocols, and the fixture format. It does not hold the `README.md` that introduces
`specifications/`, core or a family. When a pull request changes only such files
there, give it a type that releases nothing, such as `chore`. `task check:title`
fails otherwise.

`revert` releases nothing, because `.github/release-please/config.json` gives it
no changelog section. To undo a rule that has been released, use `fix`.

A breaking change carries `!` or a `BREAKING CHANGE:` footer, whatever its type, and
gives the pack a new major version, so it comes only with a new major of a
specification ([Publication](../docs/publication.md#a-new-major)). A
`Release-As: X.Y.Z` footer makes any commit releasable. A footer counts only in the
squash commit's trailer block. `main` builds the squash message from the branch's
commit messages, so put a footer at the end of the branch's last commit.

### Squash merges and overrides

`main` accepts squash merges only, and titles the merge commit with the pull
request title. release-please therefore reads one commit per pull request.
Where a pull request carries more than one type of change, such as a `feat` for
one family and a `refactor` elsewhere, end its body with an override that lists
each change:

```
BEGIN_COMMIT_OVERRIDE
feat(component): add restartPolicy
refactor(tools): read the layout from one module
END_COMMIT_OVERRIDE
```

release-please gives every line of the override the paths of the whole pull request.
So a `feat` or `fix` line for `tools/` beside a change under `specifications/` is in
the pack's changelog and in its version: use the type the pack should have.

## Sign your work

This project uses the [Developer Certificate of Origin](https://developercertificate.org/).
Every commit must carry a `Signed-off-by` trailer:

```sh
git commit -s -m "feat(component): add restartPolicy"
```

The trailer's name and email must match the commit's author. There is one
exception, for a GitHub App. An app signs under its operator's address rather
than the noreply address its commits are authored from, so a bot's sign-off is
matched on name alone. See
[ADR 0016](../docs/adr/0016-dependency-update-policy.md).

## Proposing a structural change

Changes to the repository architecture, the release model, core, or the family
taxonomy need an ADR. [docs/governance.md](../docs/governance.md#decision-process) lists
what counts as structural. [docs/adr/README.md](../docs/adr/README.md) covers
the format and how to add an ADR. Open the ADR as a pull request on its own,
and get it accepted before writing the implementation.

## Reporting a problem in the specification

Open an issue describing the document you were authoring, what you expected to
validate, and what actually happened. A failing conformance case is the most
useful possible bug report.
