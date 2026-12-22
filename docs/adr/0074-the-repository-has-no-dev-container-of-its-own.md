# ADR 0074: The repository has no dev container of its own

- **Status:** Accepted
- **Date:** 2026-12-22
- **Supersedes:** [ADR 0024](0024-the-repository-root-holds-only-what-must-be-there.md) §2, where editor whitespace is stated
- **Refines:** [ADR 0024](0024-the-repository-root-holds-only-what-must-be-there.md) §1, one root entry fewer
- **Refines:** [ADR 0036](0036-the-repository-adopts-the-engineering-conventions.md) §3, what installs from the mise configuration
- **Refines:** [ADR 0016](0016-dependency-update-policy.md), one ecosystem fewer

## Context

`.devcontainer/` built an environment for this repository alone: a base image,
Features, a lockfile and the scripts that set it up. Musher now keeps one
development environment for all its repositories, and each repository is
removing its own copy. The shared one reads each repository's
`.config/mise/config.toml`, so it runs the versions pinned here.

Since [ADR 0036](0036-the-repository-adopts-the-engineering-conventions.md) §3
put every CLI in that file, the container added little to a checkout. It
installed what `mise install --locked` installs, plus ShellCheck, whose only
subjects were the container's own scripts. Keeping it cost the slowest job in
CI, a Dependabot ecosystem, and three versions stated twice.

The shared environment is private to the organization. This repository is
public, so whatever replaces the container must work for a contributor who
cannot open it.

## Decision

### 1. `.devcontainer/` is removed

With it goes everything that served only it:

- the `detect` and `devcontainer` jobs in `validate.yml`, and the step that
  accepted a planned skip of the second. `Validate / Required` keeps its name
  and every other check;
- Dependabot's `devcontainers` ecosystem;
- the `devcontainer` commit scope;
- `task check:shell`, its pre-commit job, and `task env:check`. The repository
  holds no other shell script;
- the opt-in Codex pin, which only the container's setup installed.

`ROOT_ENTRIES` no longer lists `.devcontainer`, so `task check:config` fails if
one returns.

### 2. mise is the supported environment

`mise install --locked` followed by `task setup` is the whole setup, on any
machine, and [CONTRIBUTING](../../.github/CONTRIBUTING.md#development-environment)
documents that path and no other. It is what CI runs, so it is tested on every
change.

### 3. Editor whitespace is not stated here

`devcontainer.json` held the one statement. No `.editorconfig` replaces it. The
gates that ADR 0024 §2 relied on still hold: `.gitattributes` normalizes line
endings, markdownlint fails trailing spaces and a missing final newline, and
Biome formats `tools/`.

## Alternatives considered

**Keep a thin `devcontainer.json` for outside contributors.** It would give
them one-click setup. Rejected: it is a second environment to build, pin and
test, for a setup that is two commands.

**Reference the shared environment from here.** Rejected: a public repository
would point at something its contributors cannot open.

**Restore `.editorconfig`.** Rejected for ADR 0024's reason: it is a hint only
some editors honour, beside gates that already fail.

## Consequences

- A contributor without mise installs it first. Windows needs WSL.
- An editor checks an example document against the published schema its first
  line names, no longer against the bundle built from the working tree. An author
  changing a schema runs `task check:examples`, or binds `dist/` with the
  `yaml.schemas` setting of their own editor.
- A shell script added later arrives with no linter, and its pull request
  brings one.
- `.config/security/gitleaks.toml` still allows `devcontainer-lock.json` and
  the Codex lock directory, because the secret scan reads the whole history.
