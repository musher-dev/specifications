# ADR 0072: A desk is a document family

- **Status:** Proposed
- **Date:** 2026-12-19
- **Relies on:** [ADR 0005](0005-platform-divergence-reconciliation.md) §1, the pre-publication window
- **Relies on:** [ADR 0022](0022-the-musher-document-core-specification.md) §4, a family fixes what core leaves to it
- **Relies on:** [ADR 0065](0065-an-agent-is-a-document-family.md) §3, §8, the document line and starting at v2
- **Relies on:** [ADR 0068](0068-an-agent-document-requests-and-the-platform-grants.md) §2, requests and grants

## Context

Organizations now run agents on several platforms, and Musher runs five of its
own, each heading a function: Product Engineering, SRE, Platform, Growth and
Experiments, and Content and Brand. What each function does is spread over its
agent: the agent document's `charter`, `placement`, `channels` and `access`
([ADR 0065](0065-an-agent-is-a-document-family.md) §5) describe both who the
agent is and the work it is given. Nothing describes the work apart from the
engine that does it, so a second agent pointed at the same work, or a
replacement, needs the description written again.

The platform's domain model now names that description. Its local ADR 0230
(musher-dev/pelorus#1017) makes a **desk** a standing, team-sized area of work
agents staff, and its `DeskRegister` context models one
(musher-dev/pelorus#1024, released in Pelorus 11.1.0): identity, a charter in parts with the mission
first, kinds of work with one intake and one result each, and access
requirements. The model keeps readiness derived and never stored, a sponsor as a
member, and staffing, the record of work, outcomes, desk channels, resources
and a playbook as later decisions
([musher-dev/specifications#321](https://github.com/musher-dev/specifications/issues/321)).
Its decision 7 makes the desk the source of truth for the work: charter,
channels and requested access are authored on the desk, and an agent that
staffs it is handed them in the agent document's existing fields, which it
calls *carried*.

The platform API will hold desks, and a desk should be describable once and
handed to any agent, hosted or brought. That needs a portable document, written
and reviewed in a repository, which the API vendors as it vendors the agent
family. Adding a family is a structural change, so it needs this record first
([governance](../governance.md#decision-process)).

## Decision

### 1. What a desk is

**A desk is a standing, team-sized area of work an organization hands to
agents.** It says what comes in, what goes out, its charter and what any agent
that staffs it must be able to reach. It is kept whether or not an agent staffs
it, and it stays the same desk when the agent that staffs it changes. It is the
agent placement's `function` made a thing of its own.

An agent **staffs** a desk and a desk is **staffed by** an agent. "Staff" is a
verb, never a noun for agents. A desk is never a seat, an access-control role, a
node, a job, a workflow or a queue.

### 2. A family of its own, not a second kind in agent

The desk is a new family, `desk`, at `specifications/desk/v2`, releasing under
its own tag prefix `desk/` as the bundle `desk-release`. It is not a second
document kind inside the agent family. Three reasons decide it, each from how
this repository versions things:

- **One family is one kind.** Every family's bundle publishes one document
  schema at one `$id`, `kind` names the family a document is validated by
  (`ERR_WRONG_KIND`), and release-please, the catalog, the site and the release
  ledger each treat a family as one release train of one kind. A `DESK` kind
  inside agent would be the first family with two kinds, and every one of those
  would need to learn the exception.
- **Released bytes never narrow.** Agent v2 is released (2.1.1). Anything added
  to it would be frozen against narrowing within agent v2 the moment the next
  agent release is tagged ([governance](../governance.md#compatibility-review)).
  The desk's model is still settling. As a new family it is unreleased until
  `desk/v2.0.0` is tagged, and until then
  [ADR 0005](0005-platform-divergence-reconciliation.md) §1's pre-publication
  window lets it narrow without a new directory, still declared as breaking.
- **The two will move at different times.** The agent document keeps
  `charter`, `channels`, `access` and `placement` as the form an agent is
  handed, and what changes there when staffing is decided is a later decision
  of its own. Kept apart, that change touches the agent family only, and the
  desk family grows by minor releases meanwhile. Inside one family, every desk
  change would ride agent's release train, and any agent major would be the
  desk's too.

The change is additive. No released schema, case or requirement changes, and
no document valid at any release stops validating. The agent family is not
touched: its schema, prose and corpus stay as they are.

### 3. The document holds what is authored; the platform holds what a person confirmed or staffed

[ADR 0065](0065-an-agent-is-a-document-family.md) §3's test sorts every part of
a desk:

| In the document (authored, portable) | On the platform (organization state) |
|---|---|
| Handle, name, purpose, the role it reports to | Id, organization, phase, revision, who opened or closed it |
| Charter, kinds of work | Readiness, and what it lacks |
| Access requirements | Who confirmed them, and when |
| — | Sponsor, a member |
| — | Who staffs it, and whether each agent meets each requirement |

- **The sponsor** is a member of the organization, and a portable document
  carries no person's identifier, as
  [ADR 0065](0065-an-agent-is-a-document-family.md) §3 rules for an agent's
  sponsor. Naming a sponsor by role later is a relaxation.
- **Readiness** is derived and never stored, in the model and here. Two of its
  three inputs, a mission and a kind of work, can be read from a document; the
  third, a person's confirmation of the access requirements, is an act the
  platform keeps. So no document carries readiness, and importing one confirms
  nothing.
- **An access requirement** is a demand of the work, whoever does it. It is
  not an agent's requested access and not a grant
  ([ADR 0068](0068-an-agent-document-requests-and-the-platform-grants.md) §2).
  Whether an agent meets one belongs to its staffing.

### 4. The sections, named as the model names them

| Document | Model (`DeskRegister`) |
|---|---|
| `metadata.slug` | `Desk.handle` |
| `spec.name` | `Desk.name` |
| `spec.purpose` | `Desk.purpose` |
| `spec.reportsTo` | `Desk.reportsTo` |
| `spec.charter` | `Desk.charter`, a `DeskCharter` |
| `spec.charter.mission`, `owns`, `doesNotOwn`, `priorities`, `never`, `stopsAndAsks` | `DeskCharter`'s parts of the same names |
| `spec.kindsOfWork`, keyed by work key | `Desk.kindsOfWork`, each `KindOfWork` with its `workKey` |
| `name`, `intake` (`system`, `occurrence`, `onlyWhen`), `result` (`deliverable`, `doneWhen`) | `KindOfWork.name`, `WorkIntake`, `WorkResult` |
| `spec.accessRequirements` | `Desk.accessRequirements`, each an `AccessRequirement` |
| `system`, `resource`, `needs`, `ceiling`, `asksFirst`, `reason` | `AccessRequirement`'s fields of the same names |

Two choices are this repository's, not the model's:

- **The handle is `metadata.slug`.** Core v2 names an item document's identity
  `metadata.slug` and binds it to its directory (`CORE-ITEM-001`); the agent
  family's handle is the same field. The grammar, the DNS label, and the
  meaning, a name that never changes, are the model's.
- **Kinds of work are keyed by their key.** A collection of named things is a
  map keyed by name
  ([ADR 0031](0031-one-grammar-for-the-authored-documents.md) §1), so a key is
  unique by construction. Access requirements have no natural name, and stay a
  list, as an agent's grants do.

`ceiling` and `asksFirst` may be left out: left out, `ceiling` is `needs` and
`asksFirst` is empty. The model holds both as lists that are always present,
and these are the lists a platform holds for a requirement written without
them.

### 5. The charter in parts, written out within the agent charter's bound

The desk's charter is the agent charter's concept with a second holder, not a
second concept. It is held in parts, mission first, and each part is Markdown in
listing's overview Markdown profile, as the agent's charter is. The family
defines one way to write the parts out as one Markdown text, a level-two heading
per part in the model's order, and requires that text to fit the agent
charter's 20 000 characters. Any desk's charter can then be handed to any agent
as its `charter` without truncation.

### 6. The family

The family is `desk`, its documents declare `kind: DESK`, its item document is
`desk.yaml`, and its requirement ID prefix is `DESK-`. It applies three
specifications:

| Specification | What the desk family takes from it |
|---|---|
| core v2 | The envelope, the item directory, the YAML profile, the phases and the shared diagnostics |
| listing v2 | The overview Markdown profile for each charter part, and the media rules for its images |
| agent v2 | The charter bound the written-out charter fits, and the grammars of a system and a permission name |

Like agent, it starts at **v2**
([ADR 0065](0065-an-agent-is-a-document-family.md) §8): documents declare
`specVersion: v2`, the release-please package has `initial-version: 2.0.0` and a
manifest entry of `0.0.0`, and there is no desk v1.

### 7. What is deferred

Each of these is a later decision with its own record, and each closes by a
relaxation, so a minor release:

- **Staffing** and the trust a staffing holds, the **record of work** done at a
  desk, and a desk's **outcomes**.
- **Desk channels**, **resources** for an agent hosted for a desk, and a
  **playbook**.
- **Whether an agent meets an access requirement**, which belongs to staffing.
- **What changes in the agent document.** The desk is where charter, channels
  and access are authored, and the agent document's fields stay as the form an
  agent is handed. Whether the agent family adds a pointer to the desk, by a
  minor, or ever needs a major is proposed separately on
  [#321](https://github.com/musher-dev/specifications/issues/321). Nothing
  changes in the agent family here.

### 8. How this releases

The term records for the desk's vocabulary need a term context, `desk`, and a
`source` that may cite `desk v<N> §<n>`. Core's term schema widens its context
enumeration and its `source` pattern by a top-level alternation, the released
pattern kept verbatim before it, which the interface compatibility check accepts
as a widening. Core regenerates its terms registry, so core releases a minor
version.

As every core release does, that core release is followed by a patch of each
dependent family recorded against it: component, blueprint, listing and agent.
The desk family records its first release, `desk/v2.0.0`, after them, because
its core pin must agree with those of the listing and agent releases it pins.
The release order becomes core, then component, then blueprint and listing,
then agent, then desk.

## Alternatives considered

**A second kind in the agent family.** Rejected in §2.

**Widening the agent document with kinds of work and access requirements.** An
agent document describes exactly one agent, and a desk exists while no agent
staffs it and outlives the one that does. It would also make a desk change an
agent change.

**API only, no document.** The platform will hold desks either way. But a desk
handed to an agent brought from another platform needs a portable description,
and Musher's own desks are written by hand today, across a roster and a set of
grounding documents. An API-only desk leaves that authoring with no reviewed,
versioned home.

**The handle as `metadata.handle`.** It would match the model's word, at the
cost of the item identity rule every other item document follows. §4 keeps
core's word and the model's meaning.

**The sponsor by role.** Possible, and a relaxation later. The model's sponsor
is a member, and a role is a different fact; the document holds neither until a
need for one is shown.

## Consequences

A new family, `desk`, at `specifications/desk/v2`, with its schema, prose,
examples (Musher's five desks among them), a corpus and its registries. Core's
term-context enumeration gains `desk`, a term record's `source` may cite the
desk specification, and the `core.kind` record gains `DESK`, so core releases a
minor version and every dependent family a patch recording it. The family is
registered everywhere a family is listed: release-please, the release outputs,
the site and catalog, commit scopes, the release notification, the tag ruleset
and the term records.

The desk family is unreleased until `desk/v2.0.0` is tagged, and §2's window is
open until then. The platform API can vendor its bundle beside the domain
model's `DeskRegister` once it is.
