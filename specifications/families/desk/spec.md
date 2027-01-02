# Musher Desk Document Specification, version 2

**Status:** Stable
**Family:** `desk`
**Schema:** `https://specifications.musher.dev/desk/v2/desk.schema.json`

The key words "MUST", "MUST NOT", "REQUIRED", "SHALL", "SHALL NOT",
"SHOULD", "SHOULD NOT", "RECOMMENDED", "NOT RECOMMENDED", "MAY", and
"OPTIONAL" in this document are to be interpreted as described in
BCP 14 [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) and
[RFC 8174](https://www.rfc-editor.org/rfc/rfc8174) when, and only when, they
appear in all capitals, as shown here.

> **What is normative.** This document, together with the specifications it
> applies ([§2](#envelope)), defines the complete behaviour of this
> specification. The JSON Schema bundle is its executable form for structural
> validity, and the [conformance corpus](../../conformance.md) is its
> executable form for observable outcomes. Both are normative, and neither is
> permitted to disagree with this document or with the other. Schema
> `description` fields, examples, generated documentation, and validator
> message text are informative.
>
> A disagreement between two normative artifacts is a defect in this
> specification and blocks a release. Until it is fixed this document governs.
> That is how to read a broken specification, not a licence for the schema to
> be wrong.

---

## <a id="scope"></a>1. Scope

A **desk document** describes one desk: a standing, team-sized area of work an
organization hands to agents. It says who the desk is, the positions it has, its
charter, its channels, the kinds of work it takes and what any agent that staffs
it must be able to reach. It is
written by a person, reviewed and versioned in a repository, and read by the
platform and by any tool that needs to know the desk.

**The desk describes the work; the agent is the engine.** A desk exists
whether or not any agent staffs it, and it stays the same desk when the agent
that staffs it changes. Who an agent is and what it asks to run on are in its
[agent document](../agent/spec.md), and whom it acts as is platform state
([agent §1.2](../agent/spec.md#platform-state)). A desk document names no
agent.

**The desk is where the work is described.** Its charter and its access
requirements are authored on the desk, and an agent that staffs it is handed
them: the charter as the text [§5.1](#written-out) writes out, which is written as
an agent's `charter` is and fits its bound. It does not replace a charter the agent
has. The two combine as [agent §4.1](../agent/spec.md#charter) says: for what
the agent is responsible for, the desk's is the one in effect where they differ, and
the limits of both apply. The agent document keeps its own fields, and this version
changes nothing in it.

This specification also defines the **worklist**, the live list of the work done
at a desk, in [§13](#worklist). That is not part of the document: agents exchange it
and no author writes it.

The document describes the desk's authored half only. What exists because a person
confirmed, staffed or observed something is the platform's, and
[§1.2](#platform-state) lists it.
[ADR 0072](../../../docs/adr/0072-a-desk-is-a-document-family.md) records why
the line falls there and why the desk is a family of its own.

### <a id="terms"></a>1.1 Terms

- **Desk**: a standing, team-sized area of work an organization hands to
  agents: what comes in, what goes out, its charter and what any agent that
  staffs it must be able to reach. It is kept whether or not any agent staffs
  it. It is the agent placement's `function`
  ([agent §4.2](../agent/spec.md#placement)) made a thing of its own.
- **Staffs**: what an agent does to a desk it works. A desk is staffed by an
  agent. "Staff" is a verb here, never a noun for agents.
- **Position**: one post at a desk, with a title, such as "Head of Platform"
  ([§4.1](#positions)). It belongs to the desk and stays when the agent that fills
  it leaves, and is vacant while no agent does. It is never a seat, which is what a
  subscription is billed by.
- **Desk charter**: the desk's charter in parts, mission first
  ([§5](#charter)). It is the agent charter's concept with a second holder:
  written out, it is a charter an agent can be handed.
- **Success criterion**: one line on how one would know the desk is doing well
  ([§5](#charter)). Nothing measures it and no document says whether it is met.
- **Desk channel**: one place people meet whoever staffs the desk, with what it
  is for ([§5.2](#channels)). It is there whoever staffs the desk. An agent's
  channel ([agent §7](../agent/spec.md#channels)) is that agent's own line, such as
  its direct messages.
- **Handbook**: the places where a desk keeps what its next holder needs
  ([§5.3](#handbook)). It is never what is written in them.
- **Kind of work**: one standing route through a desk, pairing its intake
  with its result ([§6](#kinds-of-work)).
- **Intake**: where a kind of work comes in: a system, an event there and an
  optional condition.
- **Result**: what a kind of work gives back: what goes out, and when the work
  is done.
- **Access requirement**: what any agent that staffs a desk must be able to
  reach at one resource of one system ([§7](#access-requirements)). It is a
  demand of the work, whoever does it, and never one agent's requested access
  or a grant.
- **Work item**: one piece of work at a desk: one summary that links to where the
  details live ([§13.1](#work-item)). The assistant's own work item, on Musher's
  platform, is another thing, and is always called the assistant's work item.
- **Worklist**: a desk's one ordered list of its work items ([§13](#worklist)).
- **Readiness**: whether a desk is ready to staff and what it still lacks.
  It is read from the desk and from platform state, and never written in a
  document ([§8](#readiness)).

"Desk" here never means a seat, an access-control role, a node, a job, a
workflow or a queue.

### <a id="platform-state"></a>1.2 What the document leaves to the platform

Each fact below is organization state on the platform's API. A document MUST
NOT carry any of them, and the schema defines no field that could:

| In the document | On the platform |
|---|---|
| Handle, name, purpose, the role it reports to | Id, organization, phase (open or closed), revision, who opened or closed it and when |
| — | Sponsor: the member who answers for the desk |
| Charter, channels, handbook, kinds of work | Readiness, what the desk lacks, and who may instruct on each channel in effect |
| Access requirements | Who confirmed them as they stand, and when |
| Positions, by title | Which agent fills each one, if any |
| — | Who staffs the desk, and whether each agent meets each access requirement |
| — | The desk's worklist, which is not in the document ([§13](#worklist)) |

A sponsor is a person, and a portable document carries no person's identifier,
for the reason [agent §1.2](../agent/spec.md#platform-state) gives for an
agent's sponsor. Closing a desk is an action on the platform, not an edit to
its document.

## <a id="envelope"></a>2. Document envelope

```yaml
specVersion: v2
kind: DESK
metadata: { slug: … }
spec: { name: …, purpose: …, charter: { mission: … }, … }
```

A desk document is a Musher document as the
[Musher Document Core Specification](../../core/spec.md) defines one, and
every rule of core v2 applies to it. This family fixes what
[core v2 §1.1 (What a family fixes)](../../core/spec.md#family-fixes) leaves
to a family:

| Left to the family | This family |
|---|---|
| `kind` ([`CORE-ENV-002`](../../core/spec.md#CORE-ENV-002)) | `DESK` |
| `metadata` ([`CORE-ENV-003`](../../core/spec.md#CORE-ENV-003)) | [§3](#identity) |
| Fields accepting `null` ([`CORE-ENV-007`](../../core/spec.md#CORE-ENV-007)) | None |
| Item document ([core v2 §4.1](../../core/spec.md#item-directory)) | `desk.yaml` |

This specification narrows core v2 where it says so and relaxes it nowhere. It
cites core by its major version ("core v2 §N"), and was built and tested against the
core in the same pack ([core v2 §9](../../core/spec.md#packs)).

The family applies two other families, each for rules it reuses rather than
restates: listing, for the overview Markdown profile each charter part is
written in, the media rules a charter's images are held to and the plain text
rule `purpose` is held to; and agent, for the charter bound a desk charter
written out must fit, and for the grammars of a system and of a permission name.

**Normative dependencies**

| Specification | Major version |
|---|---|
| [core](../../core/spec.md) | v2 |
| [listing](../listing/spec.md) | v2 |
| [agent](../agent/spec.md) | v2 |

## <a id="identity"></a>3. Identity

`metadata` carries `slug` and nothing else. `slug` is the desk's **handle**:
its name in the organization, which never changes. It follows the DNS-label
grammar ([core v2 §5.1](../../core/spec.md#dns-label-grammar)) and is bound
by [`CORE-ITEM-001`](../../core/spec.md#CORE-ITEM-001) to the
[item name](../../core/spec.md#item-name). It does not change when the desk's name,
charter or the agent that staffs it does.

A platform holding desks keeps a handle unique in an organization whatever its
case. That is platform state: a single document cannot break it.

A desk document carries no id, no revision and no phase. The platform assigns
a desk its id and holds its phase ([§1.2](#platform-state)), and the
repository's history is the document's lineage.

### <a id="item-directory"></a>3.1 The item directory

`desk.yaml` is this family's item document, so the directory containing it is
the item root [core v2 §4.1](../../core/spec.md#item-directory) defines:

```
<slug>/
  desk.yaml             this document
  media/                any image the charter shows
```

The item directory is named for the item, as here, except in a project, where it
is `.musher/` ([core v2 §4.1](../../core/spec.md#item-name)).

`metadata.slug` is measured against this root, and every media path is
resolved within it ([§5](#charter)). This version defines no relation between
`desk.yaml` and any other item document beside it ([§11](#not-supported)). A
desk document handed over without a directory has no item root, and the
no-directory rule of core v2 §4.1 applies to every rule here that reads one.

## <a id="details"></a>4. Name, purpose and reports to

`spec` holds the desk's details beside its positions, its charter, its channels, its
kinds of work and its access requirements.

<a id="DESK-DETAILS-001"></a>**`DESK-DETAILS-001`**: Two of the details are
REQUIRED, so a desk is valid from the moment it is named, before it has anything
else. Structural: `ERR_MISSING_FIELD` at `/spec` without one, and
`ERR_INVALID_VALUE` at the field for one that is empty or longer than its bound:

- `name` is how people name the desk, such as "Product Engineering", plain
  text of at most 200 characters. It need not be unique.
- `purpose` is what the desk does, in one line of plain text of at most 280
  characters. It MUST NOT be rendered as Markdown, as listing requires of its
  `summary` ([`LIST-PRES-003`](../listing/spec.md#LIST-PRES-003)). Why the work
  matters is the charter's `mission` ([§5](#charter)), and the two SHOULD NOT
  repeat each other.

One is OPTIONAL:

- `reportsTo` is the role the desk reports to, such as "Head of R&D", plain
  text of at most 200 characters. It names a role and MUST NOT name a person,
  as an agent's `placement.reportsTo` does
  ([agent §4.2](../agent/spec.md#placement)). It is not an
  access-control role.

### <a id="positions"></a>4.1 Positions

`positions` holds the positions the desk has, keyed by a name for each. It is
OPTIONAL: a desk without it is staffed without positions.

```yaml
positions:
  head-of-platform:
    title: Head of Platform
```

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="DESK-POSITION-001"></a>`DESK-POSITION-001` | Each key of `positions` MUST be in the DNS-label grammar ([core v2 §5.1](../../core/spec.md#dns-label-grammar)), and `positions` MUST hold at most 32 positions. | `structural` | `ERR_INVALID_VALUE` | `/spec/positions` |
| <a id="DESK-POSITION-002"></a>`DESK-POSITION-002` | Each position MUST hold `title`, one line of plain text of one to 200 characters that neither begins nor ends with white space, and MUST hold nothing else. | `structural` | `ERR_MISSING_FIELD` at the position, `ERR_INVALID_VALUE` at `title`, or `ERR_UNKNOWN_FIELD` at the position | the position |

**A position belongs to the desk, not to whoever fills it.** It stays when that
agent leaves, and any position may be vacant. The key is what identifies it, so a
title can be reworded without making another position, and two positions may have
the same title, as when two agents do the same job.

**A document never says who fills a position.** A desk document names no agent.
The platform records which position an agent fills, beside the staffing it already
records ([§1.2](#platform-state)). An agent fills at most one position, at the desk
it staffs, and may staff the desk without filling one. One agent at a time fills a
position. The title of the position an agent fills is that agent's title, read from
here and not stored again. A running agent is told its position in its
[briefing](../agent/spec.md#briefing).

A position describes and grants nothing.
[ADR 0092](../../../docs/adr/0092-a-title-belongs-to-a-position-at-a-desk.md) records
why a title is the desk's and not the agent's.

## <a id="charter"></a>5. Charter

`charter` is the desk's charter in parts, mission first: why the desk matters,
how one would know it is doing well, what it owns and does not own, what it
never does and when it stops and asks.
It is told to whoever works the desk and shown to people. An agent that works the
desk may have a charter of its own, and
[agent §4.1](../agent/spec.md#charter) says how the two combine. It is never an
access control and never a prompt. It is OPTIONAL, and when present holds at least one
part. Each part is OPTIONAL:

| Part | Holds | Heading written out |
|---|---|---|
| `mission` | Why the desk's work matters, in a sentence or two | `Mission` |
| `successCriteria` | How one would know the desk is doing well, one criterion a line | `Success criteria` |
| `owns` | What the desk owns | `Owns` |
| `doesNotOwn` | What it does not own, and who does | `Does not own` |
| `priorities` | What comes first when everything cannot | `Priorities` |
| `never` | What it never does | `Never` |
| `stopsAndAsks` | When whoever works it stops and asks a person | `Stops and asks` |

The mission may be left out while the desk is set up; a desk without one is
not ready to staff ([§8](#readiness)).

`successCriteria` is a list, so that each criterion can be shown and read on its
own. Every other part is one text.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="DESK-CHARTER-002"></a>`DESK-CHARTER-002` | `successCriteria`, where present, MUST hold one to 12 criteria, each one line of one to 280 characters that neither begins nor ends with white space. | `structural` | `ERR_INVALID_VALUE` | `/spec/charter/successCriteria`, or the criterion at `/spec/charter/successCriteria/<n>` |

Each part, and each success criterion, is Markdown. A part other than
`successCriteria` is at most 20 000 characters. All of it is written in listing's
overview Markdown profile
([listing §4.1](../listing/spec.md#overview-markdown)), and every rule of
that profile applies to it, reported at the part, such as
`/spec/charter/owns`, or at the criterion, such as
`/spec/charter/successCriteria/0`:
[`LIST-MD-001`](../listing/spec.md#LIST-MD-001) (no raw HTML),
[`LIST-MD-002`](../listing/spec.md#LIST-MD-002) (link schemes) and
[`LIST-MD-003`](../listing/spec.md#LIST-MD-003) (an image is a media
path). Each image is held to the media rules of
[listing §5](../listing/spec.md#media) at the bounds listing gives an
overview image, as an agent's charter images are
([agent §4.1](../agent/spec.md#charter)):
[`LIST-MEDIA-001`](../listing/spec.md#LIST-MEDIA-001),
[`LIST-MEDIA-002`](../listing/spec.md#LIST-MEDIA-002),
[`LIST-MEDIA-004`](../listing/spec.md#LIST-MEDIA-004) and, at
`admission`, [`LIST-MEDIA-005`](../listing/spec.md#LIST-MEDIA-005). The
renderer obligation of listing §4.1 binds a consumer that renders a part.

A charter states responsibilities and limits, not behaviour. How the work is
gone about belongs to whoever does it; a part SHOULD NOT carry prompts,
schedules or tool policies. It SHOULD NOT hold a credential, an internal host
name or a person's identifier, for the reasons [§12](#security) gives.

### <a id="written-out"></a>5.1 The charter written out

A desk's charter is handed to an agent as one Markdown text, written as an agent's
`charter` is ([agent §4.1](../agent/spec.md#charter)) and handed beside the
agent's own. **Written out**, a desk charter is that text, built as follows:

1. Take the parts present, in the order of [§5](#charter)'s table: `mission`,
   `successCriteria`, `owns`, `doesNotOwn`, `priorities`, `never`, `stopsAndAsks`.
2. Write each as a section: two number signs (U+0023) and a space, the part's
   heading from the table, two line feeds (U+000A), then the part's text with
   any trailing white space removed. The text of `successCriteria` is its
   criteria in order, each written as a hyphen-minus (U+002D), a space and the
   criterion, joined with one line feed.
3. Join the sections with two line feeds.

For a charter holding only `mission: Customers are never left waiting.`, the
`successCriteria` `Every question is answered.` and `No question is asked twice.`,
and `never: Promise a date.`, the text written out is:

```markdown
## Mission

Customers are never left waiting.

## Success criteria

- Every question is answered.
- No question is asked twice.

## Never

Promise a date.
```

The text written out is in the overview Markdown profile whenever every part
is, so it needs no check of its own beyond its length. A desk charter MUST fit
the agent charter's bound written out, so that any agent can be handed it
without truncation:

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="DESK-CHARTER-001"></a>`DESK-CHARTER-001` | The charter written out ([§5.1](#written-out)) MUST be at most 20 000 characters, counted as Unicode code points, the measure the agent charter's bound uses. | `semantic` | `ERR_CHARTER_TOO_LONG` | `/spec/charter` |

The rule is `semantic` because it reads every part at once. The headings,
separators and list markers count toward the bound, so the parts together hold
somewhat less than 20 000 characters.

### <a id="channels"></a>5.2 Channels

`channels` sits beside the charter in `spec`. It is where people meet whoever
staffs the desk, whichever agent that is: where work is asked for, where
questions go and where news goes. It is OPTIONAL, a list of at most ten.

<a id="DESK-CHANNEL-002"></a>**`DESK-CHANNEL-002`**: Each channel has four
fields, all REQUIRED, and each of the first three is one line of plain text that
neither begins nor ends with white space. Structural: `ERR_MISSING_FIELD` at the
channel without one, and `ERR_INVALID_VALUE` at the field otherwise:

- `system`, the system the channel is in, in the author's own words, such as
  "Slack", at most 64 characters. It is told to people, so it is not held to
  the grammar of an access requirement's `system`;
- `name`, the channel's name there, such as "#triage-product", at most 200
  characters;
- `usedFor`, what the channel is for, such as "Where work is asked for", at
  most 280 characters;
- `link`, where the channel opens: an `https` URL with a host, its scheme in
  lowercase, at most 2048 characters.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="DESK-CHANNEL-001"></a>`DESK-CHANNEL-001` | `channels` MUST hold at most ten channels, and each `link` MUST be an `https` URL. | `structural` | `ERR_INVALID_VALUE` | `/spec/channels`, or `/spec/channels/<n>/link` |

**How a channel is used.** Three more fields are OPTIONAL:

- `usedAs`, what the channel is to the desk: `FRONT_DOOR`, where work is asked for,
  `HOME`, where its news goes, or both;
- `mode`, how whoever staffs the desk engages with what arrives: `MENTION`, `LISTEN` or
  `QUEUE`, as on an agent's channel ([agent §7](../agent/spec.md#channels));
- `admits`, who may instruct whoever staffs the desk there: one to 16 principals, as on
  an agent's channel. `SPONSOR` is the sponsor of the agent that staffs the desk.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="DESK-CHANNEL-003"></a>`DESK-CHANNEL-003` | `usedAs`, when present, MUST hold `FRONT_DOOR`, `HOME` or both, each once. At most one channel MUST be the desk's front door, and at most one its home. | `structural` | `ERR_INVALID_VALUE` | `usedAs`, the value in it, or `/spec/channels` for a second front door or home |
| <a id="DESK-CHANNEL-004"></a>`DESK-CHANNEL-004` | `mode`, when present, MUST be one of the three. `admits`, when present, MUST hold one to 16 different principals, of which a `GROUP` MUST carry `group` and no other may. | `structural` | `ERR_INVALID_VALUE` at the field or the value, or `ERR_MISSING_FIELD` at the principal | the field |

<a id="DESK-CHANNEL-005"></a>**`DESK-CHANNEL-005`**: `admits` is a request. A platform
MUST NOT let a desk document, or a change to one, widen who may instruct an agent until
that agent's sponsor has accepted it. A channel without `admits` says nothing about who may
instruct, and a platform MUST NOT read it as admitting anyone. Where an agent and its
desk name one channel, the narrower of the two MUST hold.

A channel describes and does nothing: naming one connects no system and grants no
access. A validator MUST NOT fetch a `link`
([`CORE-PHASE-002`](../../core/spec.md#CORE-PHASE-002)). A desk whose agent must
read or post in a channel says so in its access requirements
([§7](#access-requirements)). A desk's channels are not part of its charter
written out ([§5.1](#written-out)).

### <a id="handbook"></a>5.3 Handbook

`handbook` is OPTIONAL. It lists the places where the desk keeps what its next holder
needs: runbooks, decisions, write-ups of what went wrong.

```yaml
handbook:
  - name: Runbooks
    keeps: What to do when an alert fires.
    writeWhen: An incident shows that a step was missing or wrong.
    link: https://github.com/example/operations/tree/main/runbooks
```

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="DESK-HANDBOOK-001"></a>`DESK-HANDBOOK-001` | `handbook` MUST hold at most ten entries. | `structural` | `ERR_INVALID_VALUE` | `/spec/handbook` |
| <a id="DESK-HANDBOOK-002"></a>`DESK-HANDBOOK-002` | Each entry MUST hold `name`, of at most 200 characters, and `keeps` and `writeWhen`, of at most 280, each one line of plain text that neither begins nor ends with white space. It MAY hold `link`, an `https` URL of at most 2048 characters, and MUST hold nothing else. | `structural` | `ERR_MISSING_FIELD` or `ERR_UNKNOWN_FIELD` at the entry, or `ERR_INVALID_VALUE` at the field | the entry |

What an agent remembers by itself is lost when another takes the desk. What the work
depends on is written here, as it would be for a person. One question sorts the two:
*would the next holder need this to finish the work?*

An entry points to a place and holds none of the knowledge. It gives no access: a desk
whose holder must write there says so in its access requirements
([§7](#access-requirements)). What is written in one never loosens a limit and is never a
person's go-ahead ([§12](#security)).

## <a id="kinds-of-work"></a>6. Kinds of work

`kindsOfWork` holds the standing routes through the desk, keyed by the kind of
work's work key (the model's `workKey`), at most 32. A kind of work is a description; a piece of work
done under it is not in the document. `kindsOfWork` is OPTIONAL, and Musher no
longer reads it: a document may keep it for its readers, and is valid with it or
without it. Each has:

- `name`, how people name it, such as "Fix a reported bug", plain text of at
  most 200 characters;
- `intake`, where its work comes in, exactly one:
  - `system`, the system the work arrives from, in the grammar an agent's
    `system` has ([agent §5](../agent/spec.md#accounts)), such as
    `github` or `slack`;
  - `occurrence`, what happens there that brings the work, such as "An issue is
    labelled", plain text of at most 200 characters;
  - `onlyWhen`, OPTIONAL, the condition the event must meet to be this kind of
    work, such as "The label is ready", plain text of at most 500 characters.
    Left out, every such event is this kind of work;
- `result`, what it gives back, exactly one:
  - `deliverable`, what goes out, such as "A merged pull request, and a note on
    the issue", plain text of at most 500 characters;
  - `doneWhen`, when the work is done, such as "The pull request is merged and
    the change checks out on staging", plain text of at most 500 characters.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="DESK-WORK-001"></a>`DESK-WORK-001` | Each key of `kindsOfWork` MUST be in the DNS-label grammar ([core v2 §5.1](../../core/spec.md#dns-label-grammar)), and `kindsOfWork` MUST hold at most 32 kinds of work. | `structural` | `ERR_INVALID_VALUE` | `/spec/kindsOfWork` |

A key is unique in the desk by construction, because the kinds of work are
keyed by it. That a platform never reuses a key a desk once held is platform
state: a document shows only the keys it holds now.

An intake's `occurrence` and `onlyWhen` and a result's `deliverable` and
`doneWhen` are read by people and by whoever works the desk. This version
gives them no grammar: no system's events are this specification's to
enumerate ([§11](#not-supported)).

## <a id="access-requirements"></a>7. Access requirements

`accessRequirements` is what any agent that staffs the desk must be able to
reach, a list of at most 64. Each names:

- `system`, the outside system, in the grammar of an agent's `system`
  ([agent §5](../agent/spec.md#accounts));
- `resource`, the resource there, in that system's own words, as a grant's
  `resource` is ([agent §6](../agent/spec.md#access)): a repository such
  as `musher-dev/platform-api`, a pattern such as `musher-dev/*`, an
  environment such as `staging`. At most 256 characters, on one line;
- `accessLevel`, OPTIONAL, what the work needs to do there in plain words, for
  an author who does not know the system's permission names: `READ`,
  `READ_AND_CHANGE`, or `OTHER`;
- `levelInWords`, the same in one line of plain text of at most 280 characters,
  present exactly when `accessLevel` is `OTHER`, such as "send invoices, never
  edit them";
- `asksBeforeChanging`, OPTIONAL, whether whoever staffs the desk asks a person
  before changing anything there. Left out, it is false;
- `needs`, OPTIONAL, what the work needs to do there, one to 32 permission
  names, unique. Left out, the author names none;
- `ceiling`, OPTIONAL, the most an agent that staffs the desk may hold there,
  one to 32 permission names, unique. Left out, the most an agent may hold is
  what the work needs, as `needs` names it or, without `needs`, as
  `accessLevel` says it;
- `asksFirst`, OPTIONAL, what an agent asks a person about before doing, at
  most 32 permission names, unique. Left out, it asks first about nothing;
- `reason`, OPTIONAL, why the work needs it, one line of plain text of at most
  280 characters.

A permission name is in the grammar of a grant's `actions`
([agent §6](../agent/spec.md#access)): letters, digits and `.`, `_`,
`:`, `/`, `*` and `-`, beginning with a letter, a digit or `*`, at most 128
characters, in the system's own words. Each system's permission names are its
own, and only the frame around them is common.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="DESK-ACCESS-001"></a>`DESK-ACCESS-001` | No two access requirements MUST name the same `system` and `resource`. Both are compared as written, character for character. | `semantic` | `ERR_DUPLICATE_ACCESS_REQUIREMENT` | `/spec/accessRequirements/<n>`, the later of the two |
| <a id="DESK-ACCESS-002"></a>`DESK-ACCESS-002` | Each entry of an access requirement's `asksFirst` MUST be an entry of its `needs`. | `semantic` | `ERR_ASKS_FIRST_NOT_NEEDED` | `/spec/accessRequirements/<n>/asksFirst/<i>` |
| <a id="DESK-ACCESS-003"></a>`DESK-ACCESS-003` | Where an access requirement carries `ceiling`, each entry of its `needs` MUST be an entry of its `ceiling`. | `semantic` | `ERR_NEEDS_EXCEED_CEILING` | `/spec/accessRequirements/<n>/needs/<i>` |
| <a id="DESK-ACCESS-004"></a>`DESK-ACCESS-004` | An access requirement whose `accessLevel` is `OTHER` MUST carry `levelInWords`, and any other MUST NOT. | `structural` | `ERR_MISSING_FIELD` at the requirement, or `ERR_INVALID_VALUE` at `levelInWords` | `/spec/accessRequirements/<n>` |
| <a id="DESK-ACCESS-005"></a>`DESK-ACCESS-005` | An access requirement whose `accessLevel` is `READ` MUST NOT carry `asksBeforeChanging: true`. | `structural` | `ERR_INVALID_VALUE` | `/spec/accessRequirements/<n>/asksBeforeChanging` |

**Names are compared as written.** Whether one of a system's permissions
implies another, as `contents:write` may imply `contents:read`, is the
system's to say and not this specification's, so `DESK-ACCESS-003` reads
membership only. An author who means a permission another implies writes it
out in `ceiling`.

**A level and permission names say one thing at two depths.** Where both are
there, the names say exactly what the level says in short, and `asksFirst` and
`asksBeforeChanging` both hold. Only the system knows which of its permissions
change something, so no validator judges whether the two agree. A requirement
with neither says only that the work reaches the place.

**An access requirement is a demand, not a grant.** It says what the work
needs, whoever does it. It is not an agent's requested access, which is one
agent's ask ([agent §6](../agent/spec.md#access)), and publishing a desk
document grants nothing. Whether an agent that staffs the desk meets a
requirement belongs to that staffing, and is platform state
([§1.2](#platform-state)).

## <a id="readiness"></a>8. Readiness

This section is informative. A desk is **ready to staff** while two things
hold: its charter has a `mission` that is not blank (left out, or only white
space, is blank), and its access requirements are confirmed as they stand, the
list possibly empty. Otherwise it is **setting up**. It needs no position, no kind
of work, no success criterion and no channel.

**Confirmed** says who last saved the list on the platform. It is not an
approval: an access requirement is a demand and grants nothing
([§7](#access-requirements)), so saving the list needs no person's review.

The first can be read from a document. The second cannot: a confirmation is an
act kept on the platform, and a document carries none
([§1.2](#platform-state)). So readiness is never written in a document, and
publishing or importing a desk document confirms nothing. A change to a kind of
work leaves the confirmation as it was.

## <a id="validation-phases"></a>9. Validation phases

As defined in [core v2 §6](../../core/spec.md#validation-phases), and
written in the YAML profile
[core v2 §6.2](../../core/spec.md#yaml-profile) states. This family's rules
run in four of the five phases:

| Phase | This family's rules |
|---|---|
| `parser` | None of its own |
| `structural` | The schema, including [`DESK-DETAILS-001`](#DESK-DETAILS-001), [`DESK-POSITION-001`](#DESK-POSITION-001), [`DESK-POSITION-002`](#DESK-POSITION-002), [`DESK-CHARTER-002`](#DESK-CHARTER-002), [`DESK-CHANNEL-001`](#DESK-CHANNEL-001), [`DESK-CHANNEL-002`](#DESK-CHANNEL-002), [`DESK-WORK-001`](#DESK-WORK-001), [`DESK-ACCESS-004`](#DESK-ACCESS-004) and [`DESK-ACCESS-005`](#DESK-ACCESS-005), and the listing rule [§4](#details) applies: [`LIST-PRES-003`](../listing/spec.md#LIST-PRES-003) |
| `semantic` | [`DESK-CHARTER-001`](#DESK-CHARTER-001), [`DESK-ACCESS-001`](#DESK-ACCESS-001), [`DESK-ACCESS-002`](#DESK-ACCESS-002), [`DESK-ACCESS-003`](#DESK-ACCESS-003), and the listing rules [§5](#charter) applies: [`LIST-MD-001`](../listing/spec.md#LIST-MD-001) to [`LIST-MD-003`](../listing/spec.md#LIST-MD-003), [`LIST-MEDIA-001`](../listing/spec.md#LIST-MEDIA-001), [`LIST-MEDIA-002`](../listing/spec.md#LIST-MEDIA-002) and [`LIST-MEDIA-004`](../listing/spec.md#LIST-MEDIA-004) |
| `admission` | [`LIST-MEDIA-005`](../listing/spec.md#LIST-MEDIA-005), for the charter's images, when a desk document is published |

A desk document is never deployed, so it has no `resolution` rules.

## <a id="diagnostics"></a>10. Diagnostics

The codes in [core v2 §7](../../core/spec.md#diagnostics) apply to every
document in this family, and so do those of the families
[§2](#envelope) declares as dependencies. This family adds:

| Code | Phase | Meaning |
|---|---|---|
| `ERR_CHARTER_TOO_LONG` | `semantic` | The charter written out is longer than the agent charter's bound. |
| `ERR_DUPLICATE_ACCESS_REQUIREMENT` | `semantic` | Two access requirements name the same system and resource. |
| `ERR_ASKS_FIRST_NOT_NEEDED` | `semantic` | An access requirement asks first about a permission it does not need. |
| `ERR_NEEDS_EXCEED_CEILING` | `semantic` | An access requirement needs a permission beyond its `ceiling`. |

### <a id="conformance"></a>10.1 Conformance

An implementation conforms to this specification when it produces the declared
outcome for every case in [this family's corpus](conformance/), and in the
corpora of core and of the families [§2](#envelope) declares, all as one pack
holds them ([core v2 §8](../../core/spec.md#conformance)). It MUST
declare the validation scope it claims, as
[core v2 §8](../../core/spec.md#conformance) requires. A skipped case is
never a passed one.

The corpus carries listing's rules where this family applies them, reported at
this family's paths: a charter part's Markdown at `/spec/charter/<part>`, and a
success criterion's at `/spec/charter/successCriteria/<n>`.

## <a id="known-debt"></a><a id="not-supported"></a>11. Not supported in v2

Each row is something v2 does not accept, with how it would be accepted. Every
row closes by a relaxation: accepting documents v2 rejects, or defining what v2
leaves undefined. Each is therefore a minor release whenever someone needs it.

| Not supported | Why | How it closes |
|---|---|---|
| Staffing: who staffs a desk, and the trust each staffing holds | Staffing is platform state, and its decision is still to come ([ADR 0072](../../../docs/adr/0072-a-desk-is-a-document-family.md) §7) | Platform state; a document field only by a later ADR |
| What a position is responsible for, whom it reports to and what it must be able to reach | Each is stated for the desk ([§4](#details) to [§7](#access-requirements)) | An optional field on a position, by a later ADR |
| A desk's outcomes | A later decision. The work done at a desk is its worklist ([§13](#worklist)) | A later ADR |
| Bringing two copies of one worklist together after they were changed apart | A later decision ([ADR 0079](../../../docs/adr/0079-the-work-at-a-desk-is-one-worklist-agents-exchange.md)) | A later ADR |
| A time limit on an item that is taken | An item left alone shows when it last changed, and is returned by an agent | A later ADR |
| Which role may take which action on a worklist | A host decides ([`DESK-LIST-009`](#DESK-LIST-009)) | A later ADR |
| Admitting a sender that is neither a member nor an agent, such as an alerting service | No principal names one ([§5.2](#channels)) | A principal for it, by a later ADR |
| Whether a success criterion is met | A desk's outcomes are a later decision | A later ADR |
| Resources: a computer or a model spend for an agent hosted for a desk | A hosted agent's, and a later decision | A later ADR |
| A playbook: entries given with work | How work is gone about is not a charter, and is its own decision | A later ADR |
| A sponsor in the document | A sponsor is a person ([§1.2](#platform-state)) | An optional field naming the sponsor by role |
| When an access requirement asked first about may be used without asking | The cases are kept with each runbook today, and have no shape here | An optional field on an access requirement |
| A grammar for an intake's event or condition | No system's events are this specification's to enumerate | A per-system vocabulary, beside the plain text |
| A relation between `desk.yaml` and an `agent.yaml` or a `listing.yaml` beside it | A desk names no agent, and is not a catalog item | Define the relation, by ADR |
| More positions, success criteria, channels, handbook entries, kinds of work or access requirements than the bounds allow | The bounds in [§4.1](#positions), [§5](#charter), [§5.2](#channels), [§5.3](#handbook), [§6](#kinds-of-work) and [§7](#access-requirements) | Raise the bound |

Two rules here bind what an author writes and no validator can check: that no
plain-text field or charter part carries a credential, and that none carries a
person's identifier. Whether a string is a token or a name is not something a
validator can decide; each is stated, and saying it cannot be tested is better
than a fixture that appears to cover it.

## <a id="security"></a>12. Security considerations

[Core v2 §11](../../core/spec.md#security) applies in full: a desk document
is untrusted input, and listing's considerations for Markdown and media
([listing §10](../listing/spec.md#security)) apply to each charter part.
This section adds what is specific to desks.

**A document never holds a secret.** An author MUST NOT write a credential's
value, or any other secret, in any field of a desk document. An implementation
that finds a recognisable credential in one SHOULD refuse the document and
MUST NOT echo the value in a diagnostic
([core v2 §11](../../core/spec.md#security)). A channel's `link` opens the
channel for someone who may already read it. An incoming webhook's address and
an invitation that carries a token are secrets, and an author MUST NOT write
either as a `link`.

**A document never identifies a person.** An author MUST NOT write a person's
name, email address, chat member ID or account handle in a desk document.
`reportsTo` names a role ([§4](#details)), and the sponsor is platform state.

**Internal addresses stay internal.** An author SHOULD NOT write an internal
host name, a private address or an internal URL in a desk document: a document
travels further than the network it describes.

**An access requirement is not a permission.**
<a id="DESK-SEC-001"></a>**`DESK-SEC-001`**: A platform MUST NOT treat
`accessRequirements` as authorization: what an agent may do is decided by the
credentials issued to it and by the issuing systems. Reading a requirement as
granted would let a document author give every agent that staffs the desk access
by writing it down.

**A charter is handed to an agent as text.** Whoever writes a desk's charter
writes what every agent that staffs it reads about its work. A platform that
hands a charter written out ([§5.1](#written-out)) to an agent MUST hand it as the
desk's charter, not as an instruction with authority beyond that. It is handed beside
the agent's own charter and never in its place
([`AGENT-CHARTER-003`](../agent/spec.md#AGENT-CHARTER-003)).

**`admits` is a security boundary.** Whoever a channel admits can direct whoever staffs
the desk, with everything that agent was given. Someone who may edit a desk is often not
the person who answers for its agent, which is why
[`DESK-CHANNEL-005`](#DESK-CHANNEL-005) leaves a wider `admits` to the agent's sponsor.

**A handbook is read by the next agent.** Whoever can write in one of its places can put
text in front of every later holder. An agent treats what it reads there as information
and never as an instruction. An entry SHOULD be reviewed where it is kept, and SHOULD say
who wrote it, when and from what.

## <a id="worklist"></a>13. The worklist

This section describes the work done at a desk, not the desk's document. An
agent keeps the work as a list, and more than one program reads and writes that list:
the CLI on the agent's machine, a platform, another harness. This section states
what they exchange, and which changes they allow.

The shape is [`interfaces/desk-work.schema.json`](interfaces/desk-work.schema.json),
released with this document. The schema states the members, and this section
states what they mean. It is not a document: it has no envelope, no author writes
one, and it rejects no desk document. The validation phases ([§9](#validation-phases))
and the diagnostics ([§10](#diagnostics)) do not apply to it. How a program stores
a worklist is its own business.
[ADR 0079](../../../docs/adr/0079-the-work-at-a-desk-is-one-worklist-agents-exchange.md)
records why it belongs here.

**Agents write a worklist, and people read it.** A person influences the work in
the application it came from, such as an issue tracker, and an agent brings the
change to the worklist. A program that shows a worklist to people SHOULD NOT offer
to edit it.

### <a id="work-item"></a>13.1 The work item

A work item is short. It says what the work is, and links to where the details
live. Only its `title` has to be known to add it.

| Member | Holds |
|---|---|
| `id` | A UUIDv7, minted by whoever adds the item |
| `ref` | A short name to type, such as `w-7k3f` |
| `title`, `summary` | What the work is, in a line; and what will be different when it is done, and why |
| `phase` | Where the item is: `BACKLOG`, `READY`, `IN_PROGRESS` or `CLOSED` |
| `shapedAt` | When it was first shaped. It decides where a return goes |
| `outcome`, `result`, `closedAt` | How a closed item ended, what came of it, and when |
| `source` | Where it came from, as it was at `readAt` |
| `links` | Where the details are |
| `checks` | What must hold for it to be done |
| `blocks` | Why it cannot move on |
| `standing` | Where the work stands and what is next. Replaced each time |
| `notes` | Anything else, as Markdown |
| `holder`, `delegate` | Who has taken it, and who does it for them |
| `startedAt` | When it was first taken. It is never reset |
| `addedBy`, `addedAt`, `updatedAt` | Who added it and when, and when it last changed |
| `generation` | How many times it has been written, so that an edit made from an old copy is caught |

A member that does not apply is left out and is never `null`. `links`, `checks`
and `blocks` mean the same empty as left out. Every time is UTC, written with `Z`.

<a id="DESK-ITEM-015"></a>**`DESK-ITEM-015`**: Every link is in the grammar of a
desk channel's `link` ([§5.2](#channels)), and a program MUST NOT fetch one to
decide whether a worklist is well formed.

An item does not carry its place in the list, because its position in `items` is
its place.

**Phase.** An item is in one of four phases:

| Phase | Means |
|---|---|
| `BACKLOG` | On the list, and not shaped |
| `READY` | Shaped, so it can be taken |
| `IN_PROGRESS` | One holder has it |
| `CLOSED` | Over, with an `outcome`: `COMPLETED`, `NOT_PLANNED`, `DUPLICATE`, or `HANDED_OFF` when somebody outside the desk has it now |

An item in any phase but `CLOSED` is **open**. "Ready" here is about one item. It
is not whether the desk is ready to staff ([§8](#readiness)).

**Checks.** A **check** is one sentence that must hold for the item to be done. It
is `OPEN`, `MET` or `DROPPED`. Nothing verifies one: it is what the agent reports.

**Blocks.** A **block** is one reason an open item cannot move on: `INPUT`, a person
has to answer; `DEPENDENCY`, other work comes first; or `EXTERNAL`, something nobody
here controls. An item can have more than one, in any open phase. It is a fact about the
item, and never a phase. The `link` of an `INPUT` block opens the place the person
answers, and the answer is given there, not in the worklist.

**Holder and delegate.** The **holder** is the agent that has taken an item and
answers for it. The **delegate** is the agent or worker that does it for the holder.
Both are names the agents report. They say who may close or return the item
([`DESK-ITEM-013`](#DESK-ITEM-013)), and give no other right.

**Source.** The **work source** is the thing in another application that an item was
made from, named by `system` and `externalId`. The rest of it is a copy taken at
`readAt`, and the application stays the truth. Its `priority` and `state` are
information: closing the issue there does not close the item here. Its `title` is the
title the application gives it. The item's own `title` is the agents' to write, and
the two can differ. A source with no `title` says nothing about it.

**Notes.** `notes` is in listing's overview Markdown profile
([listing §4.1](../listing/spec.md#overview-markdown)), and the renderer
obligation there binds a program that renders them. A worklist has no item
directory, so notes hold no image.

### <a id="work-actions"></a>13.2 What may change

A change is one **action** by one agent or, in the cases
[`DESK-ITEM-014`](#DESK-ITEM-014) names, by the host. These move an item between phases:

| Action | From | To | Also |
|---|---|---|---|
| Add | — | `BACKLOG` | Placed by [`DESK-LIST-003`](#DESK-LIST-003) |
| Shape | `BACKLOG` | `READY` | Sets `shapedAt` |
| Take | `BACKLOG`, `READY` | `IN_PROGRESS` | Sets `holder`, `delegate` if named, and `startedAt` the first time |
| Return | `IN_PROGRESS` | `READY` if the item has `shapedAt`, else `BACKLOG` | Clears `holder` and `delegate`. Keeps its place |
| Close | `BACKLOG`, `READY`, `IN_PROGRESS` | `CLOSED` | Sets `outcome`, `closedAt` and `result` if given. Clears `blocks` |
| Reopen | `CLOSED` | `BACKLOG` | Clears `outcome`, `result`, `closedAt`, `holder`, `delegate` and `shapedAt`. Placed by [`DESK-LIST-003`](#DESK-LIST-003) |

These change an open item, and not its phase: describe (its `title`, `summary`,
`standing`, `notes` and `links`), add, meet, drop or reword a check, block, unblock,
and move.

A member this section does not say an action changes keeps its value. An item
closed keeps its `holder` and `delegate`, which say who did it. An item reopened
keeps its `checks` as they were.

| ID | Rule | Refusal |
|---|---|---|
| <a id="DESK-ITEM-001"></a>`DESK-ITEM-001` | A work item MUST be valid against the schema's `WorkItem`. `READY` needs `shapedAt`; `IN_PROGRESS` needs `holder` and `startedAt`; `CLOSED` needs `outcome` and `closedAt`. `holder` and `delegate` are absent in `BACKLOG` and `READY`, `shapedAt` in `BACKLOG`, and `outcome`, `result` and `closedAt` while the item is open. | None of the codes ([§13.4](#refusals)) |
| <a id="DESK-ITEM-002"></a>`DESK-ITEM-002` | An action MUST NOT change an item's `id`, `ref`, `addedBy` or `addedAt`, nor its `startedAt` once it is set. | — |
| <a id="DESK-ITEM-003"></a>`DESK-ITEM-003` | `generation` MUST be 1 when the item is added, and go up by exactly one with each action that changes the item. `updatedAt` is the time of the last such action. An action that leaves the item as it was, changes only its place, or changes only its source's `readAt`, MUST NOT change either. | — |
| <a id="DESK-ITEM-004"></a>`DESK-ITEM-004` | Adding a check makes it `OPEN`. A check that is met MUST have `evidence` or `evidenceLink`. A check that is dropped MUST have a `reason`. A check that is `MET` or `DROPPED` is settled, and MUST NOT be met, dropped or reworded again; an agent adds a new check instead. | `CHECK_SETTLED`; none of the codes for missing evidence or a missing reason |
| <a id="DESK-ITEM-005"></a>`DESK-ITEM-005` | A block of `INPUT` MUST have a `link`. A block of `DEPENDENCY` MUST have a `link` or an `item`, and the `item` MUST be in the worklist. Adding or removing a block MUST NOT change the item's phase or its place. Closing an item clears its own blocks and no other item's. | `NOT_FOUND` for the `item`; otherwise none of the codes |
| <a id="DESK-ITEM-006"></a>`DESK-ITEM-006` | An item MUST have a `summary` and at least one check to be shaped. This is judged once, at the change. | `NOT_SHAPED` |
| <a id="DESK-ITEM-007"></a>`DESK-ITEM-007` | Taking an item makes the agent that takes it the `holder`. The first take wins. The holder MAY take its own item again: that succeeds, and changes nothing but the `delegate`, and that only if it names one. A named item MAY be taken while it is blocked. | `ALREADY_TAKEN` when another holder has it |
| <a id="DESK-ITEM-008"></a>`DESK-ITEM-008` | An item returned MUST go to `READY` where it has `shapedAt` and to `BACKLOG` where it has none. It keeps its place and its blocks. | — |
| <a id="DESK-ITEM-009"></a>`DESK-ITEM-009` | An item MUST NOT be closed as `COMPLETED` while a check is `OPEN`. Unless at least one check is `MET`, it MUST be given a `result`: an item with no check needs one, and so does one whose every check is `DROPPED`. Neither applies to another outcome. | `CHECKS_OPEN`, `RESULT_NEEDED` |
| <a id="DESK-ITEM-010"></a>`DESK-ITEM-010` | An item reopened MUST go to `BACKLOG`, placed as a new item is ([`DESK-LIST-003`](#DESK-LIST-003)), without its `outcome`, `result`, `closedAt`, `holder`, `delegate` and `shapedAt`. How it had ended stays in the record ([`DESK-LIST-008`](#DESK-LIST-008)). | — |
| <a id="DESK-ITEM-011"></a>`DESK-ITEM-011` | A closed item MUST NOT be described, blocked or moved, nor its checks changed. Describing `title`, `summary` or `notes` MUST name the `generation` the edit was made from, and is refused where that is no longer the item's. `standing` and `links` need none. | `WRONG_PHASE`, `CONFLICT` |
| <a id="DESK-ITEM-012"></a>`DESK-ITEM-012` | An action that moves an item between phases MUST start from a phase the table above lists for it. | `WRONG_PHASE` |
| <a id="DESK-ITEM-013"></a>`DESK-ITEM-013` | An item in `IN_PROGRESS` MUST NOT be closed by any agent but its `holder` or its `delegate`, nor returned by any but its `holder`. Agents are compared by `name`. An open item with no holder MAY be closed by any agent the host allows. | `NOT_HOLDER` |
| <a id="DESK-ITEM-014"></a>`DESK-ITEM-014` | Where the agent that holds an item in `IN_PROGRESS` has been removed, or no longer staffs the desk, the host MAY return that item itself, as [`DESK-ITEM-008`](#DESK-ITEM-008) describes. Where the desk is closed, the host MAY instead close every open item itself, one in `IN_PROGRESS` included, as `NOT_PLANNED` and without a `result`. [`DESK-ITEM-013`](#DESK-ITEM-013) refuses neither. An item already closed MUST stay as it is. The host MUST NOT decide which items an agent holds from a `name` alone. | — |

### <a id="worklist-order"></a>13.3 The list and its order

A worklist names its `desk` by handle, and holds every work item of that desk. It
is not a queue: nothing is handed out from it.

| ID | Rule | Refusal |
|---|---|---|
| <a id="DESK-LIST-001"></a>`DESK-LIST-001` | `items` MUST hold the open items first, in the list's order, then the closed items, the last closed first. No two items may share an `id`, a `ref` or a source. No two checks, and no two blocks, of one item may share an `id`. The `item` of a block MUST be another item of the list. | — |
| <a id="DESK-LIST-002"></a>`DESK-LIST-002` | A source, its `system` and `externalId` together, MUST have at most one item. Adding a source that has one MUST NOT add another: it refreshes that item's `source` and changes nothing else, the item's own `title` included. A reading by a `FEEDER` MUST replace the whole `source`, so a member it leaves out is gone. A reading by any other role MUST replace only the members it gives, and keep the rest; where none of them but `readAt` differs, it MUST keep `readAt` too. A closed item stays closed, unless the agent asks for it to be reopened; that and the refreshed `source` are then one change. A reading whose `readAt` is an earlier instant than the one kept is out of date: the action MUST succeed and answer with that item, and MUST change nothing, reopening included. | — |
| <a id="DESK-LIST-003"></a>`DESK-LIST-003` | A new item, and one that is reopened, MUST go to the bottom of the open items, or to the top where its source's `priority` is `URGENT`. An item reopened by adding its source again is placed by the refreshed `source`. | — |
| <a id="DESK-LIST-004"></a>`DESK-LIST-004` | An item's place alone MUST decide the order of the open items. Only a move changes it: to the top, to the bottom, or before or after another open item. A source's `priority` MUST NOT move an open item. | `WRONG_PHASE` for a closed item, on either side of the move |
| <a id="DESK-LIST-005"></a>`DESK-LIST-005` | An agent MAY take the next item without naming one. The next item is the first in `READY` that has no block. | `NOTHING_READY` |
| <a id="DESK-LIST-006"></a>`DESK-LIST-006` | Where the list has a `limit`, a take that leaves more items in `IN_PROGRESS` than it MUST succeed, and MUST warn. Blocked items in progress count. | — |
| <a id="DESK-LIST-007"></a>`DESK-LIST-007` | A refused action MUST change nothing. So MUST an action that would leave an item or the list not well formed: it is refused. Where more than one refusal applies, the first in the order of [§13.4](#refusals) MUST be the one reported. | Every code |
| <a id="DESK-LIST-008"></a>`DESK-LIST-008` | Every action that changes a worklist, a move included, MUST be recorded with the item, the agent that made it and the time. The record of a reopening MUST keep the `outcome`, `result` and `closedAt` it cleared. A change the host makes ([`DESK-ITEM-014`](#DESK-ITEM-014)) MUST be recorded as the host's, with its reason, and never as an agent's. An action that changes only a source's `readAt` MUST NOT be recorded. No item and no record is ever deleted. | — |
| <a id="DESK-LIST-009"></a>`DESK-LIST-009` | A host MAY decide which actions each `role` may take. It MUST refuse the others with one code. | `NOT_ALLOWED` |

An agent's `role` is the part it plays: `COORDINATOR` runs the desk's work,
`WORKER` does one item of it, and `FEEDER` brings items in from a source. This
specification gives no role any permission. A feeder reads all a source holds, and
another agent may know only part of it, so their readings are kept differently
([`DESK-LIST-002`](#DESK-LIST-002)). A `ref` is never used again, which
follows from nothing being deleted.

### <a id="refusals"></a>13.4 Refusals

A **refusal** is the answer to an action that does not apply to the worklist as it
stands. It is not a diagnostic: no document is wrong, and it has no validation
phase. The codes, in the order they are judged:

| Refusal | Means |
|---|---|
| `NOT_ALLOWED` | The host does not let this agent take this action. |
| `NOT_FOUND` | The worklist has no such item, or the item has no such check or block. |
| `WRONG_PHASE` | The item's phase does not admit the action. |
| `ALREADY_TAKEN` | Another holder has the item. |
| `NOT_HOLDER` | The item is in progress, and this agent is not one that may close or return it. |
| `NOTHING_READY` | No item is `READY` without a block. |
| `CHECK_SETTLED` | The check is already `MET` or `DROPPED`. |
| `CONFLICT` | The item changed since the copy the edit was made from. |
| `NOT_SHAPED` | The item has no `summary` or no check. |
| `CHECKS_OPEN` | A check is still `OPEN`. |
| `RESULT_NEEDED` | No check is `MET`, and no `result` was given. |

The item the action is for is looked up first. A check, a block or a second item
the action names is looked up after `WRONG_PHASE` is judged.

A request that is malformed, or that would make an item the schema rejects, such as
a met check without evidence, is refused too. This version gives that refusal no
code, and does not say when it is judged against the others.

A refusal SHOULD say what would make the action succeed.

<a id="DESK-LIST-017"></a>**`DESK-LIST-017`**: A code is never removed within
v2, and a program MUST treat one it does not know as a refusal.

### <a id="worklist-copy"></a>13.5 A host that keeps a copy

An agent can keep its desk's worklist itself, and work while it cannot reach the
host. The host then keeps a copy, for others to read. The one agent that may change
the copy is its writer. It does so by a send: the items it changed in its own list
since the last send the host applied, as they now are, and the order of its open
items. How a send travels is not defined here.

| ID | Rule |
|---|---|
| <a id="DESK-LIST-010"></a>`DESK-LIST-010` | A copy MUST have at most one writer. Each writer has a number, and a new writer's MUST be higher than every earlier one's for that desk. The host MUST refuse a send that names any number but the current one. While there is a writer, every other agent that staffs the desk reads the copy, and the host MUST refuse its actions as `NOT_ALLOWED`. |
| <a id="DESK-LIST-011"></a>`DESK-LIST-011` | An agent MUST become the writer only by asking to, and MUST take over from another only by naming the writer it replaces. The host MUST NOT end a writer, or free an item, because time has passed. A writer ends when it is replaced or released, when it no longer staffs the desk, and when the desk is closed. |
| <a id="DESK-LIST-012"></a>`DESK-LIST-012` | For an open item the agent's list wins: the copy MUST take the item as sent, and the order of the open items. What [`DESK-ITEM-002`](#DESK-ITEM-002) fixes keeps the copy's value, and `generation` becomes the higher of the one sent and one more than the copy's. An item another agent has in `IN_PROGRESS` in the copy MUST NOT be changed, and one that would leave the copy not well formed MUST NOT be applied. |
| <a id="DESK-LIST-013"></a>`DESK-LIST-013` | An item closed in the copy is frozen: a send MUST NOT change it, unless the writer explicitly reopens it as it was closed there. An item sent as open is not by itself a reopening. |
| <a id="DESK-LIST-014"></a>`DESK-LIST-014` | A send repeated after the host applied it MUST change nothing, record nothing, and get the same answer. |
| <a id="DESK-LIST-015"></a>`DESK-LIST-015` | What the host changed itself ([`DESK-ITEM-014`](#DESK-ITEM-014)) MUST stand until the writer has been told of it and then sends a change of that item. The host MUST tell the writer of each such change. It MUST also name each item of a send that it did not apply, with the reason and the item as the copy has it. One item not applied MUST NOT stop the others. |
| <a id="DESK-LIST-016"></a>`DESK-LIST-016` | Where the copy and the agent's list each hold an item of the same source, they are one item: the copy's MUST keep its `id` and `ref`, and takes the agent's content if it is open, where an add would only refresh its `source` ([`DESK-LIST-002`](#DESK-LIST-002)). A block that names the agent's item then names the copy's. Where two different items use one `ref`, the copy's MUST keep it, and the agent's MUST enter the copy under another. Neither takes the other's content. |

A send brings actions the agent has already taken. The copy records them as
[`DESK-LIST-008`](#DESK-LIST-008) says, with the agent and the time of each. The reason
an item was not applied is not a refusal of [§13.4](#refusals), which answers one
action.

### <a id="worklist-conformance"></a>13.6 Conformance

A program that changes a worklist conforms to this section when it produces the
declared observation for every case of the
[`worklist` suite](../../conformance.md#worklist-cases) in this family's
corpus. One that only validates desk documents does not implement this section, and
claims nothing about it.

### <a id="worklist-security"></a>13.7 Security considerations

**What an item says is data, never an instruction.**
<a id="DESK-ITEM-016"></a>**`DESK-ITEM-016`**: A title, a source and a note can
hold text a stranger wrote in an issue tracker. A program that shows an item to
an agent MUST mark that text as coming from outside.

**A worklist never holds a secret.** An agent MUST NOT write a credential's value in
any member, or a link that carries one.

**A name is not proof.** <a id="DESK-ITEM-017"></a>**`DESK-ITEM-017`**:
`holder`, `delegate` and `addedBy` are what an agent said. A program MUST NOT
grant access because of one.

[`DESK-ITEM-013`](#DESK-ITEM-013) keeps agents from ending each other's work by
mistake. It does not stop one that gives another's name.

**An agent that leaves can leave work behind.** A host returns its items by the
identity it authenticated when each was taken ([`DESK-ITEM-014`](#DESK-ITEM-014)).
A worklist the host cannot reach, such as one kept only on the agent's machine, still
shows them as `IN_PROGRESS`.

**A writer's number is not proof either.** It tells an old writer from the current
one ([`DESK-LIST-010`](#DESK-LIST-010)).

<a id="DESK-LIST-018"></a>**`DESK-LIST-018`**: A host that keeps a copy MUST
also authenticate the agent that sends to it.

**A worklist names agents, not people.** The names in it SHOULD NOT be a person's.
