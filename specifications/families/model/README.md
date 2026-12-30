# Model specification

A model document says what one AI model is: who made it, what it takes in and gives
out, how much it accepts, what it is good for and on what terms. When the model's
files are public, it also says how to run it. People often call the page it fills a
model card.

It holds only what is true wherever the model runs. It has no price, no provider, no
credential, and nothing about whether the model is on offer.

A model document is an [item document](../../core/spec.md#item-directory),
`model.yaml`, at the root of an item of its own.

## Versions

| Major | Specification | Examples | Released? |
|---|---|---|---|
| `v2` | [`spec.md`](spec.md) | [`examples/`](examples/) | Released from [`2.0.0`](https://github.com/musher-dev/specifications/releases/tag/model%2Fv2.0.0). Every release is in [`published.json`](../../../published.json) ([how to tell](../../../docs/publication.md#draft-or-released)) |

The family starts at v2 and has no v1: documents declare `specVersion: v2`, as
every other family's do
([ADR 0090](../../../docs/adr/0090-a-model-is-a-document-family.md) §2).

## Start here

1. The [core specification](../../core/README.md), which this one applies
2. [§1.2 Only what is true wherever the model runs](spec.md#true-everywhere)
3. [§5 Type](spec.md#type), which decides the fields a document has
4. [§7 Limits](spec.md#limits), and why a deployment's figure is somewhere else
5. [§11 Model engines](spec.md#engines), for a model whose files are public
6. [§12 The same facts in other formats](spec.md#other-formats), to draft a document
   from a record somebody else keeps

An implementation implements every section of this specification and of each
specification it builds on, together with the external specifications they
cite. The list above is where to begin, not what to implement.

## Builds on

Core v2 and listing v2 (the grammars of a licence and of a URL). The authoritative
list is the "Normative dependencies" table in [§2](spec.md#envelope).

## Requirement IDs

| Prefix | Covers | Section |
|---|---|---|
| `MODEL-ID` | The slug, and the name a request gives | [§3](spec.md#identity) |
| `MODEL-TEXT` | The name, the author and the summary | [§4](spec.md#details) |
| `MODEL-DATE` | The release date and the knowledge cutoff | [§4](spec.md#details) |
| `MODEL-TYPE` | The two types, and the fields each has | [§5](spec.md#type) |
| `MODEL-MODALITY` | What the model takes in and gives out | [§6](spec.md#modalities) |
| `MODEL-CAP` | Tool calls and reasoning | [§6.1](spec.md#capabilities) |
| `MODEL-LIMIT` | Tokens, vector length and size | [§7](spec.md#limits) |
| `MODEL-USE` | Intended uses, uses out of scope and limitations | [§8](spec.md#uses) |
| `MODEL-URL` | Links to the maker's pages | [§9](spec.md#terms-of-use) |
| `MODEL-LICENSE` | The licence, or the usage policy | [§9](spec.md#terms-of-use) |
| `MODEL-WEIGHTS` | The files, pinned to a commit | [§10](spec.md#weights) |
| `MODEL-ENGINE` | What each engine served them with | [§11](spec.md#engines) |
| `MODEL-SEC` | No credential in a model document | [§16](spec.md#security) |

Every ID, the clause stating it, and the cases pinning it:
[model/v2 in docs/traceability.md](../../../docs/traceability.md#modelv2).

## Schema

| | URL |
|---|---|
| Major-version alias | `https://specifications.musher.dev/model/v2/model.schema.json` |
| Exact release | `https://specifications.musher.dev/model/v2.<MINOR>.<PATCH>/model.schema.json` |

Which one to use, and how to bind it, is in
[Using the schemas](../../../docs/using-schemas.md). The schema is authored in
[`schemas/`](schemas/) and built with `task bundle`.
