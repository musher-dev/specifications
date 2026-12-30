# Documentation

Start from the [repository README](../README.md) if you are new. This page lists
the common tasks, then every guide by who it is for.

[Concepts](concepts/README.md) teaches the ideas: what a family and a kind are, what
a version promises, how a specification is written and how to implement one. It
begins with one small document and needs no earlier reading.

## I want to…

| I want to… | Start at |
|---|---|
| understand families, kinds and versions | [Concepts](concepts/README.md) |
| validate a document, or bind a schema in my editor | [Using the schemas](using-schemas.md) |
| implement a parser or validator | [Implementing a family](../specifications/README.md#implementing), then the [fixture format](../specifications/conformance.md) |
| look up a rule by its requirement ID | [Requirement traceability](traceability.md) |
| know whether a version is released | [Draft or released](publication.md#draft-or-released) |
| know what counts as a breaking change | [Compatibility review](governance.md#compatibility-review) |
| change a specification | [Contributing](../.github/CONTRIBUTING.md) |
| understand why something was decided | [Architecture decision records](adr/README.md) |
| report a vulnerability | [Security policy](../.github/SECURITY.md) |

## Consumers: validating documents

- [Using the schemas](using-schemas.md): which URL to use, editor binding,
  pinning, offline use, and verifying what you downloaded.
- [Draft or released](publication.md#draft-or-released): whether a version you
  are reading has been released.

## Implementers: building a parser or validator

- [Specifications](../specifications/README.md): the families, how they relate,
  and [what is normative](../specifications/README.md#what-is-normative).
- [Implementing a family](../specifications/README.md#implementing): the reading
  order and the corpora a conformance claim covers.
- [Conformance suite](../specifications/conformance.md): the fixture format every
  corpus follows, and the validation scopes an implementation claims.
  Normative, unlike the guides on this page.
- [Requirement traceability](traceability.md): every requirement ID, its clause,
  and its cases. Generated.
- [Terminology](terminology.md): the glossary of the document vocabulary, with
  each term's definition, the identifiers that spell it and the words to avoid.
  Generated from `terminology.yaml`.

## Contributors: changing a specification

- [Contributing](../.github/CONTRIBUTING.md): environment, making a change,
  commit messages, and sign-off.
- [Repository conventions](conventions.md): how repository artifacts are named.
- [Checks](../tests/README.md): what each `task check` step proves, and how to
  add one.
- [Tools](../tools/README.md): the scripts behind the checks, the build and the
  releases, and how they are organized.
- [ADR 0007](adr/0007-naming-conventions.md): how fields and values are named.
- [Compatibility review](governance.md#compatibility-review): what counts as
  a breaking change.

## Maintainers: releasing and operating

- [Publication](publication.md): from tag to release assets to the site, cache
  policy, and the ledger.
- [Governance](governance.md): roles, decision process, and release policy.
- [Tool configuration](../.config/README.md): where every linter, formatter and
  hook config lives.
- [Security policy](../.github/SECURITY.md): reporting a vulnerability and
  verifying a release.

## Decisions

- [Architecture decision records](adr/README.md): why the repository and the
  specifications are the way they are. It starts with
  [what holds today, by topic](adr/README.md#in-force), then indexes every
  record with what supersedes or refines it.
