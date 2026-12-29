# Computer template specification

A computer template says what the computers agents work on are built from: an
image named by its digest or a `devcontainer.json`, for which CPU architectures,
and how much compute they need. It is a file. A computer is a machine made from
it, and changing the file changes no machine that is running.

A template holds no credential, no price, no compute profile, no provider and no
region.

A computer template is an [item document](../core/v2/spec.md#item-directory),
`computer-template.yaml`, at the root of the item that holds it and any
`devcontainer.json` it names.

## Versions

| Major | Specification | Examples | Released? |
|---|---|---|---|
| `v2` | [`v2/spec.md`](v2/spec.md) | [`v2/examples/`](v2/examples/) | Released from [`2.0.0`](https://github.com/musher-dev/specifications/releases/tag/computer-template%2Fv2.0.0). Every release is in [`published.json`](../../published.json) ([how to tell](../../docs/publication.md#draft-or-released)) |

The family starts at v2 and has no v1: documents declare `specVersion: v2`, as
every other family's do
([ADR 0085](../../docs/adr/0085-a-computer-template-is-a-document-family.md) §2).

## Start here

1. The [core specification](../core/README.md), which this one applies
2. [§1.2 A template is not a computer](v2/spec.md#template-and-computer)
3. [§5 Source](v2/spec.md#source)
4. [§7 Compute](v2/spec.md#compute), and who decides a computer's size
5. [§11 Security considerations](v2/spec.md#security)

An implementation implements every section of this specification and of each
specification it builds on, together with the external specifications they
cite. The list above is where to begin, not what to implement.

## Builds on

Core v2 and component v2 (the grammar of an image reference and the shape of
`compute`). The authoritative list is the "Normative dependencies" table in
[§2](v2/spec.md#envelope).

## Requirement IDs

| Prefix | Covers | Section |
|---|---|---|
| `COMPUTER-ID` | `metadata` holds the slug and nothing else | [§3](v2/spec.md#identity) |
| `COMPUTER-TEXT` | The name and the description | [§4](v2/spec.md#details) |
| `COMPUTER-SRC` | One source, and an image's digest | [§5](v2/spec.md#source) |
| `COMPUTER-DEV` | Where the `devcontainer.json` is, and that validation does not judge it | [§5.2](v2/spec.md#dev-container) |
| `COMPUTER-ARCH` | The CPU architectures | [§6](v2/spec.md#cpu-architectures) |
| `COMPUTER-COMPUTE` | The size suggested | [§7](v2/spec.md#compute) |
| `COMPUTER-SEC` | No credential in a template | [§11](v2/spec.md#security) |

Every ID, the clause stating it, and the cases pinning it:
[computer-template/v2 in docs/traceability.md](../../docs/traceability.md#computer-templatev2).

## Schema

| | URL |
|---|---|
| Major-version alias | `https://specifications.musher.dev/computer-template/v2/computer-template.schema.json` |
| Exact release | `https://specifications.musher.dev/computer-template/v2.<MINOR>.<PATCH>/computer-template.schema.json` |

Which one to use, and how to bind it, is in
[Using the schemas](../../docs/using-schemas.md). The schema is authored in
[`v2/schemas/src/`](v2/schemas/src/) and built with `task bundle`.
