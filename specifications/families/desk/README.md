# Desk specification

A desk document describes one desk: a standing, team-sized area of work an
organization hands to agents. It says who the desk is, the positions it has, its
charter in parts with the mission first, the kinds of work it takes, each with one intake and
one result, and what any agent that staffs it must be able to reach. It names
no agent, and carries no sponsor, no readiness, no confirmation and no state
the platform keeps.

The specification also defines the desk's worklist: the live list of the work
done there, which agents write and exchange. It is an interface, not part of the
document ([§13](spec.md#worklist)).

A desk document is an [item document](../../core/spec.md#item-directory),
`desk.yaml`, at the root of the item that holds it and its media.

## Versions

| Major | Specification | Examples | Released? |
|---|---|---|---|
| `v2` | [`spec.md`](spec.md) | [`examples/`](examples/) | Released from [`2.0.0`](https://github.com/musher-dev/specifications/releases/tag/desk%2Fv2.0.0). Every release is in [`published.json`](../../../published.json) ([how to tell](../../../docs/publication.md#draft-or-released)) |

The family starts at v2 and has no v1: documents declare `specVersion: v2`, as
every other family's do
([ADR 0072](../../../docs/adr/0072-a-desk-is-a-document-family.md) §6).

## Start here

1. The [core specification](../../core/README.md), which this one applies
2. [§1.1 Terms](spec.md#terms) and
   [§1.2 What the document leaves to the platform](spec.md#platform-state)
3. [§2 Document envelope](spec.md#envelope), for what this family fixes and
   the families it applies
4. [§5 Charter](spec.md#charter) and
   [§5.1 The charter written out](spec.md#written-out), the text an agent is
   handed
5. [§6 Kinds of work](spec.md#kinds-of-work) and
   [§7 Access requirements](spec.md#access-requirements)
6. [§8 Readiness](spec.md#readiness) and
   [§12 Security considerations](spec.md#security)
7. [§13 The worklist](spec.md#worklist), its schema
   [`interfaces/desk-work.schema.json`](interfaces/desk-work.schema.json) and
   its [cases](../../conformance.md#worklist-cases), to keep or show the work
   at a desk

An implementation implements every section of this specification and of each
specification it builds on, together with the external specifications they
cite. A program that only validates desk documents leaves out §13. The list
above is where to begin, not what to implement.

## Builds on

Core v2, listing v2 (the overview Markdown profile and the media rules) and
agent v2 (the charter's bound, and the grammars of a system and a permission
name). The authoritative list is the "Normative dependencies" table in
[§2](spec.md#envelope).

## Requirement IDs

| Prefix | Covers | Section |
|---|---|---|
| `DESK-DETAILS` | The name and the purpose | [§4](spec.md#details) |
| `DESK-POSITION` | The keys and the count of positions, and that each holds a title alone | [§4.1](spec.md#positions) |
| `DESK-CHARTER` | The charter written out fits the agent charter's bound | [§5.1](spec.md#written-out) |
| `DESK-CHANNEL` | How many channels a desk names, what each states, how it is used and who may instruct there | [§5.2](spec.md#channels) |
| `DESK-HANDBOOK` | How many places a handbook names, and what each entry states | [§5.3](spec.md#handbook) |
| `DESK-ITEM` | What a work item holds, and the changes it admits | [§13.2](spec.md#work-actions) |
| `DESK-LIST` | The worklist's order, and how a change to it is accepted or refused | [§13.3](spec.md#worklist-order) |
| `DESK-WORK` | The keys and the count of kinds of work | [§6](spec.md#kinds-of-work) |
| `DESK-ACCESS` | One requirement per system and resource, and what it asks first about and holds at most | [§7](spec.md#access-requirements) |
| `DESK-SEC` | An access requirement is not authorization | [§12](spec.md#security) |

Every ID, the clause stating it, and the cases pinning it:
[desk/v2 in docs/traceability.md](../../../docs/traceability.md#deskv2).

## Schema

| | URL |
|---|---|
| Major-version alias | `https://specifications.musher.dev/desk/v2/desk.schema.json` |
| Exact release | `https://specifications.musher.dev/releases/v<X.Y.Z>/desk/desk.schema.json` |

Which one to use, and how to bind it, is in
[Using the schemas](../../../docs/using-schemas.md). The schema is authored in
[`schemas/`](schemas/) and built with `task bundle`.
