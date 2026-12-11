# ADR 0065: An agent is a document family

- **Status:** Accepted
- **Date:** 2026-12-11
- **Relies on:** [ADR 0005](0005-platform-divergence-reconciliation.md) §1, the pre-publication window
- **Relies on:** [ADR 0019](0019-external-component-node.md), the test that declined a family of provisioned instances
- **Relies on:** [ADR 0022](0022-the-musher-document-core-specification.md) §4, a family fixes what core leaves to it
- **Relies on:** [ADR 0038](0038-v2-one-vocabulary-and-v1-retires.md) §17, §18, a retired major and the 2.0.0 release shape
- **Closes:** [#252](https://github.com/musher-dev/specifications/issues/252)

## Context

Organizations now run AI agents that work beside people under names of their
own: a product engineer that opens pull requests, an investigator that reads
production and reports, a hosted assistant that answers a team in chat. Musher
runs several of its own this way, and the platform is building surfaces for
hosted agents and for agents that run elsewhere and act as themselves.

Nothing says what such an agent *is*. Each of Musher's own agents is assembled
by hand, and its definition is spread across infrastructure code, a secrets
vault, chat-app manifests and a workspace template. Those sources already
disagree on folder and credential names. The catalog, the platform API, the
console and the platform's domain model are each waiting on
[#252](https://github.com/musher-dev/specifications/issues/252) to say how an
agent is described.

Adding a family is a structural change, so it needs this record first
([governance](../governance.md#decision-process)). The record has to pass the
test [ADR 0019](0019-external-component-node.md) applied when it declined a
fourth family: every family here is an authored, versioned template that lives
in a repository and is identified by its path, while a provisioned instance,
owned by an organization, holding a live credential and identified by an opaque
id, belongs to the platform. An agent has both halves. The decision is where
the line between them falls.

## Decision

### 1. What an agent is

**An agent is a durable actor that works for an organization under its own
name.**

- **Identity first.** An agent is valid with no harness, no deployment and no
  credential. Its name, its role, what it is responsible for and where it sits
  in the organization are the agent; everything else is what it has been given.
- **Identity survives change.** The same agent keeps its identity across a
  change of model, of harness, of host and of channel. Swapping the model under
  an investigator, or moving it from a workspace to a hosted deployment, does
  not make a second agent.
- **Durable.** A session, a run or a worker started for one task is not an
  agent. It is work an agent does.

### 2. Agent is the entity; teammate is a standing

The console calls this concept a **teammate**, and #252 asks whether the
specification should. The word was tested against six cases:

| Case | Does "teammate" hold? |
|---|---|
| A named agent with a sponsor, acting as itself | Yes: the core case |
| A personal hosted agent acting as one member | No: it is an agent, not a teammate |
| A short-lived worker session under a coordinator | No: it is a session of one agent, not a second agent |
| The same agent after a model or harness swap | Yes: the same teammate |
| A clone of an agent for another team | A new agent, with lineage to the first |
| A robot or a device | The agent is the actor; the device is a surface it is given |

"Teammate" holds where an agent belongs to an organization, acts as itself and
has one sponsor, and fails everywhere else. That makes it a **standing** an
agent has, not the entity. **Agent** is the entity: the word covers the
personal agent and later forms that "teammate" excludes, so they fit without a
second kind. The kind is `AGENT`, and "teammate" is a term record of its own
(an agent in that standing), never a field.

A **sponsor** is the person accountable for an agent. The word is the
platform's, and it is chosen over "owner" deliberately: an organization does not
own a colleague, and "owner" already means the holder of a resource in every
system an agent touches.

### 3. The document holds what is authored; the API holds what is provisioned

ADR 0019's test sorts every part of an agent. What a person writes once and
carries between platforms is the document. What exists only because something
was provisioned, granted or observed is organization state on the platform's
API, and the document never carries it:

| In the document (authored, portable) | On the API (organization state) |
|---|---|
| Profile, charter, placement | Id, phase, sponsor (a person) |
| Accounts it should have, by system and handle | Whether each account exists and is verified |
| Declared grants | Granted and observed access, including "not checked" |
| Credential slots by name and purpose | Sealed values, last four, expiry, last used |
| Channels and who is admitted | Connection state |
| Surfaces and parts | The deployments it has and runs on |

The left column passes ADR 0019's category test where a provisioned instance
fails it. An agent document is written by hand, reviewed and versioned in a
repository, and identified by its path: `agent.yaml` is an item document
([core v2 §4.1](../../specifications/core/v2/spec.md#item-directory)), and
`CORE-ITEM-001` binds its `metadata.slug` to the directory holding it, so the
family's identity rule has its second operand. Nothing in it becomes real when
something is provisioned. The right column is exactly what ADR 0019 sent to the
platform, and it stays there.

Three things fall on the API side that #252's starting list put in the
document:

- **Status.** Active or suspended is the phase of an agent the platform holds.
  Suspending one is an action, not an edit, and an emergency stop that waits
  for a pull request is not one.
- **The sponsor.** A sponsor is a person, and a public document format carries
  no person identifiers. A document that named one would publish an employee's
  identity wherever the document travels.
- **Credentials.** A document names each credential it needs as a slot, by name
  and purpose, and never carries a value. The value is sealed by the platform
  or held in a vault.

### 4. Access is declared, then granted, then observed

Access has three states, and they are three different facts:

1. **Requested**: what the agent's author says it should be able to do.
2. **Granted**: what the organization actually issued.
3. **Effective**: what the issuing system enforces, as last observed.

A document carries only the first. A grant names the outside `system`, the
`resource`, the `actions` and any `privileges`, which is the shape of an
[RFC 9396](https://www.rfc-editor.org/rfc/rfc9396) authorization detail
(`type`, `locations`, `actions`, `privileges`), renamed only where a Musher
name already exists. It says which credential slot carries it (`via`), who
enforces it (`enforcedBy`: `ISSUER`, the system that issued the credential, or
`WRAPPER`, a tool between the agent and that system) and whether the agent may
use it on its own (`approval`: `STANDING`) or asks first (`ASK_FIRST`).

This answers #252's fourth question. A grant's `system`, `resource` and
`actions` are each system's own words: GitHub's repository permissions are
GitHub's, and a platform-neutral verb list would be a lossy translation every
reader reverses. What is platform-neutral is the frame around them, which is
the RFC 9396 shape and the three states. What the agent may *really* do is
decided by the credentials its environment holds and the issuing systems'
rules, not by the document; the document says what was asked for, so a
reviewer can compare the three states and see the gap.

### 5. The family

The family is `agent`, its documents declare `kind: AGENT`, and its requirement
ID prefix is `AGENT-`. It applies three specifications:

| Specification | What the agent family takes from it |
|---|---|
| core v2 | The envelope, the item directory, the YAML profile, the phases and the shared diagnostics |
| listing v2 | The overview Markdown profile for `charter`, and the media path rules for `avatar` |
| component v2 | The connection protocol registry, for the protocol a model part names, and the environment-variable grammar for credential slot names |

It does not apply blueprint. A hosted agent names the blueprint it runs on by a
catalog reference, as a blueprint names a component, and no blueprint rule
binds an agent document. This answers #252's second question: core, plus the
two families whose rules it reuses rather than forks.

`spec` holds these sections, each optional except `profile`, so that an
identity-only document is valid:

| Section | Holds |
|---|---|
| `profile` | `displayName`, `title`, `description`, `avatar`, `locale`, `timezone` |
| `charter` | What the agent is responsible for and its hard lines, in Markdown |
| `placement` | Its function, the role it reports to (never a person), its home channel and its front door |
| `accounts` | Its identities on other systems, by system, type and handle |
| `access` | Declared grants (§4) |
| `credentials` | Credential slots, by name, system, type, account and purpose |
| `channels` | Where it is reached and posts, the direction, the mode, and who may instruct it |
| `surfaces` | A computer, a browser or a canvas it is given, and who may watch or take control |
| `parts` | Its harness, model, memory, tools and computer |
| `runsOn` | `HOSTED` on a blueprint, or `ELSEWHERE` |
| `allowances` | The deployments it may ask for: a ceiling and the blueprints it may deploy |

Placement is the **grounding**: the identity-level inputs a harness consumes to
know who the agent is and where it stands. It carries no behaviour: no prompts,
schedules or workflows. The payload a host hands a harness is the family's one
interface schema, `agent-context`: the profile, the charter, the placement, and
the names of its channels and surfaces. Any harness that reads it can run any
agent document, which is what makes the document a deployable unit rather than
one product's configuration.

A part names a catalog component by `componentRef`, a catalog reference in
blueprint's grammar, or names a product the catalog does not hold by `name`. A
model part is different: it is a connection requirement by protocol, the
`connection` shape component defines, because a model is reached, not deployed.

Credential slots are keyed by name, in component's environment-variable
grammar, so a deployment can receive them as environment variables through the
set-valued sensitive input ADR 0066 defines. This answers #252's third
question: a document names a platform identity as an account and the
credential that acts as it as a slot, and the value never enters a document.

### 6. Relation to the platform's domain model

The platform's domain model (pelorus ADR 0202) keeps a teammate, a hosted
agent and a connected agent as three aggregates, with their own lifecycles.
This family does not merge them. One agent document describes the agent all
three refer to, and the console page that shows an agent is a read model over
the aggregates and the document, not a fourth aggregate. A hosted agent is an
agent whose `runsOn` is `HOSTED`; a connected agent is one whose `runsOn` is
`ELSEWHERE`; a teammate is either, in the standing §2 defines.

The family adopts the platform's settled wording: **sponsor**, never owner; an
agent **has** deployments and **runs on** one, never owns them; **harness**,
for the agent software that drives the model; **service token**, for a
credential a service issues to the agent for machine access.

"Host agent" is an existing, unrelated term: the platform process on a host
that runs workloads. An agent document never describes one, and the term
records keep the two apart.

A person's own AI client acting as that person, such as a coding assistant
using its user's credentials, is not an agent in §1's sense: it has no name of
its own and acts as someone else. It is out of scope for this version.

### 7. Outside standards: reused, never the source

| Standard | What is reused | Why |
|---|---|---|
| SCIM ([RFC 7643](https://www.rfc-editor.org/rfc/rfc7643) §4.1) | The names `displayName`, `title`, `locale` and `timezone` | An agent's profile is read by the same directories that read a person's |
| [RFC 9396](https://www.rfc-editor.org/rfc/rfc9396) | The shape of a grant: system, resource, actions, privileges | The one standard shape for a fine-grained authorization request |
| The requested, granted and effective states | The model of §4, of which a document carries only the first | Keeps what was asked for apart from what was issued and observed |
| JSContact ([RFC 9553](https://www.rfc-editor.org/rfc/rfc9553)) | Channel addressing: a channel's `address` is the address a JSContact `emails` or `onlineServices` entry would carry | A channel is a way to reach an actor, which is what JSContact models |
| [A2A](https://a2a-protocol.org/) Agent Card | An informative projection of `profile` and `charter` to `name`, `description`, `provider` and `skills` | Lets an A2A peer discover an agent without a second definition |
| OpenTelemetry `gen_ai.agent.*` | An informative projection of `metadata.slug`, `displayName` and `description` to `gen_ai.agent.id`, `gen_ai.agent.name` and `gen_ai.agent.description` | Lets traces name the agent the document describes |

No outside format is adopted as the source. Each covers one face of an agent,
an Agent Card its discovery, SCIM its directory entry, and none covers the
whole; adopting one would make the others projections of a format that cannot
hold them. The projections are informative and the specification states them
so that two implementations project the same way.

### 8. The family starts at v2

A new family's first major is **v2**: documents declare `specVersion: v2`, the
directory is `specifications/agent/v2`, the release-please package has
`initial-version: 2.0.0`, and its first tag will be `agent/v2.0.0`. There is no
agent v1, released, retired or otherwise.

- **`specVersion` names a generation of the Musher document format.** Core v2
  §1.3 defines a major version as one incompatible generation of a family,
  named by `specVersion`, and every document on `main` declares `v2`. Families
  version independently, so this is a choice rather than a rule, but an
  `AGENT` document declaring `v1` beside component, blueprint and listing
  documents declaring `v2` would read as the retired generation to every
  person and tool that has learned what `v1` means here, and `CORE-ENV-006`'s
  own example, a validator holding only v2 rejecting a `v1` document, would
  describe the wrong family.
- **"v1 of every family is a retired major" stays true.**
  [ADR 0038](0038-v2-one-vocabulary-and-v1-retires.md) §17 made v1 a retired
  major of all four families, and the repository states it as an invariant.
  Agent has no v1 at all, so the statement holds without an exception, and
  `RETIRED_MAJORS` does not change: a major that was never tagged is not
  retired, it does not exist.
- **The release shape is ADR 0038 §18's.** The package is
  `specifications/agent/v2` with `initial-version: 2.0.0` and a manifest entry
  of `0.0.0`, as the v2 packages were before their first release.
- **The pre-publication window applies.** Until `agent/v2.0.0` is tagged,
  [ADR 0005](0005-platform-divergence-reconciliation.md) §1 lets the family
  narrow without a new directory or a migration note, still declared as
  breaking. Nothing here is released; the window closes with the first tag.

The cost is a skipped number. A later agent v3 is the agent family's own, as
every family's majors are, and need not wait for core v3.

### 9. Two renames considered and not made

At the owner's request, two renames of existing families were considered and
are recorded here as open questions, not decisions.

**`core` to `envelope`.** The case for it: "core" says the family is central
without saying what it holds, and a reader meeting `core/v2.5.0` cannot guess
that it is the shared envelope, grammars, phases and diagnostics. "Envelope"
names the most visible thing it defines and makes "the family with no kind"
self-evident. Against it: core holds more than the envelope (the YAML profile,
the item directory, the validation phases, the shared diagnostic codes, the
term records), so "envelope" would be precise about one part and wrong about
the rest; and the name is in every family's citations (`core v2 §N`), the
`CORE-*` requirement IDs, the tag prefix, the published URLs and the release
ledger, none of which can change inside a major.

**`blueprint` to `schematic`.** The case for it: a blueprint is a graph of
nodes wired by bindings, which is what a schematic is, and "blueprint" is used
loosely across the industry for templates of every kind. Against it:
"blueprint" is the word customers, the console and the catalog already use, the
`BP-*` IDs, the tag prefix and the published URLs carry it, and a rename buys
precision at the cost of every reader's existing vocabulary.

Neither is done now: a rename is a new major of the renamed family and of every
family that cites it, and no change in front of this record needs one. Both stay
open for the next major, to be judged on clarity alone, not on cost, which a
major pays anyway.

### 10. What is deferred

- **A person's own AI client** acting as that person (§6).
- **Listing an agent document in the catalog** (#252's fifth question). An
  agent item may sit in an organization's library like any item, but v2 defines
  no listing for one and no relation between `agent.yaml` and a `listing.yaml`
  beside it. The `AGENTS` listing category, reviewed for listing v2 in [ADR
  0038](0038-v2-one-vocabulary-and-v1-retires.md) §16, presents agent
  software, a harness or a builder, not an agent. Sharing an agent definition
  through the catalog is a later decision with its own record.
- **The sponsor in the document.** A person identifier in a portable document
  is the disclosure §3 rules out. Naming a sponsor by role is possible later as
  an optional field, which is a relaxation.
- **Behaviour.** Prompts, schedules, workflows, tool policies and escalation
  rules are not identity, change far more often, and belong to the harness.

### 11. #252's six questions

1. **A family or not?** A family, kind `AGENT`. People write and review these by
   hand, as Musher's own agents show, and §3 keeps every provisioned fact out.
2. **Dependencies?** Core, listing and component, not blueprint (§5).
3. **Secrets and identities?** An account names an identity by system and
   handle; a credential slot names the credential that acts as it, by name and
   purpose, and never holds a value (§5).
4. **Reach vocabulary?** Each system's own words inside a neutral RFC 9396
   frame, as a request only; granted and effective access are platform state
   (§4).
5. **Catalog?** Deferred (§10). The `AGENTS` category classifies agent software,
   not agents.
6. **Naming?** "Agent" for the entity and `AGENT` for the kind; "teammate" for
   the standing (§2); "sponsor", "harness", "has" and "runs on" from the
   platform (§6).

## Alternatives considered

**A blueprint with agent sections.** An agent that runs elsewhere has no
blueprint, and one that is hosted keeps its identity when its blueprint is
replaced. Folding identity into the thing that runs it inverts §1.

**API only, no document.** The first platform slice keeps a name, a role, a
charter and a profile image in the API, and that slice proceeds. But Musher's
own agents are already defined by hand across five sources that disagree, which
is the evidence that people author these; an API-only shape leaves that
authoring with no reviewed, versioned home.

**Kind `TEAMMATE`.** It fails three of §2's six cases, and a personal agent
would need a second kind for the same entity.

**Adopting the A2A Agent Card as the source.** It describes how a peer
discovers and calls an agent, and has nowhere to say what the agent may access,
which credentials it needs or who may instruct it. §7 projects to it instead.

**A platform-neutral verb list for access.** Every system's permission model
would be translated into it and back, losing precision both ways (§4).

**Lists for every collection.** Accounts, credentials, channels and surfaces are
named things that other fields refer to. Keyed by name, as component's inputs
and blueprint's nodes are, each name is unique by construction and a reference
to one is a bare noun ([ADR 0031](0031-one-grammar-for-the-authored-documents.md)
§1). Grants have no natural name and stay a list. The same section's rule
makes an account's and a slot's category `type`, never `kind`, which
[ADR 0007](0007-naming-conventions.md) §1 reserves for the document format.

**Starting at v1.** Rejected in §8.

## Consequences

A new family, `agent`, at `specifications/agent/v2`, with its schema, its
`agent-context` interface, examples and a corpus. Core's term-context
enumeration gains `agent`, a term record's `source` may cite `agent v<N> §<n>`,
and the `core.kind` record gains `AGENT`, so core releases a minor version. The
`source` pattern is widened by a top-level alternation, the released pattern
kept verbatim before it, so every source it accepted is still accepted, and the
interface-schema compatibility check accepts exactly that form of widening; component, blueprint and listing release a patch
recording that core release, as every core release requires. The family is
registered everywhere a family is listed: release-please, the release outputs,
the site and catalog, commit scopes, the release notification and the term
records.

The agent family is unreleased until `agent/v2.0.0` is tagged, and §8's window
is open until then. Its first release records the core release current at that
time.

The platform can adopt the document as the source of an agent's authored half:
the domain model reads it into its aggregates, the API keeps the right column
of §3, and a deployment receives an agent's credential slots through ADR 0066's
set-valued input. Musher's own agents can each be written as one document, from
which their vault folders and chat-app settings are derived instead of
maintained beside each other.
