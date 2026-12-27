# ADR 0081: `tests/` holds the checks, and one list of them

- **Status:** Accepted
- **Date:** 2026-12-27
- **Refines:** [ADR 0024](0024-the-repository-root-holds-only-what-must-be-there.md) §1, one more root entry

## Context

This repository runs 26 checks on every change. Nothing says in one place what
they are:

- Three hand-kept lists name them: `check` in `Taskfile.yml`, `ci:lint` and
  `ci:test` in `taskfiles/ci.Taskfile.yml`, and `contracts:check` and
  `contracts:breaking` in `taskfiles/contracts.Taskfile.yml`. A comment asks
  that each check in the second and third also be in the first. No check holds
  them to it, and `check:docs` is in two of them, so it runs twice.
- Their code sits in four folders of `tools/src/`, beside the code that builds
  bundles, renders the site and publishes releases. A reader cannot tell a gate
  from a library.
- Their cost is invisible. They run in parallel inside one workflow step, so a
  timing report sees one block of 63 to 92 seconds. `check:compat` was 51 of
  them, and grew with every release, before anyone measured it by hand.

## Decision

### 1. `tests/` is a root entry

```text
tests/
  README.md         every check, generated from checks.ts
  checks.ts         the list
  run.ts            the runner
  specifications/   checks that read the specifications
  repository/       checks that read the repository around them
```

It is at the root because it judges `specifications/`, `docs/` and `tools/`
alike, and because it is where seven other Musher repositories keep theirs. It
is `tests/`, not `test/`, for the same reason. The engineering conventions
reserve the name for a product directory (REPO-18), which this repository does
not have ([ADR 0036](0036-the-repository-adopts-the-engineering-conventions.md)
§2), so `.repo/conventions.toml` lists it under `[layout.root_exceptions]` with
that reason.

### 2. `tests/checks.ts` is the one list

It has one entry for each check: the task that runs it, what it proves, its
group, and when it runs. Each check is in exactly one group.

`task check` and every aggregate a workflow calls run `tests/run.ts` with a
group, or with all of them, and name no check themselves. The names a caller
uses do not change: `task check:<name>` still runs one check, and
`contracts:check` and `contracts:breaking` stay, because the conventions look
for them (IFACE-11). The command a check runs stays in
`taskfiles/check.Taskfile.yml`.

A test fails when a `check:` task is missing from the list, or the list names a
task that does not exist.

### 3. The runner says what each check cost

`tests/run.ts` prints each check's result and time, slowest first. In a workflow
it also writes that table to the step summary and leaves the same figures as a
JSON record. Uploading the record never decides a verdict.

### 4. What goes where

- **A check's entry point is in `tests/`.** Code that only a check uses goes
  with it.
- **Code that anything else imports stays in `tools/src/`.** Validation,
  schema reading and the term records are used by the site, the registries and
  the release as well.
- **A check the release also runs stays in `tools/src/publication/`.** These are
  `check:published`, `check:published:online`, `check:ledger` and
  `check:editions`. A release is built by its own tag's `tools/`, so the code it
  needs stays there. The list still names them.
- **A unit test stays beside the code it covers.**

`tests/` imports only Bun and Node built-ins, its own files and `tools/src/`.
`tools/src/` never imports `tests/`. npm packages are installed in `tools/`, so
a check that needs one reaches it through `tools/src/`. `layout.test.ts` holds
both rules.

## Alternatives considered

**Move only the list.** It would give one list and leave the checks scattered,
so the folder named for them would not hold them.

**Move the unit tests too.** One home for everything called a test, but 65 files
would sit away from the code they cover, and a unit test and a gate over the
specifications answer different questions.

**Put the command in the list as well, and drop the tasks.** One file fewer to
read. It would also take the checks out of `task --list`, which is where a
contributor looks, and out of the interface every Musher repository shares.

**Put `tests/` inside `tools/`.** No new root entry. But `tools/` is the
non-normative tooling, and the checks are what a contributor to
`specifications/` meets first.

## Consequences

- Adding a check is one task and one entry. Forgetting the entry fails the suite.
- Links from accepted ADRs to a file that moves are retargeted, under
  [ADR 0021](0021-repository-organized-around-the-family-version.md) §4.
- The formatter, type checker and spell checker cover `tests/` as they cover
  `tools/`.
- `tests/` is not a CODEOWNERS path
  ([ADR 0015](0015-selective-code-owner-review.md)): it is not one of the
  organization's common critical paths, and neither was the code it takes in.
- No release is affected. Nothing under `tests/` is in a release package.
