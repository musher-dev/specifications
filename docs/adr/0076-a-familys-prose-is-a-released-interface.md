# ADR 0076: A family's prose is a released interface

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refines:** [ADR 0043](0043-registries-are-released-data-interfaces.md) §7, what `check:compat:registry` compares
- **Relies on:** [ADR 0023](0023-published-bytes-are-immutable-release-assets.md), immutable release assets

## Context

Every release archive carries the family's `spec.md`, but its release record
named only the schema, the registries and the protocols. A consumer that
vendors by interface could not take the prose, so the product documentation,
which renders it, copied `spec.md` from a clone of the release tag
([#287](https://github.com/musher-dev/specifications/issues/287)).

The prose could not be declared before now. The engineering conventions had no
interface format for Markdown, and declaring it as `data` would have misstated
it. Release 0.11.0 adds `document`: Markdown that is the normative text of a
specification.

## Decision

### 1. Each family declares `<family>-prose`

`.repo/outputs.toml` declares one `document` interface for each family, core
included, delivered by the family's release archive. It covers `spec.md` and,
for a kind family, `examples/`. An example illustrates the text and carries no
promise of its own, so it needs no interface of its own.

### 2. The prose is `gated`, and a reviewer classifies its changes

A text has no structure a tool can compare. `check:compat:registry` fails when a
file the newest release delivered is gone from the working tree. The registries
already hold every requirement ID and diagnostic code to its last release. What
a requirement's wording demands stays with the reviewer, under the rules for
[breaking changes](../governance.md) this repository already keeps.

### 3. It starts with each family's next release

A published archive never changes, so releases before this decision keep the
record they have. The declaration cuts no release by itself.

## Alternatives considered

**A second interface for `examples/`.** Rejected: it would promise something an
example does not, and a consumer that renders the prose wants both.

**Leave the prose out, and let consumers read the tag.** Rejected: a copy taken
from a clone has no recorded hash, so nothing checks it offline.

## Consequences

- A consumer vendors the prose as it does the schema, and checks its copy
  against `release.json`.
- Renaming or deleting a released example fails `check:compat:registry` within
  its major version.
- The archive's `spec.md` is staged before its release record, which lists it.
