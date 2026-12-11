# ADR 0068: An agent document requests, and the platform grants

- **Status:** Accepted
- **Date:** 2026-12-11
- **Supersedes:** [ADR 0065](0065-an-agent-is-a-document-family.md) §6, the relation to the platform's domain model
- **Refines:** [ADR 0065](0065-an-agent-is-a-document-family.md) §3, §4, §5, the document-versus-API line and the sections
- **Relies on:** [ADR 0032](0032-correcting-a-released-family-within-its-major.md) §3, a relaxation is declared per case

## Context

A review of the platform's domain model against agent 2.0.0 found one error in
[ADR 0065](0065-an-agent-is-a-document-family.md) and three places where the
document states as fact something the platform decides.

The error is in §6. It says a connected agent is one whose `runsOn` is
`ELSEWHERE`. On the platform a connected agent is a person's own AI client
acting as that person, which the same section, and agent v2 §1.2, put out of
scope. An agent that runs elsewhere is something else: a teammate that runs on
a host the platform does not run, holding its own credentials and acting as
itself.

The other three are fields read as facts:

- `runsOn.revision` is required of a hosted agent, as if the document fixed
  the revision that runs. Platforms upgrade hosted agents, sometimes by force,
  and the revision running is something the platform observes.
- `profile.title` is required, so an agent that works for one person must
  invent a job title it does not have.
- `access`, `allowances` and `runsOn` are described in places as what the agent
  has rather than what its author asks for.
- `allowances.blueprintRefs` names blueprints by UUID, while people, and the
  platform's deployment limits, think in catalog listings.

