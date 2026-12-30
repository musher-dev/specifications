# Listing specification

A listing document presents one catalog item in the storefront: how it is
shown, categorized, and found. The item is a blueprint item or a component item.
A listing carries presentation only, and is never an input to deployment.

A listing is an [item document](../../core/spec.md#item-directory),
`listing.yaml`, at the root of the catalog item it presents.

## Versions

| Major | Specification | Examples | Released? |
|---|---|---|---|
| `v2` | [`spec.md`](spec.md) | [`examples/`](examples/) | Released from [`2.0.0`](https://github.com/musher-dev/specifications/releases/tag/listing%2Fv2.0.0). Every release is in [`published.json`](../../../published.json) ([how to tell](../../../docs/publication.md#draft-or-released)) |
| `v1` | Retired: v2 supersedes it, and its released bytes stay at their tags | | Released from [`1.0.0`](https://github.com/musher-dev/specifications/releases/tag/listing%2Fv1.0.0) |

What changed from v1, field by field:
[§1.2 Migration from v1](spec.md#migration).

## Start here

1. The [core specification](../../core/README.md), which this one applies
2. [§1.1 Terms](spec.md#terms) and [§2 Document envelope](spec.md#envelope),
   for what this family fixes
3. [§3 Identity](spec.md#identity), and the item root
   [§3.1](spec.md#item-directory) locates
4. [§4 Presentation](spec.md#presentation), including
   [§4.1 The overview Markdown profile](spec.md#overview-markdown)
5. [§5 Media](spec.md#media), [§5.1 Resolution after
   ingest](spec.md#media-resolution) and
   [§7 Diagnostics](spec.md#diagnostics)

An implementation implements every section of this specification and of each
specification it builds on, together with the external specifications they cite.
This one cites [CommonMark 0.31.2](https://spec.commonmark.org/0.31.2/), for the
overview Markdown profile in §4.1, [RFC
3986](https://www.rfc-editor.org/rfc/rfc3986), the
[SPDX License List](https://spdx.org/licenses/) for `license`, and the PNG,
JPEG and WebP header layouts for media dimensions. The list above is where to
begin, not what to implement.

## Builds on

Core v2. The authoritative list is the "Normative dependencies" table in
[§2](spec.md#envelope).

## Requirement IDs

| Prefix | Covers | Section |
|---|---|---|
| `LIST-ITEM` | Agreement between the listing and the item holding it | [§3](spec.md#identity) |
| `LIST-PRES` | A listing only presents, and its display name and summary | [§1](spec.md#scope), [§4](spec.md#presentation) |
| `LIST-URL` | The URL fields | [§4](spec.md#presentation) |
| `LIST-TAG` | Tags | [§4](spec.md#presentation) |
| `LIST-LICENSE` | The licence expression and its SPDX membership | [§4](spec.md#presentation) |
| `LIST-MD` | The overview Markdown profile | [§4.1](spec.md#overview-markdown) |
| `LIST-AGENT` | The parts of an agent a listing claims | [§4.3](spec.md#agent-parts) |
| `LIST-FAQ` | Questions and their answers | [§4.4](spec.md#questions-and-alternatives) |
| `LIST-ALT` | Alternatives, and whether a named listing is in the catalog | [§4.4](spec.md#questions-and-alternatives) |
| `LIST-MEDIA` | Media files: paths, existence, containment, size, dimensions, and how a consumer serves them | [§5](spec.md#media), [§5.1](spec.md#media-resolution) |
| `LIST-SEC` | How a storefront treats `license` and `tags` | [§10](spec.md#security) |

Every ID, the clause stating it, and the cases pinning it:
[listing/v2 in docs/traceability.md](../../../docs/traceability.md#listingv2).

## Schema

| | URL |
|---|---|
| Major-version alias | `https://specifications.musher.dev/listing/v2/listing.schema.json` |
| Exact release | `https://specifications.musher.dev/listing/v2.<MINOR>.<PATCH>/listing.schema.json` |

Which one to use, and how to bind it, is in
[Using the schemas](../../../docs/using-schemas.md). The schema is authored in
[`schemas/`](schemas/) and built with `task bundle`.
