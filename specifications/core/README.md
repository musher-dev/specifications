# Core specification

The Musher Document Core Specification states the rules every Musher document
family shares: the document envelope, version compatibility, the
[catalog item](spec.md#item-directory),
the identifier grammars more than one family uses, the validation phases and
scopes, the YAML profile, the shared diagnostic codes, and what a conformance
claim covers.

Core **defines no kind** and **ships no document schema**: every
[family](../README.md#families) applies it, as
[How the families relate](../README.md#how-the-families-relate) explains. Its
own executable form is a parser-phase conformance corpus. From 2.1.0 a
release also delivers data interfaces: [`registry/`](registry/), the
requirement IDs, diagnostic codes, ordered lists and term records as JSON, and
[`interfaces/`](interfaces/), the schemas of the validation result and
of the registries
([ADR 0043](../../docs/adr/0043-registries-are-released-data-interfaces.md)).

## Versions

| Major | Specification | Corpus | Released? |
|---|---|---|---|
| `v2` | [`spec.md`](spec.md) | [`conformance/`](conformance/) | Released from [`2.0.0`](https://github.com/musher-dev/specifications/releases/tag/core%2Fv2.0.0). Every release is in [`published.json`](../../published.json) ([how to tell](../../docs/publication.md#draft-or-released)) |
| `v1` | Retired. Its released bytes are kept in its tagged release archives and recorded in [`published.json`](../../published.json) | Retired | Released from [`1.0.0`](https://github.com/musher-dev/specifications/releases/tag/core%2Fv1.0.0); superseded by v2 |

v1 is a retired major version: it is tagged and recorded, but is not
on the main branch and receives no further release. v2 supersedes it, and
[§1.4 Migration from v1](spec.md#migration) lists every name core v2 changed.

Core is released in one pack with the families, tagged
`v<MAJOR>.<MINOR>.<PATCH>`. Before the first pack it had releases of its own,
tagged `core/v<MAJOR>.<MINOR>.<PATCH>` ([§9](spec.md#packs)).

## Start here

1. [§1 Scope](spec.md#scope), [§1.1 What a family fixes](spec.md#family-fixes)
   and [§1.3 Terms](spec.md#terms)
2. [§2 Document envelope](spec.md#envelope)
3. [§4 Items](spec.md#items)
4. [§6 Validation phases](spec.md#validation-phases), including
   [§6.1 Validation scope](spec.md#validation-scope) and
   [§6.2 The Musher YAML profile](spec.md#yaml-profile)
5. [§7 Diagnostics](spec.md#diagnostics) and
   [§8 Conformance](spec.md#conformance)

An implementation implements every section of this specification, together with
the external specifications it cites: [YAML
1.2.2](https://yaml.org/spec/1.2.2/), for the YAML profile in §6.2. The list
above is where to begin, not what to implement.

## Builds on

Nothing. Core is the base: every [family](../README.md#families)
applies core v2 and says so in its own §2.

## Requirement IDs

| Prefix | Covers | Section |
|---|---|---|
| `CORE-ENV` | The document envelope | [§2](spec.md#envelope) |
| `CORE-COMPAT` | Which schema release a major version is validated against | [§3](spec.md#compatibility) |
| `CORE-ITEM` | The YAML files of an item, and item identity | [§4.1](spec.md#item-directory), [§4.2](spec.md#item-identity) |
| `CORE-PLACEHOLDER` | The placeholder grammar and its reserved namespaces | [§5.2](spec.md#placeholder-grammar) |
| `CORE-PHASE` | The order of the validation phases, and that none before `admission` uses the network | [§6](spec.md#validation-phases) |
| `CORE-ADMISSION` | Completing every obligation of a publication or deployment scope | [§6.1](spec.md#validation-scope) |
| `CORE-YAML` | The Musher YAML profile | [§6.2](spec.md#yaml-profile) |
| `CORE-FORMAT` | The `format` keyword decides nothing | [§6.3](spec.md#format-policy) |
| `CORE-STAGE` | The resolution stage a diagnostic names, and the order of the stages | [§6.4](spec.md#resolution-stages) |
| `CORE-DIAG` | Where a cross-document diagnostic anchors, and what no message holds | [§7](spec.md#diagnostics) |
| `CORE-SEC` | Tags and host types, and verifying a schema that was fetched | [§11](spec.md#security) |

Every ID, the clause stating it, and the cases pinning it:
[core/v2 in docs/traceability.md](../../docs/traceability.md#corev2).
