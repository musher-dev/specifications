# ADR 0067: A listing says which parts of an agent it provides

- **Status:** Accepted
- **Date:** 2026-12-11
- **Relies on:** [ADR 0003](0003-controlled-vocabulary-placement.md) §1, a vocabulary this contract fixes is a closed `enum`
- **Relies on:** [ADR 0007](0007-naming-conventions.md) §1, a collection's name is plural
- **Closes:** [#269](https://github.com/musher-dev/specifications/issues/269)

## Context

An agent is assembled from parts: a harness that runs the loop, the model it
reasons with, the memory it keeps, the tools it calls and the computer it acts
on. The `agent` family names those five parts in its `parts` section, and a
surface that offers a harness's parts for choosing has to find, in the catalog,
the items that can fill each one
([pelorus#762](https://github.com/musher-dev/pelorus/issues/762),
[catalog#108](https://github.com/musher-dev/catalog/issues/108)).

Nothing in a listing says so. `category: AGENTS` holds agent harnesses
(OpenClaw, Hermes Agent) beside builders that assemble agents (Langflow,
Flowise), and the parts a harness uses sit on other shelves: a computer such as
`aio-sandbox` under `DEVELOPER_TOOLS`, memory such as `hindsight` or `graphiti`
under `DATABASES`. Tags are an open vocabulary and are spelled three ways
(`agents`, `ai-agents`, `agent-memory`). Every surface that lists agents keeps
its own list of slugs, and the lists disagree.

`category` cannot carry it. A category answers "what am I looking for" and a
listing has one: memory for an agent is still a database to a buyer browsing
databases, and moving it to an agent shelf would empty the shelf a different
buyer browses. What is missing is a second, independent classification.

## Decision

### 1. `spec.agentParts`, a list

A listing MAY carry `spec.agentParts`, the parts of an agent the item can be
chosen as. It is a list of one to four values, none repeated
([`LIST-AGENT-001`](../../specifications/families/listing/spec.md#LIST-AGENT-001),
`structural`, `ERR_INVALID_VALUE`).

**A list, not one value.** One item can fill more than one part:
`aio-sandbox` is a computer an agent acts on and a set of tools it calls through
MCP. With a single value its author would pick one, and a surface choosing tools
would never find it. The choice is also the irreversible one.
[Governance](../governance.md#compatibility-review) makes a change that rejects
a valid document breaking, so a single value can become a list only in a new
major, or by a second field holding the same fact. A list of one says
everything a single value says.

**The name is plural** because the value is a collection
([ADR 0007](0007-naming-conventions.md) §1). It names the agent's parts rather
than a role the item plays, because a part is the noun the `agent` family's
`parts` section uses, and one vocabulary is shared by the document that
assembles an agent and the listing that offers a piece of one.

### 2. Four values: `HARNESS`, `COMPUTER`, `MEMORY`, `TOOLS`

The values are the `agent` family's part names in `UPPER_SNAKE_CASE`, a closed
`enum` in the schema: placement one of
[ADR 0003](0003-controlled-vocabulary-placement.md) §1, because this repository
decides membership.

| Value | The item is chosen as |
|---|---|
| `HARNESS` | The process that runs an agent's loop: it takes the request, calls the model and the tools, and keeps going until the work is done. |
| `COMPUTER` | A machine or sandbox an agent acts on: a shell, a file system, a browser. |
| `MEMORY` | A store an agent writes to and recalls from across runs. |
| `TOOLS` | Capabilities an agent calls, such as an MCP server. |

**`MODEL` is left out.** An agent reaches its model through a connection
([ADR 0045](0045-connection-protocols-are-a-registry.md)), which the
deployment supplies from a provider the organization holds or from a node that
provides one. A catalog item is not what fills the part, so a listing marked
`MODEL` would make a promise no surface keeps: choosing it would deploy a
server, not connect a model. Inference servers already have a shelf,
`category: MODELS`. Adding `MODEL` later is a minor release, and removing it
would be a new major, so leaving it out is the reversible choice.

### 3. Without the field, a listing is not an agent part

A listing that omits `agentParts` makes no claim, and a surface treats it as
filling no part. Every listing written before this field keeps its meaning,
which is what makes the field compatible
([governance](../governance.md#compatibility-review): an optional field is
compatible when leaving it out changes nothing). No default is inferred from
`category`, tags or the item's components.

**A builder gets no mark.** Langflow and Flowise assemble agents; neither is a
part a harness uses. They stay on the `AGENTS` shelf and carry no
`agentParts`. A harness is marked `HARNESS` whatever it ships with: one that
bundles a computer it cannot be separated from is still chosen as a harness,
and lists `COMPUTER` too only when the computer can be chosen on its own.

### 4. Independent of `category`

No rule ties a part to a category. A harness is usually on the `AGENTS` shelf
and memory on `DATABASES`, but `agentParts` is the listing's answer to "which
part of an agent can this be", and `category` to "which shelf does a buyer find
it on". A cross-field rule would turn every future category into a decision
about agents.

### 5. It classifies a listing, and adds nothing to a blueprint

[ADR 0019](0019-external-component-node.md), in its alternatives, declined a
typed hole: a component declaring what it needs and a blueprint or an installer
filling it at install time. This decision does not reopen that. `agentParts`
is on the listing, which is presentation only and never an input to deployment
([listing §1](../../specifications/families/listing/spec.md#scope)). It says what a
catalog item can be chosen as; it does not let a document leave a part unbound,
and nothing deploys differently because of it.

Whether a harness should declare which parts it accepts
([catalog#109](https://github.com/musher-dev/catalog/issues/109)) is a
compatibility question about a component and is not decided here.

### 6. Adding a part needs an ADR

Each value makes a claim a surface acts on: it decides which items are offered
when a part is chosen. That is the shape
[governance](../governance.md#changing-a-controlled-vocabulary) gives
`lifecycleStage`, not the open taxonomy of `category`, so a new value needs an
accepted ADR, and follows a part the `agent` family has admitted.

## Consequences

- A surface finds harnesses, computers, memory and tools by one field instead
  of a slug list, and an item that fills two parts is found under both.
- The catalog can mark its items: OpenClaw and Hermes Agent as `HARNESS`,
  `aio-sandbox` as `COMPUTER` and `TOOLS`, `hindsight` and `graphiti` as
  `MEMORY`. Langflow and Flowise stay unmarked.
- The field is an author's claim, as `category` is. Nothing checks that an item
  marked `MEMORY` stores anything; curation of the catalog is where that is
  decided.
- A minor release of the listing family.

## Alternatives considered

**One value, `agentPart`.** The issue's working name. Declined on §1: one item
can fill two parts, and a single value cannot become a list inside v2.

**New categories, such as `AGENT_MEMORY`.** Declined: each would split an
existing shelf, which the category admission test rejects, and a listing still
has only one category, so an item filling two parts could sit on one shelf.

**A tag convention.** Declined: tags are open and unchecked, which is how the
three spellings in the Context arose. A surface acting on the value needs a
closed set.

**Including `MODEL`.** Declined on §2.