ADR 0065 is accepted, and an accepted ADR does not change
([governance](../governance.md#decision-process)), so this record corrects it.

## Decision

### 1. An agent that runs elsewhere is an agent; a person's own client is not

This section replaces ADR 0065 §6, with the same content apart from the
correction.

The platform's domain model (pelorus ADR 0202) keeps a teammate, a hosted
agent and a connected agent as three aggregates, with their own lifecycles.
This family does not merge them. An agent document describes the agent a
teammate or a hosted agent refers to; the console page that shows an agent is a
read model over the aggregates and the document, not another aggregate.

- A hosted agent is an agent whose `runsOn.type` is `HOSTED`.
- An agent whose `runsOn.type` is `ELSEWHERE` is still an agent: it runs on a
  host the platform does not run, holds its own credentials and acts as
  itself. Its document describes it as fully as a hosted agent's does.
- A teammate is an agent in the standing ADR 0065 §2 defines, whatever its
  `runsOn` says, and with none.
- A connected agent, a person's own AI client acting as that person, such as a
  coding assistant using its user's credentials, is not an agent in ADR 0065
  §1's sense. It has no name of its own and acts as someone else, and no agent
  document describes it. It stays out of scope (agent v2 §14).

The family keeps the platform's settled wording: **sponsor**, never owner; an
agent **has** deployments and **runs on** one, never owns them; **harness**,
for the agent software that drives the model; **service token**, for a
credential a service issues to the agent for machine access. "Host agent" is
an existing, unrelated term, the platform process on a host that runs
workloads, and an agent document never describes one.

### 2. The document requests; the platform grants

ADR 0065 §3 puts what is authored in the document and what is provisioned,
granted or observed on the API. This sharpens that line for the three sections
that ask for something.

`access`, `allowances` and `runsOn` are requests. Publishing a document grants
none of them. What the organization granted, which deployments it allows and
what the agent runs on, at which revision, are platform state, held on the API
beside the request so that a reviewer can see the gap.

The wording follows. Prose says **requested access** where it said "declared
grants": `access` is the agent's requested access, and each entry is still a
grant, the term record ADR 0065 §4 introduced. The schema key does not change.

### 3. A requested revision

`runsOn.revision` becomes OPTIONAL for a `HOSTED` agent and stays forbidden for
an `ELSEWHERE` one (`AGENT-RUN-001`, relaxed under its own ID). When present,
it is the blueprint revision the author asks for; the platform MAY run a later
one of the same blueprint, as when it upgrades a hosted agent. Left out, the
agent asks for the blueprint's current published revision. The revision
running is platform state.

A 2.0.0 document carrying a revision stays valid. What changes for it is only
that the platform is no longer read as promising to run exactly that revision,
which 2.0.0 already put on the platform's side when it said which deployment
an agent runs on is platform state.

### 4. A title is optional

`profile.title` becomes OPTIONAL. An agent that works for one person need not
have a job title, and a required one invites a made-up role. `displayName`
stays required, so an identity-only document is still valid.

The agent context's `profile.title` becomes optional with it, because a
context built from a valid document has to be a valid context. A harness can
no longer rely on a title, and the A2A projection of `description` falls back
to `displayName` when neither `description` nor `title` is present.

### 5. Parts list what can be swapped

`parts` names the pieces of an agent that could be replaced apart from its
harness. Memory or tools built into a harness are the harness's, and need not
be listed. Nothing in the schema changes.

### 6. Allowances by listing

`allowances` gains an OPTIONAL `listingRefs`: the catalog listings whose items
the agent asks to deploy, each a listing's slug in the shape of listing's
`alternatives[].listingRef`, at most 256, none repeated (`AGENT-ALLOW-001`,
structural, `ERR_INVALID_VALUE`).

`blueprintRefs` is deprecated in prose, in `spec.md` and its schema
description. The JSON Schema `deprecated` annotation is not used: the generated
field reference has no rendering for it yet. It stays valid with its 2.0.0 meaning for the rest of v2, as the
deprecation steps in [governance](../governance.md#deprecation-and-retirement)
require, and goes only in a new major.

A document carrying both asks for the union: neither list narrows the other.
A platform MAY grant by listing only, reading a `blueprintRefs` entry as a
request for that blueprint's listing where the catalog holds one. Whether a
slug names a listing, and which listings an agent may deploy, is platform
policy decided when the request is granted, so no rule rejects a document for
it.

### 7. How this releases

Every change here accepts what 2.0.0 accepted, with the same meaning, and the
two relaxations accept documents 2.0.0 rejected. Agent releases 2.1.0. The one
released case that stops failing, a profile without a title, is declared in
`RELAXED` as ADR 0032 §3 requires; a hosted agent without a revision had no
released case.

The term records for the profile, `runsOn`, `allowances`, the agent document
and a grant change with the prose, and `allowances` claims `listingRefs` and
`AGENT-ALLOW`. They are released in core's terms registry, so core releases a
minor version, and every family records that core release
([publication](../publication.md#core-release-alignment)).

## Alternatives considered

**Correcting ADR 0065 in place.** An accepted ADR changes only by link-target
maintenance, and `task check:adr` fails any other edit.

**A default revision of "latest" written in the document.** It would put
platform policy, which revision to run, into an authored field. Leaving it out
says the same thing without a value that could disagree with what runs.

**Renaming the grant.** "Grant" could have been kept for what the
organization issued and an entry of `access` given another name. The term
record and its identifiers are released, so the entry keeps the name and its
definition now says plainly that it is a request.

**Replacing `blueprintRefs` outright.** Removing a released member is a new
major; deprecating it and adding `listingRefs` beside it is a minor release.

**Dropping `runsOn.revision`.** It would remove a released member, which is a
new major, and an author asking for a specific revision is a real request.

## Consequences

Agent 2.1.0 accepts a profile with no title, a hosted agent with no
revision and allowances by listing. A harness written against 2.0.0's agent
context has to accept a context without a title. A platform reading
allowances has to read both lists while `blueprintRefs` is deprecated.

Core releases a minor version for the term records, and component, blueprint
and listing each release a patch recorded against it before agent 2.1.0 can
record its own.
