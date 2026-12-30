# Families and kinds

This repository holds several specifications. Three words say how they fit:
**core**, **family** and **kind**.

## The short version

**The kind is the name on the form. The family is the rulebook for that form.**

- A **family** is the specification of one kind of document: its prose, its
  schema, its examples and its tests.
- A **kind** is what a document writes to say which family it follows, such as
  `kind: BLUEPRINT`.
- **Core** is the rules every family shares.

An organization that uses paper forms has the same three things:

| On paper | Here |
|---|---|
| "How to fill in our forms": use black ink, sign the last page | Core |
| The travel claim, with its guidance notes and a filled-in sample | A family |
| The words "Travel claim" at the top of the page | The kind |
| The travel claim you handed in on Tuesday | A document |

So you never choose both. Every family has exactly one kind, and the kind is how you
get from a document to its family. You talk about the kind when you hold a document,
and about the family when you hold the rules.

Core has no kind, because nobody writes a "core" document. Some pages still call it
"the family with no kind"; [ADR 0091](../adr/0091-the-specifications-release-as-one-pack.md)
§4 ends that.

```mermaid
flowchart LR
    D["Your file<br/>kind: DESK"] -- says it follows --> F["The desk family<br/>spec.md, schema, examples, tests"]
    F -- applies --> C["Core<br/>rules every family shares"]
```

## `kind` and `type`

Inside a document you will also meet `type`. A kind chooses the whole form. A
`type` chooses between a few variants inside one part of it:

```yaml
kind: AGENT        # which family
spec:
  runsOn:
    type: HOSTED   # which variant of this one field
```

A `HOSTED` agent has to name the blueprint it runs on, and an `ELSEWHERE` one must
not. Everything else in the document stays the same.

## How families use each other

A family can apply another family's rules instead of writing them again. A
blueprint deploys components, so the blueprint family applies the component
family. Each `spec.md` lists what it applies in a table in its §2, and the
[map of the families](../../specifications/README.md#how-the-families-relate)
draws it.

On paper: "attach a copy of form B, filled in according to its own notes".

## Where a family tree misleads

"Family" suggests a family tree, with core as the grandparent. It is a good first
picture and wrong in two ways:

- **Only core reaches everyone.** A desk is not a sort of agent, and a listing is not
  a sort of blueprint. Beyond core, a family takes only the rules it names.
- **There is not one parent.** The desk family uses rules from agent, and from
  listing, and from core. Drawn out, that is a web with arrows that never form a
  loop, not a tree.

## What belongs in core

A rule goes in core when it can be stated without naming any kind, when at least
two families need it, and when it will only ever grow
([core §1.2](../../specifications/core/spec.md#core-membership)). The envelope is
core. What a listing's icon looks like is not.

## What is not a family

A **registry** is a list a specification keeps, such as the connection protocols.
An **interface** is a schema for something no person writes, such as the briefing a
running agent is given. Both belong to a family or to core, and neither has a
kind.

When something new deserves a family of its own is in
[Writing a specification](writing-a-specification.md#a-new-family).
