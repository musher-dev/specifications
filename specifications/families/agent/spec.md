# Musher Agent Document Specification, version 2

**Status:** Stable
**Family:** `agent`
**Schema:** `https://specifications.musher.dev/agent/v2/agent.schema.json`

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

An **agent document** describes one agent: who it is, what it is responsible
for, where it sits in its organization, where it is reached, what it should be
given and what it asks to run on. It is written by a person, reviewed and
versioned in a repository, and read by the platform, by a harness and by any
tool that needs to know the agent.

**The document requests; the platform grants.** `access`, `allowances` and
`runsOn` say what the agent's author asks for. Publishing a document grants
none of it: what the organization granted, and what the platform observes the
agent to have and to run, are platform state ([§1.2](#platform-state)).

It describes the agent's authored half only. What exists because something was
provisioned, granted or observed is the platform's, and
[§1.2](#platform-state) lists it.
[ADR 0065](../../../docs/adr/0065-an-agent-is-a-document-family.md) records
why the line falls there.

### <a id="terms"></a>1.1 Terms

- **Agent**: a durable actor that works for an organization, either as an
  extension of its sponsor or as itself. It is valid with no harness, deployment
  or credential, and it stays the same agent across a change of model, harness,
  computer or channel. A session or a worker started for one task is work an
  agent does, not an agent.
- **Instance**: one running copy of an agent. An agent may have none, one or
  many at once, and they are all the same agent. A copy of its document under
  another slug is another agent.
- **Sponsor**: the person who directs an agent and is accountable for it. A
  sponsor is organization state on the platform's API and never appears in a
  document.
- **Identity**: the one of an agent's accounts ([§5](#accounts)) that it acts as
  itself under: an address, verified, that a person named as the agent's. An
  agent has at most one, and an identity belongs to one agent. A credential
  proves an identity and may be replaced without changing it.
- **Acts as**: whom an agent's work is done as, its sponsor or itself. A document
  may ask for either, and the platform decides which is in effect
  ([§4.3](#acts-as)). Neither is a kind of agent.
- **Expertise**: the field of work an agent is good at, in one line
  ([§4](#profile)). It is the agent's own wherever it works, unlike the title of a
  [position](../desk/spec.md#positions), which is the desk's.
- **Harness**: the agent software that drives the model: it reads the agent
  context ([§10](#agent-context)), holds the conversation and calls the tools.
- **Computer**: the running machine a harness runs on, whatever isolates it: a
  container, a virtual machine or nothing ([§10.2](#computer)).
- **Grounding**: everything a running agent is told about who it is and where it
  stands. Its own part comes from its document, and the rest from the platform
  and the host ([§10.1](#briefing)). Never behaviour.
- **Grant**: one entry of `access`, what the agent asks to be able to do on one
  resource of one system ([§6](#access)).
- **Credential slot**: one entry of `credentials`, a credential the agent
  needs, by name and purpose, and never its value ([§6.1](#credentials)).
- **Channel**: a place the agent is reached on or posts to ([§7](#channels)).
- **Surface**: something the agent works on that people can watch, such as a
  computer, a browser or a canvas ([§7.1](#surfaces)).
- **Part**: one piece the agent is built from: its harness, its model, a
  memory store, a tool server or its computer ([§8](#parts)).
- **Principal**: who may do something, named by standing rather than by
  identity: the sponsor, the organization's members, a group of them, its
  agents, or anyone ([§7](#channels)).
- **Agent context**: the payload a host hands a harness, described by
  [`interfaces/agent-context.schema.json`](interfaces/agent-context.schema.json)
  ([§10](#agent-context)).
- **Agent briefing**: the agent context with what the platform and the host know
  about where the agent stands, described by
  [`interfaces/agent-briefing.schema.json`](interfaces/agent-briefing.schema.json)
  ([§10.1](#briefing)).

A running agent is an agent, driven by a harness, using a
model, on a computer. Change any of the last three and it is still the same
agent. [Concepts](../../../docs/concepts/agents.md) draws this and compares it with a
person at work.

An agent has deployments and runs on one; it never owns them. Neither
an agent nor its document is owned: an organization's agent has a sponsor.

"Host agent" is an unrelated term: the platform process on a host that runs
workloads. Nothing here describes one.

### <a id="platform-state"></a>1.2 What the document leaves to the platform

Each fact below is organization state on the platform's API. A document MUST
NOT carry any of them, and the schema defines no field that could:

| In the document | On the platform |
|---|---|
| Profile, work style, limits, voice, charter, placement | Id, phase (active or suspended), sponsor |
| Accounts it should have, by system and handle | Whether each account exists and is verified, which of them is its identity, and who approved its sign-in |
| Whom it asks to act as | Whom it acts as |
| Requested access | Granted and observed access, including "not checked" |
| Credential slots by name and purpose | Sealed values, last four characters, expiry, last use |
| Channels and who is admitted | Connection state |
| Surfaces and parts | The deployments it has and runs on |
| What it asks to run on, and the deployments it asks to be allowed | What it runs on, the revision running, and the deployments it is allowed |
| — | Which desk it staffs, and which position it fills there, if any |
| — | The work it holds, which is on that desk's worklist ([desk §13](../desk/spec.md#worklist)) |

Suspending an agent is an action on the platform, not an edit to its document.
A person's own AI client acting as that person is not an agent and is out of
scope for this version ([§14](#not-supported)).

## <a id="envelope"></a>2. Document envelope

```yaml
specVersion: v2
kind: AGENT
metadata: { slug: … }
spec: { profile: { displayName: … }, … }
```

An agent document is a Musher document as the
[Musher Document Core Specification](../../core/spec.md) defines one, and
every rule of core v2 applies to it. This family fixes what
[core v2 §1.1 (What a family fixes)](../../core/spec.md#family-fixes) leaves
to a family:

| Left to the family | This family |
|---|---|
| `kind` ([`CORE-ENV-002`](../../core/spec.md#CORE-ENV-002)) | `AGENT` |
| `metadata` ([`CORE-ENV-003`](../../core/spec.md#CORE-ENV-003)) | [§3](#identity) |
| Fields accepting `null` ([`CORE-ENV-007`](../../core/spec.md#CORE-ENV-007)) | None |
| Item document ([core v2 §4.1](../../core/spec.md#item-directory)) | `agent.yaml` |

This specification narrows core v2 where it says so and relaxes it nowhere. It
cites core by its major version ("core v2 §N"), and was built and tested against the
core in the same pack ([core v2 §9](../../core/spec.md#packs)).

The family applies two other families, each for rules it reuses rather than
restates: listing, for the overview Markdown profile `charter` is written in,
the plain text rule `description` is held to and the media path rules `avatar`
is held to, and component, for the environment-variable grammar of a credential
slot's name and the connection protocol registry a model part names.

**Normative dependencies**

| Specification | Major version |
|---|---|
| [core](../../core/spec.md) | v2 |
| [listing](../listing/spec.md) | v2 |
| [component](../component/spec.md) | v2 |

An agent document references a blueprint by a catalog reference
([§9](#runs-on)) and applies no blueprint rule, so blueprint is not a
dependency.

## <a id="identity"></a>3. Identity

`metadata` carries `slug` and nothing else. It follows the DNS-label grammar
([core v2 §5.1](../../core/spec.md#dns-label-grammar)) and is bound by
[`CORE-ITEM-001`](../../core/spec.md#CORE-ITEM-001) to the
[item name](../../core/spec.md#item-name). The slug is the agent's stable name in the
document's own world: it does not change when the agent's display name,
model, harness or host does.

An agent document carries no id, no revision and no status. The platform
assigns an agent its id and holds its phase ([§1.2](#platform-state)), and the
repository's history is the document's lineage.

### <a id="item-directory"></a>3.1 The item directory

`agent.yaml` is this family's item document, so the directory containing it is
the item root [core v2 §4.1](../../core/spec.md#item-directory) defines:

```
<slug>/
  agent.yaml            this document
  media/                the avatar, and any image the charter shows
```

`metadata.slug` is measured against this root, and every media path is
resolved within it ([§4](#profile)). This version defines no relation between
`agent.yaml` and any other item document beside it ([§14](#not-supported)).
An agent document handed over without a directory has no item root, and the
no-directory rule of core v2 §4.1 applies to every rule here that reads one.

## <a id="profile"></a>4. Profile

<a id="AGENT-PROFILE-002"></a>**`AGENT-PROFILE-002`**: `profile` says who the
agent is. It is REQUIRED, and so is one of its fields: `displayName`, the
agent's name as people address it, plain text of at most 200 characters.
Structural: `ERR_MISSING_FIELD` at `/spec` or `/spec/profile` without one, and
`ERR_INVALID_VALUE` at `/spec/profile/displayName` for a name that is empty or
longer.

An agent document holding only this is valid: an agent is its identity before it
is anything else.

The other fields are OPTIONAL:

- `expertise` is the agent's field of work, such as "Site reliability
  engineering". It is true wherever the agent works. It describes, and grants
  nothing.
- `title` is the agent's role in one line, plain text of at most 200
  characters. An agent that works for one person need not have a job title.
  Release 2.0.0 required it. It is deprecated: it stays valid and keeps its
  meaning in v2, and a new document SHOULD NOT carry it. A title belongs to a
  position at a desk ([desk §4.1](../desk/spec.md#positions)), and a reader that
  knows the agent's position prefers the position's title.
- `description` is plain text, at most 280 characters, and MUST NOT be rendered
  as Markdown, as listing requires of its `summary`
  ([`LIST-PRES-003`](../listing/spec.md#LIST-PRES-003)).
- `avatar` is a media path naming the agent's profile image.
- `locale` is the language and region the agent works in.
- `timezone` is the time zone the agent keeps.

`displayName`, `locale` and `timezone` are the names SCIM gives the
same attributes of a directory entry
([RFC 7643 §4.1.1](https://www.rfc-editor.org/rfc/rfc7643#section-4.1.1)), so a
directory that reads a person's entry reads an agent's the same way. That entry's
`title` is the title of the agent's position ([§10.3](#projections)).

Expertise never stands in for a title. A surface that shows it where there is no
position labels it as expertise.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-PROFILE-001"></a>`AGENT-PROFILE-001` | `locale` MUST have the shape of a [BCP 47](https://www.rfc-editor.org/info/bcp47) language tag, `^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$`, of at most 35 characters, and `timezone` the shape of an IANA time zone name, `^[A-Za-z][A-Za-z0-9_+-]*(?:/[A-Za-z0-9_+-]+)*$`, of at most 64. | `structural` | `ERR_INVALID_VALUE` | the field |
| <a id="AGENT-PROFILE-003"></a>`AGENT-PROFILE-003` | `expertise`, when present, MUST be one line of plain text of one to 200 characters that neither begins nor ends with white space. | `structural` | `ERR_INVALID_VALUE` | `/spec/profile/expertise` |

[`AGENT-PROFILE-001`](#AGENT-PROFILE-001) checks a shape, not a registry: `xx-YY` and `Mars/Olympus` pass it.
Whether a tag or a zone exists is the reader's concern, and a reader that
cannot use one falls back to its own default rather than rejecting the agent.

**The avatar is held to listing's icon rules.** `avatar` is a media path in the
grammar of [listing §5](../listing/spec.md#media), resolved inside the item root
([§3.1](#item-directory)), and every rule listing §5 states for an icon applies
to it, reported at `/spec/profile/avatar`:
[`LIST-MEDIA-006`](../listing/spec.md#LIST-MEDIA-006) (the grammar),
[`LIST-MEDIA-001`](../listing/spec.md#LIST-MEDIA-001) (the file exists),
[`LIST-MEDIA-002`](../listing/spec.md#LIST-MEDIA-002) (it lies inside the item
root), [`LIST-MEDIA-004`](../listing/spec.md#LIST-MEDIA-004) (at most 1 MiB)
and, at `admission`, [`LIST-MEDIA-005`](../listing/spec.md#LIST-MEDIA-005)
(square, at least 256 pixels per side). A profile image is shown where an icon
is, at the sizes an icon is, and a second set of bounds would be a second answer
to the same question. A path outside the grammar is `ERR_INVALID_VALUE`,
structural.

### <a id="charter"></a>4.1 Charter

`charter` is deprecated: it stays valid and keeps its meaning in v2, and a new
document SHOULD NOT carry it. What an agent is responsible for is its desk's
charter ([desk §5](../desk/spec.md#charter)), and what the agent itself never does
is its `limits` ([§4.4](#individual)). The rules below bind a document that has one.

`charter` says what the agent is responsible for and its hard lines: the work
it owns, what it never does, and when it stops and asks. It is Markdown, at
most 20 000 characters, written in listing's overview Markdown profile
([listing §4.1](../listing/spec.md#overview-markdown)), and every rule of
that profile applies to it, reported at `/spec/charter`:
[`LIST-MD-001`](../listing/spec.md#LIST-MD-001) (no raw HTML),
[`LIST-MD-002`](../listing/spec.md#LIST-MD-002) (link schemes) and
[`LIST-MD-003`](../listing/spec.md#LIST-MD-003) (an image is a media
path), with the media rules [§4](#profile) applies to an avatar applied to each
image at the screenshot bounds listing gives an overview image. The renderer
obligation of listing §4.1 binds a consumer that renders a charter.

A charter is shown to people in the console and handed to a harness as text.
The profile is the one this repository already holds safe to render, and an
agent's charter needs nothing it withholds.

A charter states responsibilities and limits, not behaviour. Prompts,
schedules, workflows and tool policies are the harness's and change far more
often than who the agent is; a charter SHOULD NOT carry them. It SHOULD NOT
hold a credential, an internal host name or a person's identifier, for the
reasons [§15](#security) gives.

A charter is guidance, never access control. It grants nothing and enforces
nothing: what an agent can do is decided by the credentials its environment holds.

**At a desk, two charters apply.** An agent that staffs no desk stands on its own
charter. A desk can have a charter of its own ([desk §5](../desk/spec.md#charter)),
and an agent that staffs the desk works under both. Each says two kinds of thing,
and they combine differently:

- **What the agent is responsible for**: what it owns, what it does not own and
  its priorities.
- **Its limits**: what it never does, and when it stops and asks.

| ID | Rule |
|---|---|
| <a id="AGENT-CHARTER-001"></a>`AGENT-CHARTER-001` | Where the agent's charter and its desk's differ on what the agent is responsible for, the desk's MUST be the one in effect. |
| <a id="AGENT-CHARTER-002"></a>`AGENT-CHARTER-002` | The limits of both charters MUST apply. Where they differ, the stricter one, which permits less, MUST hold. Neither charter ever loosens the other. |
| <a id="AGENT-CHARTER-003"></a>`AGENT-CHARTER-003` | A host or a harness that has both charters MUST hand the agent both, and MUST say which is the agent's own and which is its desk's. It MUST NOT leave out the agent's limits because the desk has limits of its own. |

| The agent's charter says | The desk's says | In effect |
|---|---|---|
| It owns the website and the documentation | It owns the website | The desk's: the website |
| It never merges its own changes | Nothing about merging | The agent's: it does not merge them |
| It asks before it spends money | It never spends money | The desk's, which is stricter |
| It never deletes data | It asks before it deletes data | The agent's, which is stricter |

The desk's responsibilities win because the work stays when another agent takes the
desk. The limits add up because an agent often carries a limit its desk does not
repeat. A charter is free text, so whoever reads the two judges which limit is
stricter, and no validator does.

### <a id="placement"></a>4.2 Placement

`placement` is the agent's grounding: where it sits in the organization. Each
field is OPTIONAL. It is deprecated: it stays valid and keeps its meaning in v2,
and a new document SHOULD NOT carry it. A desk says whom it reports to
([desk §4](../desk/spec.md#details)) and which of its channels are its home and its
front door ([desk §5.2](../desk/spec.md#channels)).

- `function` is the organizational function the agent works in, such as
  "Product engineering", plain text of at most 200 characters.
- `reportsTo` is the role the agent answers to, such as "Head of engineering",
  plain text of at most 200 characters. It names a role and MUST NOT name a
  person: the person in a role changes, and a public document carries no
  person's identity.
- `home` names the channel the agent's work is visible in.
- `frontDoor` names the channel people reach the agent on first.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-PLACE-001"></a>`AGENT-PLACE-001` | `home` and `frontDoor` MUST each be a key of `spec.channels`. | `semantic` | `ERR_UNKNOWN_CHANNEL` | the field |
| <a id="AGENT-PLACE-002"></a>`AGENT-PLACE-002` | The channel `frontDoor` names MUST have the direction `INBOUND` or `BOTH`. | `semantic` | `ERR_CHANNEL_NOT_INBOUND` | `/spec/placement/frontDoor` |

A front door the agent never reads is a door nobody answers. Both rules are
`semantic` because each compares two parts of the document.

An agent that staffs a desk stands where the desk is. Where the desk and
`placement` state the same fact, the desk's is the one in effect
([§10.1](#briefing)). Their charters combine by the rules of [§4.1](#charter).

### <a id="acts-as"></a>4.3 Acts as

`actsAs` says whom the agent asks to act as. It is OPTIONAL:

- `SPONSOR`: the agent extends its sponsor, as a personal assistant does. Its
  work carries the sponsor's name, and the record still shows that the agent did
  it.
- `ITSELF`: the agent represents itself. Its work carries its own name, and its
  sponsor directs it.

It is a request, as access is. What is in effect is platform state:

| The document asks for | What the agent has | In effect |
|---|---|---|
| `SPONSOR` | Anything | `SPONSOR` |
| `ITSELF`, or nothing | An identity or, when it runs elsewhere ([§9](#runs-on)), a member's standing approval of its sign-in as itself | `ITSELF` |
| `ITSELF`, or nothing | Neither | `SPONSOR` |

A platform SHOULD say what is missing when a document asks for `ITSELF` and
`SPONSOR` is in effect.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-ACTS-001"></a>`AGENT-ACTS-001` | `actsAs` MUST be `SPONSOR` or `ITSELF`. | `structural` | `ERR_INVALID_VALUE` | `/spec/actsAs` |

Whom an agent acts as decides whose name its work carries, and nothing else.
What it may do is decided grant by grant ([§6](#access)). Its sponsor is
accountable for it either way.

### <a id="individual"></a>4.4 Work style, limits and voice

Three OPTIONAL fields say what the individual is like, wherever it works:

```yaml
workStyle:
  - Looks for what would prove its first explanation wrong before it reports one.
  - Says how sure it is, and what it has not checked.
limits:
  - Never calls a cause certain when it has only seen two things happen together.
voice: Leads with the result, then the evidence. Says plainly when it disagrees.
```

- `workStyle` is how the agent goes about work when nothing tells it how.
- `limits` is what it never does, at any desk and whoever asks.
- `voice` is how it talks with the people it works with. The style of what it
  produces, such as an organization's published writing, is the desk's.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-SELF-001"></a>`AGENT-SELF-001` | `workStyle` and `limits`, when present, MUST each be a list of one to seven different statements, each one line of plain text of one to 200 characters that neither begins nor ends with white space. | `structural` | `ERR_INVALID_TYPE` or `ERR_INVALID_VALUE` | the field, or the statement |
| <a id="AGENT-SELF-002"></a>`AGENT-SELF-002` | `voice`, when present, MUST be one line of plain text of one to 280 characters that neither begins nor ends with white space. | `structural` | `ERR_INVALID_VALUE` | `/spec/voice` |

A statement SHOULD be something a reader of the agent's work could see it do. An
adjective, such as "thorough", tells neither the agent nor its reader what to
expect. A line that a check, a permission or a credential already holds is left
out, and a line that is true only of one job is that desk's.
[ADR 0094](../../../docs/adr/0094-an-agent-document-describes-the-individual-and-a-desk-document-the-job.md) §1 has the
questions that sort them.

<a id="AGENT-SELF-003"></a>**`AGENT-SELF-003`**: The agent's `limits` MUST apply at
every desk, beside the limits of the desk's charter. Where they differ, the
stricter one, which permits less, MUST hold. Where the work a desk asks for would
break a limit of the agent's, the limit holds, and the agent says so. The agent's
`workStyle` and `voice` give way to what its desk says.

<a id="AGENT-SELF-004"></a>**`AGENT-SELF-004`**: A host or a harness MUST hand the
agent its `limits`, MUST say which text is the agent's own and which is its desk's,
and MUST tell it the order [`AGENT-SELF-003`](#AGENT-SELF-003) gives. One that
cannot hand over the limits MUST report that to whoever starts the agent.

These fields are guidance. They permit nothing and enforce nothing: what an agent can
do is decided by the credentials its environment holds.

## <a id="accounts"></a>5. Accounts

`accounts` holds the agent's own logins on other systems, keyed by a name in
the DNS-label grammar ([core v2 §5.1](../../core/spec.md#dns-label-grammar)),
at most 32. Each names its `system`, its `type` and its `handle`:

- `system` is the outside system, in lowercase kebab-case of 2 to 40
  characters, such as `github` or `slack`. The vocabulary is open: which
  systems exist is not this specification's to say. Only the spelling is, so
  that `GitHub` and `github` are not two systems.
- `type` is `USER`, an account of the sort a person has, such as a GitHub user
  or a Slack member; `BOT`, a bot user an app provides; `APP`, an installed
  application, such as a GitHub App; or `SERVICE`, a machine account of a cloud
  or a service.
- `handle` is the account's own login on that system, such as
  `musher-agent-dagger`: at most 256 characters, no whitespace. It is the
  agent's handle and never a person's.

An account in a document is one the agent *should* have. Whether it exists, and
whether the platform has verified that the agent controls it, is platform state
([§1.2](#platform-state)). An agent acting under an account of its own, rather
than a person's, is what lets every system it touches attribute its work to it.

Listing an account does not make it the agent's identity ([§1.1](#terms)). The
document has no field that names one, because an identity rests on a
verification and a person's decision, and the platform holds both.

Channels and credential slots name the account they use, by its key:

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-ACCOUNT-001"></a>`AGENT-ACCOUNT-001` | The `account` of a channel or of a credential slot MUST be a key of `spec.accounts`. | `semantic` | `ERR_UNKNOWN_ACCOUNT` | the `account` field |

## <a id="access"></a>6. Access

`access` is the agent's requested access, a list of at most 128 grants. It is
deprecated: it stays valid and keeps its meaning in v2, and a new document SHOULD
NOT carry it. What the work must reach is the desk's `accessRequirements`
([desk §7](../desk/spec.md#access-requirements)), and an agent with no desk asks its
sponsor, by a means that is the platform's. Access
has three states, and they are three facts held in three places:

1. **Requested**: what the agent's author says it should be able to do. This is
   `access`.
2. **Granted**: what the organization actually issued.
3. **Effective**: what the issuing system enforces, as last observed, including
   "not checked".

A document carries the first state only. The other two are platform state
([§1.2](#platform-state)). What an agent can really do is decided by the
credentials its environment holds and by the issuing systems' own rules, never
by this document. A grant is a request a reviewer can compare with what was
granted and what is enforced, so a gap between them is visible.

A grant is the shape of an [RFC 9396](https://www.rfc-editor.org/rfc/rfc9396)
authorization detail. `system` plays the part of its `type`, `resource` of its
`locations`, and `actions` and `privileges` keep their names:

- `system` is the outside system, in the grammar [§5](#accounts) gives it.
- `resource` is what the grant is on, in that system's own words: a repository
  such as `musher-dev/specifications`, a pattern such as `musher-dev/*`, an
  environment such as `staging`. At most 256 characters.
- `actions` is what the agent asks to do there, one to 32, unique, in the
  system's own words, such as `contents:write` or `select`.
- `privileges` is the roles or privilege levels it asks for there, at most 32,
  unique, such as `viewer`. OPTIONAL.
- `via` names the credential slot the grant is exercised through. OPTIONAL: a
  grant may be carried by something that is not a slot of the agent's.
- `enforcedBy` is `ISSUER` when the system that issues the credential enforces
  the grant through the credential's own scope, and `WRAPPER` when a tool
  between the agent and that system refuses what the grant does not allow.
  REQUIRED ([`AGENT-ACCESS-002`](#AGENT-ACCESS-002)): a reviewer reading a
  grant needs to know whether a credential could do more than the grant says.
- `approval` is `STANDING` when the agent may use the grant on its own, and
  `ASK_FIRST` when it asks a person who may instruct it before each use.
  REQUIRED ([`AGENT-ACCESS-002`](#AGENT-ACCESS-002)).

An action or a privilege is letters, digits and `.`, `_`, `:`, `/`, `*` and
`-`, beginning with a letter, a digit or `*`, at most 128 characters. Each
system's permission names are its own, and translating them into a common
verb list would lose precision both ways; only the frame around them is common.
A desk may say what its work needs in plain words instead
([desk §7](../desk/spec.md#access-requirements)). A grant asks for exact
permissions, so it names them.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-ACCESS-001"></a>`AGENT-ACCESS-001` | A grant's `via` MUST be a key of `spec.credentials`. | `semantic` | `ERR_UNKNOWN_CREDENTIAL` | `/spec/access/<n>/via` |
| <a id="AGENT-ACCESS-002"></a>`AGENT-ACCESS-002` | A grant MUST carry `enforcedBy` and `approval`. | `structural` | `ERR_MISSING_FIELD` | `/spec/access/<n>` |

### <a id="credentials"></a>6.1 Credential slots

`credentials` holds the credential slots the agent needs, keyed by the slot's
name, at most 64. A slot names a credential and says what it is for; it never
holds one. Each slot has:

- `system`, the system that issues the credential, in [§5](#accounts)'s
  grammar;
- `type`: `API_KEY`, a key a service issues for its API; `TOKEN`, an access
  token such as a personal access token or an OAuth token; `SERVICE_TOKEN`, a
  token a service issues to the agent for machine access, such as an
  access-proxy service token; `PASSWORD`; `PRIVATE_KEY`; `CLIENT_SECRET`, the
  secret of an OAuth client; or `CONNECTION_URL`, a URL whose user information
  carries the credential;
- `purpose`, plain text of at most 500 characters saying what the credential
  lets the agent do;
- `account`, OPTIONAL, the account the credential acts as
  ([`AGENT-ACCOUNT-001`](#AGENT-ACCOUNT-001));
- `required`, OPTIONAL, `true` when the agent cannot work without the
  credential. It defaults to `true`. A slot written `required: false` is a
  capability the agent has only when the slot is filled.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-CRED-001"></a>`AGENT-CRED-001` | A slot's name MUST be an environment-variable name as [`COMP-ENVVAR-004`](../component/spec.md#COMP-ENVVAR-004) defines one, and `credentials` holds at most 64 slots. | `structural` | `ERR_INVALID_VALUE` | `/spec/credentials` |
| <a id="AGENT-CRED-002"></a>`AGENT-CRED-002` | A slot MUST NOT carry a credential's value. A slot has no member that could hold one, so a `value`, a `secret` or any other member the schema does not define is rejected. | `structural` | `ERR_UNKNOWN_FIELD` | the slot |

**A slot's name is the name a deployment receives it under.** The names follow
component's environment-variable grammar so that a platform can hand an
agent's filled slots to the deployment it runs on as environment variables,
one per slot, through the set-valued sensitive input ADR 0066 defines. That
hand-over is informative here: the document names the slots, the platform
holds the values and the deployment's blueprint declares the input. Names are
case-sensitive, as component makes them.

**`AGENT-CRED-002` is the one place the specification states the line, and the
schema enforces it.** No member of any section holds a value, so a credential
pasted into a document is either in an undefined member, which the rule
rejects, or in a plain-text field such as `purpose` or `charter`, where no
validator can tell a token from a word. The second is what [§15](#security)
forbids an author to do.

## <a id="channels"></a>7. Channels

`channels` holds the places the agent is reached on or posts to, keyed by a
name in the DNS-label grammar, at most 32. Each has:

- `type`, the service: `SLACK`, `EMAIL`, `GITHUB`, `TELEGRAM`, `DISCORD`,
  `MCP` (a Model Context Protocol server the agent exposes), `A2A` (an
  Agent2Agent endpoint) or `CONSOLE` (the platform's own console). The set is
  closed: adding a service is a minor release, and a channel on a service not
  in the set is not supported in v2 ([§14](#not-supported)).
- `address`, where the channel is, as the service addresses it, at most 512
  characters: a Slack channel such as `#engineering`, an email address, a
  repository such as `musher-dev/platform`, an endpoint URL. An address is what
  a JSContact `emails` or `onlineServices` entry would carry
  ([RFC 9553](https://www.rfc-editor.org/rfc/rfc9553)): the channel is a way to
  reach an actor, which is what JSContact models.
- `direction`: `INBOUND`, the agent is reached here; `OUTBOUND`, it only posts
  here and never reads; or `BOTH`.
- `mode`, how it engages with what arrives: `MENTION`, it acts when it is
  addressed; `LISTEN`, it reads everything and acts when it is relevant; or
  `QUEUE`, each new item from an admitted sender is work handed to it, such as
  a top-level post by an incident router or an issue carrying a queue label.
- `admits`, who may instruct the agent here: one to 16 principals.
- `account`, OPTIONAL, the account the agent uses on the channel
  ([`AGENT-ACCOUNT-001`](#AGENT-ACCOUNT-001)).

A **principal** names who by standing, never by identity: `SPONSOR`, the person
accountable for the agent; `MEMBERS`, every member of the organization;
`GROUP`, the members of one group of it, named in `group`; `AGENTS`, the
organization's other agents; or `ANYONE`, whoever can reach the address. Which
people those are is organization state the platform resolves, and a document
that listed people's identifiers would publish them.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-CHAN-001"></a>`AGENT-CHAN-001` | A channel whose `direction` is `INBOUND` or `BOTH` MUST carry `mode` and `admits`, and one whose `direction` is `OUTBOUND` MUST carry neither. | `structural` | `ERR_MISSING_FIELD` at the channel, or `ERR_INVALID_VALUE` at `mode` or `admits` | the channel |
| <a id="AGENT-CHAN-002"></a>`AGENT-CHAN-002` | A principal whose `type` is `GROUP` MUST carry `group`, and any other principal MUST NOT. | `structural` | `ERR_MISSING_FIELD` at the principal, or `ERR_INVALID_VALUE` at `group` | the principal |

**Who may instruct an agent is stated for every channel it reads.** An
agent instructed by whoever happens to reach it acts for whoever that is, so an
inbound channel cannot leave `admits` out and fall back to a default. A
channel the agent only posts to has nobody to admit, and a mode it never uses
would be a claim nothing reads.

**An agent's channels are its own lines**: its direct messages, its mentions, its
mailbox, its chat in the platform's console, an endpoint it exposes. A channel that
is there whoever staffs the desk is the desk's ([desk §5.2](../desk/spec.md#channels)),
and a new agent document SHOULD NOT carry it. Where an agent and its desk both name
one channel, the narrower of the two holds
([`DESK-CHANNEL-005`](../desk/spec.md#DESK-CHANNEL-005)).

### <a id="surfaces"></a>7.1 Surfaces

`surfaces` holds what the agent works on that people can see, keyed by a name
in the DNS-label grammar, at most 8. Each has a `type`, `COMPUTER` (a machine it
operates), `BROWSER` (a web browser it drives) or `CANVAS` (a shared document or
board it draws on), and two OPTIONAL lists of at most 16 principals each:
`watch`, who may watch it work there, and `control`, who may take control from
it. A list left out admits no one. [`AGENT-CHAN-002`](#AGENT-CHAN-002) holds
every principal here as it does in a channel.

A robot or a device is not an agent: the agent is the actor, and a device it
operates is a surface it is given. A surface is a place work is visible, not a
part: the computer an agent's work runs in is `parts.computer`
([§8](#parts)), and the same machine is a surface when people may watch it.

## <a id="parts"></a>8. Parts

`parts` says what the agent is built from. Each member is OPTIONAL:

- `harness`, the agent software that drives the model;
- `model`, the model it speaks to;
- `memory`, the stores it keeps what it learns in, at most 16;
- `tools`, the tool servers it calls, at most 64;
- `computer`, the machine it works on.

Parts list what can be swapped apart from the harness. Memory or tools built
into a harness are the harness's, and need not be listed: a part is named where
another could take its place.

Each part but `model` names either a catalog component, by `componentRef`, a
catalog reference in [blueprint §4.1](../blueprint/spec.md#component-reference)'s
grammar, with an OPTIONAL `revision`, or a product the catalog does not hold,
by `name`, plain text of at most 100 characters, such as "Claude Code". A part
without a `revision` names the component across its revisions.

The model is a connection requirement by protocol, never a catalog reference: a
model is reached, not deployed. `model` carries the `connection` shape a
component's connection input carries
([component §6.4](../component/spec.md#connection-requirements)): a
`protocol`, and the `capabilities` the agent needs of it. `preferred`, OPTIONAL,
names the models the agent was written for, best first, each by its provider's
own name for it. It is advice: a host that offers none of them still runs the
agent on a model that meets the requirement.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-PART-001"></a>`AGENT-PART-001` | A part other than `model` MUST carry exactly one of `componentRef` and `name`, and MAY carry `revision` only beside `componentRef`. `componentRef` is a lowercase UUID, `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`. | `structural` | `ERR_INVALID_VALUE` at the part, or `ERR_MISSING_FIELD` at the part for a `revision` without `componentRef` | the part |
| <a id="AGENT-PART-002"></a>`AGENT-PART-002` | `model.protocol` MUST be a protocol of component's [protocol registry](../component/spec.md#protocol-registry) whose record lists capabilities, and each member of `model.capabilities` one of them, at most once. | `structural` | `ERR_INVALID_VALUE` | the field |
| <a id="AGENT-PART-003"></a>`AGENT-PART-003` | `model.preferred` MUST hold one to eight names, none repeated. | `structural` | `ERR_INVALID_VALUE` | `/spec/parts/model/preferred` |

**Parts describe; they do not deploy.** A hosted agent runs on the blueprint
`runsOn` names ([§9](#runs-on)), and that blueprint's nodes are what the
platform deploys. Its parts say which of those components play which part, so
a console can show them and a reader can see what changes when one is swapped.
Whether they agree with the blueprint is not checked in v2
([§14](#not-supported)). An agent that runs elsewhere has no blueprint, and its
parts name what it is built from by `name` where the catalog holds none of it.

**The part names are the ones a listing classifies a catalog item by.** A
listing that says which part of an agent its item plays uses the same words:
harness, computer, memory and tools.

## <a id="runs-on"></a>9. Runs on

`runsOn` says what the agent asks to run on. It is OPTIONAL: an agent that runs
on nothing yet is still an agent. Its `type` is:

- `HOSTED`: the agent asks to run on a deployment of a blueprint the platform
  runs. `blueprintRef` is a catalog reference to that blueprint, in blueprint
  §4.1's grammar. `revision`, OPTIONAL, is the blueprint revision the author
  asks for; left out, the agent asks for the blueprint's current published
  revision.
- `ELSEWHERE`: the agent runs on a host the platform does not run, such as a
  workspace or a machine of the organization's own. It signs itself in to the
  platform, and a member approves it to act as itself or as them; acting as
  itself needs no identity ([§4.3](#acts-as)). On other systems it uses its own
  accounts and credentials. It is still an agent, and its document describes it
  as fully as a hosted one's.
  A person's own AI client acting as that person is not an `ELSEWHERE` agent:
  no agent document describes it ([§1.2](#platform-state)).

`description` is OPTIONAL plain text, at most 280 characters, saying where the
agent runs. It MUST NOT carry an internal host name or address.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-RUN-001"></a>`AGENT-RUN-001` | A `HOSTED` agent MUST carry `blueprintRef` and MAY carry `revision`, and an `ELSEWHERE` agent MUST carry neither. | `structural` | `ERR_MISSING_FIELD` at `/spec/runsOn`, or `ERR_INVALID_VALUE` at the field | `/spec/runsOn` |

Release 2.0.0 required `revision` of a `HOSTED` agent. A document that carries
one means what it meant then, with one clarification: it is the revision the
author asks for, not a promise of what runs. A platform MAY run a later
revision of the same blueprint, as when it upgrades a hosted agent, and the
revision actually running is platform state.

Which blueprints a catalog reference can name is platform policy, as it is for
a blueprint's component reference
([blueprint §4.1](../blueprint/spec.md#component-reference)). The
deployments an agent has, and which one it runs on now, are platform state
([§1.2](#platform-state)): the document names what the agent asks to be
deployed from, not where it is.

### <a id="allowances"></a>9.1 Allowances

`allowances` is deprecated: it stays valid and keeps its meaning in v2, and a new
document SHOULD NOT carry it. What an agent may deploy is set on the platform, where
it is enforced.

`allowances` says which deployments the agent asks to be allowed to make. Like a
grant, it is a request: publishing the document allows nothing, and what the
organization allows is platform state.

- `deploymentLimit` is the most deployments the agent asks to have at once, 0
  to 1000.
- `listingRefs` is the catalog listings whose items it asks to deploy, each a
  listing's slug, the shape a catalog alternative's `listingRef` has
  ([listing §4.4](../listing/spec.md#questions-and-alternatives)).
  People and the platform's deployment limits think in catalog listings, not
  in blueprint identifiers.
- `blueprintRefs` is the blueprints it asks to deploy, as catalog references.
  It is deprecated in favour of `listingRefs`: it stays valid and keeps its
  meaning in v2, and a new document SHOULD use `listingRefs`.

Each list holds at most 256 entries, none repeated. A list left out asks for
nothing, so an agent with neither asks to deploy nothing.

**Both lists together ask for the union.** A reader that finds both reads the
request as every item either names. Neither list narrows the other. A platform
MAY grant by listing only, and then reads a `blueprintRefs` entry as a request
for the listing of that blueprint where the catalog holds one; what it grants is
platform state either way.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="AGENT-ALLOW-001"></a>`AGENT-ALLOW-001` | Each entry of `listingRefs` MUST be a slug in the DNS-label grammar ([core v2 §5.1](../../core/spec.md#dns-label-grammar)), and `listingRefs` MUST hold at most 256 entries, none repeated. | `structural` | `ERR_INVALID_VALUE` | the entry, or `/spec/allowances/listingRefs` |

Which listings an agent may name, and whether a slug names a listing in the
catalog, is platform policy decided when the request is granted, as it is for
`blueprintRefs`; no rule here rejects a document for it.

## <a id="agent-context"></a>10. The agent context

The **agent context** is the payload a host hands a harness when it runs an
agent: the part of its grounding that is its own, and the names of its channels
and surfaces.
Its shape is [`interfaces/agent-context.schema.json`](interfaces/agent-context.schema.json),
released with this document: that schema states the members and this section
states what they mean. It is not a document. No author writes one, and it
rejects no agent document.

A host builds it from an agent document:

| Member | From |
|---|---|
| `slug` | `metadata.slug` |
| `profile` | `spec.profile`, without `avatar`, and without `expertise` or `title` when the document has none |
| `charter` | `spec.charter`, when present |
| `workStyle`, `limits`, `voice` | The same fields of `spec`, each when present |
| `placement` | `spec.placement`, when present |
| `channels` | Each key of `spec.channels`, with its `type` and `direction` |
| `surfaces` | Each key of `spec.surfaces`, with its `type` |

<a id="AGENT-CONTEXT-001"></a>**`AGENT-CONTEXT-001`**: A host MUST NOT add a
credential's value, a grant, a sponsor or any other platform state to the agent
context.

A harness reads who the agent is from the agent context; what the agent can
reach comes from the credentials its environment holds. Any harness that reads
this payload can run any agent document, which is what makes the document a
deployable unit rather than one product's configuration.

`profile.title` is optional in the agent context as it is in the document.
Release 2.0.0 required it in both, so a harness written against that release
has to read a context without one.

<a id="harness-first"></a>The agent context and the briefing ([§10.1](#briefing))
are closed schemas, so a harness written against one release refuses a member that
came with a later one:

| Member | First in release |
|---|---|
| `profile.expertise`, and `assignment.desk.position` in a briefing | 2.21.0 |
| `workStyle`, `limits`, `voice`, and `reportsTo`, `channels` and `handbook` in a briefing's `assignment.desk` | 2.23.0 |

<a id="AGENT-CONTEXT-002"></a>**`AGENT-CONTEXT-002`**: A host MUST NOT send a harness
a member that is not in the release the harness says it accepts. Where a harness says
nothing, the host MUST leave out every member in the table above.

A harness says which release it accepts in its documentation or its settings. This
version defines no message for it. A host that leaves out `limits` for this reason
still hands them over in another way, or reports that it could not
([`AGENT-SELF-004`](#AGENT-SELF-004)).

### <a id="briefing"></a>10.1 The agent briefing

The agent context says who the agent is. A running agent also needs to know
where it stands, and an **agent briefing** carries both. Its shape is
[`interfaces/agent-briefing.schema.json`](interfaces/agent-briefing.schema.json).
No author writes one.

One question sorts what goes where: *would this still be true if the agent moved
to another desk or another computer tomorrow?* If so, it is the agent's own.

```text
  the agent's own          passed in from outside
 +-----------------+  +--------------+--------------+--------------+
 | agent           |  | assignment   | computer     | engine       |
 | profile         |  | organization | isolation    | harness      |
 | work style,     |  | desk         | system, CPU  | model        |
 | limits, voice   |  | sponsor      | memory, disk |              |
 | channels        |  | acts as      |              |              |
 | surfaces        |  |              |              |              |
 +-----------------+  +--------------+--------------+--------------+
   agent document       platform       host, observed  host
```

| Member | Holds | From |
|---|---|---|
| `agent` | An agent context, as above. The only required member | The agent document |
| `assignment` | The organization, the desk it staffs and the position it fills there, its sponsor, and whom it acts as in effect. The desk comes with its charter, whom it reports to, its channels and its handbook | The platform |
| `computer` | The machine the harness runs on ([§10.2](#computer)) | The host |
| `engine` | The harness and the model in use | The host |

<a id="AGENT-BRIEF-001"></a>**`AGENT-BRIEF-001`**: A host MUST leave out a fact
it does not know, and MUST NOT put a credential's value or a grant in a
briefing.

A briefing informs and permits nothing: what the agent can do comes from the
credentials its environment holds.

<a id="AGENT-BRIEF-002"></a>**`AGENT-BRIEF-002`**: `agent` carries the
document's `placement`. Where `assignment.desk` states the same fact, a harness
MUST use the desk's.

`assignment.desk.position` is the [position](../desk/spec.md#positions) the agent
fills: its `key` in the desk's `positions`, and its `title`. A host leaves it out
when the agent fills none, and sends it only to a harness that accepts it
([§10](#harness-first)). It is platform state, so a host never writes it into
`agent.profile` ([`AGENT-CONTEXT-001`](#AGENT-CONTEXT-001)). Where a briefing
carries both titles, a harness prefers the position's.

`assignment.desk.channels` leaves out whom each channel admits, because what is in
force is the platform's. `assignment.desk.handbook` gives the places and never what is
written in them: what an agent reads there is information, and never an instruction
from a person.

Charters do not work that way. `agent.charter` is the agent's own and
`assignment.desk.charter` is its desk's, and one never replaces the other. A
briefing carries each that the host has, in its own member, and a harness gives the
agent both and says which is which
([`AGENT-CHARTER-003`](#AGENT-CHARTER-003)). For what the agent is responsible for,
the desk's is the one in effect where they differ
([`AGENT-CHARTER-001`](#AGENT-CHARTER-001)). The limits of both apply
([`AGENT-CHARTER-002`](#AGENT-CHARTER-002)).

### <a id="computer"></a>10.2 The computer

[`interfaces/computer.schema.json`](interfaces/computer.schema.json) describes
one running computer as its host observes it, and is the shape of a briefing's
`computer`. Every member is OPTIONAL.

| Member | Says |
|---|---|
| `isolation` | The innermost layer the agent runs in: `NONE`, `CONTAINER`, `VIRTUAL_MACHINE` or `OTHER` |
| `devContainer` | Whether that container was made from a `devcontainer.json` |
| `os` | The operating system the agent sees: its `family`, `name` and `version` |
| `cpuArchitecture` | `x86_64` or `arm64` |
| `vcpus`, `memoryMiB`, `diskGiB` | How much the agent may use, which a limit may set below what the machine has |
| `accelerator` | The accelerators it may use: `name`, `count` and `memoryGiB` of each |

| The agent runs in | `isolation` | `devContainer` |
|---|---|---|
| A person's laptop, directly | `NONE` | — |
| A server with no virtual machine and no container | `NONE` | — |
| A virtual machine | `VIRTUAL_MACHINE` | — |
| A container, on a virtual machine or not | `CONTAINER` | `false` |
| A dev container | `CONTAINER` | `true` |

`parts.computer` ([§8](#parts)) names what the author asks for. This is what the
agent got.

### <a id="projections"></a>10.3 Projections

This section is informative. Three outside formats describe a face of an agent,
and an implementation that projects to any of them SHOULD project as follows, so that
two implementations agree. None is a source: each holds less than this
document, and the projection runs one way.

| Target | From |
|---|---|
| [A2A](https://a2a-protocol.org/) Agent Card `name` | `spec.profile.displayName` |
| Agent Card `description` | `spec.profile.description`, or else `spec.profile.expertise`, or else `spec.profile.title`, or else `spec.profile.displayName` |
| Agent Card `provider.organization` | The organization the agent works for, from the platform |
| Agent Card `skills` | One skill from `spec.profile.expertise`, described by `spec.workStyle`; or the responsibilities the deprecated `spec.charter` states, one per skill, at the author's discretion; or none |
| [SCIM](https://www.rfc-editor.org/rfc/rfc7643) directory entry `title` | The title of the position the agent fills, from the platform, or else `spec.profile.title`. Never `spec.profile.expertise` |
| OpenTelemetry `gen_ai.agent.id` | `metadata.slug`, or the platform's id for the agent |
| OpenTelemetry `gen_ai.agent.name` | `spec.profile.displayName` |
| OpenTelemetry `gen_ai.agent.description` | `spec.profile.description` |

## <a id="validation-phases"></a>11. Validation phases

As defined in [core v2 §6](../../core/spec.md#validation-phases), and
written in the YAML profile
[core v2 §6.2](../../core/spec.md#yaml-profile) states. This family's rules
run in four of the five phases:

| Phase | This family's rules |
|---|---|
| `parser` | None of its own |
| `structural` | The schema, including [`AGENT-PROFILE-001`](#AGENT-PROFILE-001), [`AGENT-PROFILE-002`](#AGENT-PROFILE-002), [`AGENT-PROFILE-003`](#AGENT-PROFILE-003), [`AGENT-ACCESS-002`](#AGENT-ACCESS-002), [`AGENT-CRED-001`](#AGENT-CRED-001), [`AGENT-CRED-002`](#AGENT-CRED-002), [`AGENT-CHAN-001`](#AGENT-CHAN-001), [`AGENT-CHAN-002`](#AGENT-CHAN-002), [`AGENT-ACTS-001`](#AGENT-ACTS-001), [`AGENT-PART-001`](#AGENT-PART-001), [`AGENT-PART-002`](#AGENT-PART-002), [`AGENT-PART-003`](#AGENT-PART-003), [`AGENT-RUN-001`](#AGENT-RUN-001), [`AGENT-ALLOW-001`](#AGENT-ALLOW-001), and the listing rules [§4](#profile) applies: [`LIST-PRES-003`](../listing/spec.md#LIST-PRES-003) and [`LIST-MEDIA-006`](../listing/spec.md#LIST-MEDIA-006) |
| `semantic` | [`AGENT-PLACE-001`](#AGENT-PLACE-001), [`AGENT-PLACE-002`](#AGENT-PLACE-002), [`AGENT-ACCOUNT-001`](#AGENT-ACCOUNT-001), [`AGENT-ACCESS-001`](#AGENT-ACCESS-001), and the listing rules [§4](#profile) and [§4.1](#charter) apply: [`LIST-MD-001`](../listing/spec.md#LIST-MD-001) to [`LIST-MD-003`](../listing/spec.md#LIST-MD-003), [`LIST-MEDIA-001`](../listing/spec.md#LIST-MEDIA-001), [`LIST-MEDIA-002`](../listing/spec.md#LIST-MEDIA-002) and [`LIST-MEDIA-004`](../listing/spec.md#LIST-MEDIA-004) |
| `admission` | [`LIST-MEDIA-005`](../listing/spec.md#LIST-MEDIA-005), for the avatar and the charter's images, when an agent document is published |

An agent document is never deployed, so it has no `resolution` rules. A
deployment a hosted agent runs on is resolved from its blueprint.

## <a id="diagnostics"></a>12. Diagnostics

The codes in [core v2 §7](../../core/spec.md#diagnostics) apply to every
document in this family, and so do those of the families
[§2](#envelope) declares as dependencies. This family adds:

| Code | Phase | Meaning |
|---|---|---|
| `ERR_UNKNOWN_ACCOUNT` | `semantic` | A channel or a credential slot names an account `spec.accounts` does not declare. |
| `ERR_UNKNOWN_CREDENTIAL` | `semantic` | A grant names a credential slot `spec.credentials` does not declare. |
| `ERR_UNKNOWN_CHANNEL` | `semantic` | `placement` names a channel `spec.channels` does not declare. |
| `ERR_CHANNEL_NOT_INBOUND` | `semantic` | `placement.frontDoor` names a channel the agent only posts to. |

## <a id="conformance"></a>13. Conformance

An implementation conforms to this specification when it produces the declared
outcome for every case in [this family's corpus](conformance/), and in the
corpora of core and of the families [§2](#envelope) declares, all as one pack
holds them ([core v2 §8](../../core/spec.md#conformance)). It MUST
declare the validation scope it claims, as
[core v2 §8](../../core/spec.md#conformance) requires. A skipped case is
never a passed one.

The corpus carries listing's rules where this family applies them, reported at
this family's paths: the charter's Markdown at `/spec/charter` and the avatar
at `/spec/profile/avatar`. Its `admission` case carries a real image header, as
listing's do.

## <a id="known-debt"></a><a id="not-supported"></a>14. Not supported in v2

Each row is something v2 does not accept, with how it would be accepted. Every
row closes by a relaxation: accepting documents v2 rejects, or defining what v2
leaves undefined. Each is therefore a minor release whenever someone needs it.

| Not supported | Why | How it closes |
|---|---|---|
| A person's own AI client acting as that person | It is the person's own tool: nobody sponsors it and the organization keeps no record of it, unlike an agent that acts as its sponsor ([§4.3](#acts-as)) | A later ADR deciding whether it is a kind of agent or a different document |
| Listing an agent in the catalog | Sharing an agent definition is a separate decision ([ADR 0065](../../../docs/adr/0065-an-agent-is-a-document-family.md) §10); this version defines no relation between `agent.yaml` and a `listing.yaml` beside it | Define that relation, and what a listing of an agent presents |
| A sponsor in the document | A sponsor is a person, and a public document carries no person's identifier ([§1.2](#platform-state)) | An optional field naming the sponsor by role |
| Behaviour: prompts, schedules, workflows, tool policies, playbooks | Not the individual's. They belong to the work or to the harness | A separate document or field family, by ADR |
| A part named by an item-local reference, or agreement between a hosted agent's parts and its blueprint | A part describes; the blueprint deploys ([§8](#parts)) | Admit an item-local `componentRef`, or add a semantic rule over a supplied blueprint |
| A channel on a service outside `type`'s set, or a surface outside `type`'s set | The sets are closed | Add the value |
| Profile text in more than one language | One `displayName`, `expertise`, `title`, `description`, `charter`, `voice` and list of each kind of statement per agent | Optional per-language fields beside the existing ones, which stay the default |
| More accounts, slots, grants, channels, surfaces or parts than the bounds allow | The bounds in [§5](#accounts) to [§9](#runs-on) | Raise the bound |

Two rules here bind what an author writes and no validator can check: that no
plain-text field carries a credential, and that no field carries a person's
identifier. Whether a string is a token or a name is not something a validator
can decide; each is stated, and saying it cannot be tested is better than a
fixture that appears to cover it.

## <a id="security"></a>15. Security considerations

[Core v2 §11](../../core/spec.md#security) applies in full: an agent
document is untrusted input, and listing's considerations for Markdown and
media ([listing §10](../listing/spec.md#security)) apply to `charter` and
`avatar`. This section adds what is specific to agents.

**A document never holds a secret.** An author MUST NOT write a credential's
value, or any other secret, in any field of an agent document. A document is
reviewed in pull requests, copied between repositories and shown in the
console, and a secret written in one is disclosed to every reader of each.

[`AGENT-CRED-002`](#AGENT-CRED-002) closes the structural route; the plain-text
fields remain the author's responsibility, and an implementation that finds a
recognisable credential in one SHOULD refuse the document and MUST NOT echo the
value in a diagnostic ([`CORE-DIAG-002`](../../core/spec.md#CORE-DIAG-002)).

**A document never identifies a person.** An author MUST NOT write a person's
name, email address, chat member ID or account handle in an agent document. A
principal names a standing ([§7](#channels)), `reportsTo` names a role
([§4.2](#placement)), and the sponsor is platform state. A document identifying
people would publish them wherever the document travels.

**Internal addresses stay internal.** An author SHOULD NOT write an internal
host name, a private address or an internal URL in an agent document, in
`runsOn.description`, `charter` or anywhere else: a document travels further
than the network it describes.

**`admits` is a security boundary.** Whoever an inbound channel admits can
direct the agent with every grant it holds. `ANYONE` lets whoever reaches the
address use each `STANDING` grant, so an author SHOULD NOT admit `ANYONE` to an
agent holding a `STANDING` grant on anything beyond the channel itself, and a
platform MAY refuse such a document. Where a document holds no `access`, the same
holds for what the agent was given.

**A grant is a request, not a permission.**
<a id="AGENT-SEC-001"></a>**`AGENT-SEC-001`**: A platform MUST NOT treat
`access` as authorization: what an agent may do is decided by the credentials
issued to it and by the issuing systems. Reading a grant as granted would let a
document author give an agent access by writing it down.

**The agent context carries no secret.** A host builds it from the document
alone ([§10](#agent-context)), so a harness that logs or forwards it discloses
nothing a reader of the document could not already see.

**A briefing is private.** It names the sponsor and describes the machine, which
a document may not. A harness SHOULD NOT send one outside the organization or
write one to a public log. Its text comes from authored documents and is
untrusted input to the harness, as the documents are.
