# Musher Document Specifications

@README.md

This file is the brief for every coding agent: Claude Code (2.1.277 or later,
which reads `AGENTS.md` as its project memory), Codex, Gemini and Copilot alike.
No `CLAUDE.md` is committed, because Claude Code ignores every `AGENTS.md` while
one exists (AGENT-16, [ADR 0041](docs/adr/0041-the-repository-adopts-engineering-conventions-0-9-1.md)).
`.claude/` holds only Claude Code's settings and rules, and none are committed.
A line starting with `@` imports the file it names; an agent that does not
expand imports opens it.

This repository is the normative source of truth for the documents Musher users
author: the prose, schemas, examples and conformance corpora that define them.
The CLI, the platform API and every SDK implement what is defined here.

## Non-negotiables

1. **Edit sources, never build output.** Schemas are authored in
   `specifications/families/<family>/schemas/`. Bundles, `catalog.json` and
   `dist/` are build output, and `task check:generated` fails if any of them is
   tracked. `site/` is build output too: `check:generated` does not cover it,
   but `task check:config` fails if it is tracked, because `ROOT_ENTRIES` does
   not name it.
   `docs/traceability.md`, the ADR index, `docs/terminology.md` and the Vale
   styles generated with it (`Terms.yml` and `Discouraged.yml` under
   `.config/prose/styles/MusherSpecifications/`) are generated but
   committed: run `task docs`, and `task check:docs` fails when any is stale.
2. **No remote `$ref`.** Every bundle resolves every reference inside its own
   `$defs`. `task check:schema` rejects a remote one.
3. **No behavioural change without conformance cases** in the same family
   version's `conformance/`. A rule a document can violate carries a requirement
   ID, and `task check:conformance` fails on any declared ID or diagnostic code
   that no case pins and no runner exclusion explains.
4. **Shared rules live in core.** A family cites `CORE-*` requirements and core
   clauses. It never restates an envelope, YAML-profile, validation-phase or
   shared-diagnostic rule. What core is:
   [How the families relate](specifications/README.md#how-the-families-relate).
   See [ADR 0022](docs/adr/0022-the-musher-document-core-specification.md).
5. **Validation never becomes stricter inside a major version.** A breaking
   change needs a new major version, *except* inside ADR 0005 §1's
   pre-publication window. That window drops the new major and the migration
   note, but not maintainer approval or the breaking-change declaration.
   A family that is in `published.json` is past it, and `task check:compat`
   guards every released version of the major each family holds on `main`. A
   [retired major](docs/publication.md#retired-majors) is not on `main` and takes
   no further release.
6. **Released bytes never change.** `published.json`, the
   [ledger](docs/publication.md#the-ledger), is append-only. The
   release pull request writes it through `task release:record`. That nobody
   edits it by hand is a convention, not a check, but `task check:published`
   fails a pending entry that differs from a fresh derivation, and
   `task check:ledger` rejects any edit to an entry the base branch holds.
   Release tags are never moved or deleted
   (the organization's `release-tags` ruleset, in musher-dev/.github-private).
   Pinned URLs serve verified immutable
   release assets, never `main` (`task check:published`, `task site:fetch`).
   See [ADR 0006](docs/adr/0006-publication-from-tags.md) and
   [ADR 0023](docs/adr/0023-published-bytes-are-immutable-release-assets.md).
7. **Data artifacts only.** No executables and no generated language bindings.
   See [Governance → Binary policy](docs/governance.md#binary-policy).
8. **Paths come from `tools/src/lib/layout.ts`.** No other tool spells a
   repository path, and a guard test in `tools/src/lib/layout.test.ts` fails if
   one does. A tool reading a released ref fails, rather than returning nothing,
   when a path the layout names is absent. See
   [ADR 0021 §3](docs/adr/0021-repository-organized-around-the-family-version.md).
9. **Tool configuration lives in `.config/<concern>/`, passed by path.** Never
   add a config to the repo root when the tool accepts a config flag, and never
   rely on default discovery. `task check:conventions` enforces this
   (the CONF-* rules), and `task check:config` (CFG-09) holds the repository
   root to `ROOT_ENTRIES` in `tools/src/lib/layout.ts`. See
   [ADR 0011](docs/adr/0011-tooling-configuration-layout.md),
   [ADR 0024](docs/adr/0024-the-repository-root-holds-only-what-must-be-there.md)
   and
   [ADR 0037](docs/adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md).
10. **Review is a code-owner gate, not a blanket approval.** An agent merges
    its own pull request with `gh pr merge --auto --squash`. Never push to
    `main` and never bypass a check. The policy:
    [CONTRIBUTING → How your pull request merges](.github/CONTRIBUTING.md#how-your-pull-request-merges).
11. **Structural changes need an accepted ADR first**
    ([which ones](docs/governance.md#decision-process)), **and an accepted ADR
    does not change**, except to retarget a relative link whose target moved:
    [Accepted ADRs do not change](docs/adr/README.md#accepted-adrs-do-not-change).
12. **A releasable commit under `specifications/` releases a pack.** Core and every
    family are released together. release-please goes by the paths a commit
    changes, whatever its scope: a `feat`, `fix` or `docs` commit there enters the
    next pack. Use `refactor`, `chore`, `test`, `ci` or `build` for a change there
    that should release nothing, such as one to a `README.md`. The scope says in the
    changelog which specification a line is about. `main`
    squash-merges under the pull request title, so a pull request carrying more
    than one type of change lists them in a `BEGIN_COMMIT_OVERRIDE` block:
    [CONTRIBUTING → Squash merges and overrides](.github/CONTRIBUTING.md#squash-merges-and-overrides).

`spec.md` states the definitive rule. Schema `description` text, examples and
the generated `/reference/` pages are informative; see
[What is normative](specifications/README.md#what-is-normative).

## Where things are

```
specifications/   core/, families/<family>/ and the fixture format, released together as
                  one pack
docs/             guides, governance, traceability, and decisions
tools/            non-normative build and check scripts (Bun and TypeScript)
tests/            the one list of checks, and what runs them
taskfiles/        the task fragments Taskfile.yml includes, one per area
.config/          every linter, formatter, and hook configuration, and the tool pins
.github/          contributing, security, CODEOWNERS, and workflows
.repo/            what the repository is and publishes, for the engineering conventions
AGENTS.md         the brief for every coding agent, Claude Code included
published.json    append-only ledger of every release (docs/publication.md#the-ledger)
```

- [Anatomy of a family](specifications/README.md#anatomy): what
  `specifications/families/<family>/` holds
- [Repository conventions](docs/conventions.md): naming for directories,
  modules, `$id`s and case IDs. Field and value naming is
  [ADR 0007](docs/adr/0007-naming-conventions.md)
- [Contributing](.github/CONTRIBUTING.md): making a change, commit types, sign-off
- [Checks](tests/README.md): what each `task check` step proves, and its time
- [Tools](tools/README.md): the scripts, and the build and release tasks
- [Publication](docs/publication.md): releases, the ledger and cache policy
- [Fixture format](specifications/conformance.md), shared by every corpus
- [Governance](docs/governance.md): compatibility, release and binary policy
- [Decision records](docs/adr/README.md)

## Commits

Conventional Commits, DCO-signed:

```sh
git commit -s -m "feat(component): add restartPolicy"
```

Types, scopes, and how a commit reaches a release are covered in
[CONTRIBUTING → Commit messages](.github/CONTRIBUTING.md#commit-messages).
