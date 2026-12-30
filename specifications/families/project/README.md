# Project specification

A project config, `.musher/config.yaml`, marks a directory as a Musher project
and states the project's slug. It may also say where the image built from each
of the project's component documents is pushed. It holds no deployment setting,
no local state, no list of other projects and no secret.

A project config is an [item document](../../core/spec.md#item-directory),
`config.yaml`, in an item root named `.musher`. The project's other documents
and media sit beside it, and carry the slug it states.

## Versions

| Major | Specification | Examples | Released? |
|---|---|---|---|
| `v2` | [`spec.md`](spec.md) | [`examples/`](examples/) | Released from [`2.0.0`](https://github.com/musher-dev/specifications/releases/tag/project%2Fv2.0.0). Every release is in [`published.json`](../../../published.json) ([how to tell](../../../docs/publication.md#draft-or-released)) |

The family starts at v2 and has no v1: documents declare `specVersion: v2`, as
every other family's do
([ADR 0073](../../../docs/adr/0073-a-project-is-a-document-family.md) §3).

## Start here

1. The [core specification](../../core/README.md), which this one applies, and its
   [item name](../../core/spec.md#item-name) above all
2. [§1.1 Terms](spec.md#terms) and
   [§1.2 What the config leaves out](spec.md#left-out)
3. [§3 Identity and location](spec.md#identity)
4. [§4 Images](spec.md#images) and
   [§5 Building from the project directory](spec.md#building)
5. [§9 Security considerations](spec.md#security)

An implementation implements every section of this specification and of each
specification it builds on, together with the external specifications they
cite. The list above is where to begin, not what to implement.

## Builds on

Core v2 and component v2 (the name in an image reference, the build recipe and
its source root). The authoritative list is the "Normative dependencies" table
in [§2](spec.md#envelope).

## Requirement IDs

| Prefix | Covers | Section |
|---|---|---|
| `PROJ-ID` | `metadata` holds the slug and nothing else | [§3](spec.md#identity) |
| `PROJ-LOC` | The config sits in `.musher/` | [§3](spec.md#identity) |
| `PROJ-IMG` | The keys and the values of `images`, and the component documents the keys name | [§4](spec.md#images) |
| `PROJ-BUILD` | The project directory is the source root | [§5](spec.md#building) |
| `PROJ-SEC` | A config permits nothing by being there | [§9](spec.md#security) |

Every ID, the clause stating it, and the cases pinning it:
[project/v2 in docs/traceability.md](../../../docs/traceability.md#projectv2).

## Schema

| | URL |
|---|---|
| Major-version alias | `https://specifications.musher.dev/project/v2/project.schema.json` |
| Exact release | `https://specifications.musher.dev/project/v2.<MINOR>.<PATCH>/project.schema.json` |

Which one to use, and how to bind it, is in
[Using the schemas](../../../docs/using-schemas.md). The schema is authored in
[`schemas/`](schemas/) and built with `task bundle`.
