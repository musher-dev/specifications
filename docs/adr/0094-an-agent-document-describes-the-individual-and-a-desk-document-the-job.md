# ADR 0094: An agent document describes the individual, and a desk document the job

- **Status:** Accepted
- **Date:** 2027-01-02
- **Supersedes:** [ADR 0088](0088-an-agents-charter-and-its-desks-combine-and-the-limits-of-both-apply.md) §1, §2, §5,
  an agent's charter beside its desk's
- **Refines:** [ADR 0065](0065-an-agent-is-a-document-family.md) §4, §5,
  declared access, and the sections of an agent document
- **Refines:** [ADR 0068](0068-an-agent-document-requests-and-the-platform-grants.md) §2, §6, requested access and allowances
- **Refines:** [ADR 0072](0072-a-desk-is-a-document-family.md) §4, §7,
  the sections of a desk, and what changes in the agent document
- **Refines:** [ADR 0077](0077-a-desk-says-what-success-looks-like-and-where-it-is-met.md) §2,
  a desk channel says who may instruct
- **Refines:** [ADR 0084](0084-a-briefing-tells-a-running-agent-where-it-stands.md) §1, §2,
  which layer holds the charter and the channels
- **Refines:** [ADR 0092](0092-a-title-belongs-to-a-position-at-a-desk.md) §4, when `title` is removed
- **Refines:** [ADR 0093](0093-what-a-blueprint-an-agent-and-a-computer-template-each-hold.md) §2,
  an agent names a blueprint in `runsOn` alone
- **Relies on:** [ADR 0065](0065-an-agent-is-a-document-family.md) §3, the authored and the provisioned
- **Relies on:** [ADR 0005](0005-platform-divergence-reconciliation.md) §1, validation never tightens within a major

## Context

The agent family was designed before the desk. An agent document therefore
describes two things at once: an individual, and the job it was given. The desk
family arrived later and describes the job again. A released field cannot be
removed within a major, so each decision since has added a rule about which copy
wins. None has moved the fact.

The result is hard to write and hard to trust. Whom the agent reports to, its home, its
front door and the access it asks for can each be written in both documents, and nothing
shows when the two differ.

[ADR 0084](0084-a-briefing-tells-a-running-agent-where-it-stands.md) §1 already has
the right question: *would this still be true if the agent moved to another desk or
computer tomorrow?* It then files the charter and the channels under identity, where
the question does not put them.

[ADR 0088](0088-an-agents-charter-and-its-desks-combine-and-the-limits-of-both-apply.md)
kept the agent's charter because some limits were only there, and because an agent with
no desk had nothing else. We sorted every limit in five charters in use, 25 in all:

| What the limit turned out to be | Lines |
|---|---|
| Already enforced, by a required check, a review rule or what the credential allows | 6 |
| Already a rule for every agent in the organization | 3 |
| Already on the desk | 12 |
| The desk's, and missing from it | 2 |
| The agent's own, true at any desk | 2 |

So the charter repeated 21 lines and misplaced 2. The last 2 are professional
standards: never report an estimate as a measured number, and never skip a failing
check. Their desks say them too, and would lose nothing if the agent left. The agent
would, because an agent document has no place for them but a charter. §6 answers the
second reason.

## Decision

### 1. Five questions say where a line goes

Ask them in this order, and stop at the first yes.

1. **Does a check, a permission or a credential hold it?** Then it is in neither document.
   If one could and does not yet, build it. Until it exists, the desk says the line.
2. **Is it a fact about now**, such as who fills a position, what was given or what
   works? Then it is platform state, and no document holds it.
3. **Is it true of every agent in the organization?** Then it is the organization's rule,
   and is in neither document.
4. **Would the agent keep to it at a desk that does different work?** Then it is the
   agent's.
5. **Otherwise it is about the work**, and is the desk's.

A professional standard answers yes to question 4, even where the desk needs it of anyone
who staffs it. "Never loosens a failing test to make a change pass" is the agent's. A desk
whose work is the tests may say it as well, because it has to hold when the agent changes.

An author who publishes an agent for others to use knows neither their checks nor their
organization. What questions 1 and 3 would take away stays on the desk that author writes,
and whoever adopts it takes it out.

### 2. An agent document says what the individual is like

Three OPTIONAL fields join the agent's `spec`.

```yaml
spec:
  profile:
    displayName: Robin
    expertise: Site reliability engineering
  workStyle:
    - Looks for what would prove its first explanation wrong before it reports one.
    - Says how sure it is, and what it has not checked.
  limits:
    - Never calls a cause certain when it has only seen two things happen together.
  voice: Leads with the result, then the evidence. Says plainly when it disagrees.
```

| Field | Says | Shape |
|---|---|---|
| `workStyle` | How it goes about work when nothing tells it how | At most 7 statements, each one line of plain text of at most 200 characters |
| `limits` | What it never does, at any desk and whoever asks | The same |
| `voice` | How it talks with the people it works with. The style of what it produces is the desk's | One line of plain text of at most 280 characters |

Each statement is a behaviour that someone reading the agent's work could see, not an
adjective. Occupational research draws the same line for people: O*NET describes a work
style as a tendency of the worker, apart from what the occupation requires. For agents
the evidence favours behaviours. Prompts that name a trait
[change how a model describes itself more than what it does](https://arxiv.org/abs/2509.03730),
and [claiming to be an expert does not make its answers more accurate](https://arxiv.org/abs/2311.10054).

The agent context and the agent briefing carry all three.

### 3. Limits always hold, and the rest gives way

| When they differ | What holds |
|---|---|
| A limit of the agent's and one of its desk's | Both apply, and the stricter holds |
| The agent's limit and the work its desk asks for | The limit. The agent says so, and the work goes to someone else |
| The agent's work style or voice and anything its desk says | The desk's |

All of it is guidance. It permits nothing and enforces nothing, and what an agent can do
is decided by the credentials its environment holds.

[ADR 0088](0088-an-agents-charter-and-its-desks-combine-and-the-limits-of-both-apply.md)
§3 and §4 stand: whatever starts an agent hands over what the agent's document says and
what its desk's says, and names which is which. It also tells the agent the order above.
A model given two instructions that contradict each other
[may pick either one](https://code.claude.com/docs/en/memory).

### 4. What the agent document stops carrying

Agent v2 marks these deprecated, and agent v3 removes them.

| Field | Where the fact goes |
|---|---|
| `profile.title` | The title of the position the agent fills |
| `charter` | The desk's `charter`. What was the agent's own becomes `limits` or `workStyle` |
| `placement` | The desk: its name, its `reportsTo`, and how its channels are used |
| `access` | The desk's `accessRequirements`. What was given, through which credential and enforced by whom, is platform state |
| `allowances` | Platform state: a limit is set where it is enforced |
| A channel the agent shares with others | The desk's `channels` |

No schema can tell the last row, so it is a rule for authors. Agent v3 keeps `channels`.

What relied on these fields moves with them. An A2A Agent Card takes its `skills` from
`workStyle` and `expertise`, or has none. The rule against admitting `ANYONE` to an agent
with a standing grant reads what the agent was given. The desk specification states for
itself the bounds and the permission grammar it borrows from the agent's today.

An agent keeps the channels that reach it and no one else: its direct messages, its
mentions, its mailbox, its chat in the platform's console, and an endpoint it exposes. A
desk names only channels that are there whoever staffs it.

The agent keeps its accounts and credential slots, because they are its own logins, and
each slot's `purpose` says what it is for.

### 5. What a desk document gains

All of it is OPTIONAL and fits desk v2.

- **How a channel is used.** `usedAs` says that a channel is the desk's `FRONT_DOOR`,
  where work is asked for, its `HOME`, where its news goes, or both.
- **How the agent engages there.** `mode` and `admits` have the names and meanings they
  have on an agent's channel. A desk channel that leaves `admits` out says nothing about
  who may instruct, and a host MUST NOT read that as admitting anyone. Like an agent's, it is a
  request and a security boundary. Editing a desk MUST NOT by itself widen who may instruct
  an agent: the platform puts a wider `admits` in force only once the agent's sponsor
  accepts it. Where the agent and its desk name one channel, the narrower holds.
- **A handbook.** `handbook` lists the places where the desk keeps what the next holder
  needs, such as runbooks, decisions and incident write-ups. Each has a `name`, what it
  `keeps`, when to write there (`writeWhen`), and an OPTIONAL `link`.

An agent's own memory is lost when it is replaced. What the work depends on is
therefore written in the desk's handbook, as it would be for a person. A handbook
entry points to a place. It holds none of the knowledge, and it gives no access. What is
written there never loosens a limit and is never a person's go-ahead.

### 6. An agent with no desk

It has no job on record. It does what its sponsor asks, and its limits hold. When it
needs access it asks its sponsor, and how is the platform's. An agent that has one named
job, as an agent offered to others does, comes with a desk that says it.

### 7. In what order

1. **Agent v2 and desk v2 gain the new fields**, and the briefing's desk gains
   `reportsTo`, the channels and the handbook. The fields in §4 are marked deprecated,
   and keep their meaning. For a v2 document that has a charter, the rules
   `AGENT-CHARTER-001` to `AGENT-CHARTER-003` go on applying.
2. **Whatever starts agents tells them their desk**: whom it reports to, its channels
   and the agent's position. Until then, removing the agent's copy would leave a running
   agent knowing less than it does today.
3. **Agent v3 removes the five named fields in §4**, nothing else, and retires agent v2. A v2 document that uses none
   of them becomes a v3 document by changing `specVersion`.

[ADR 0092](0092-a-title-belongs-to-a-position-at-a-desk.md) §4 said that removing `title`
was not on its own a reason for a new major. This record is that reason.

### 8. What is not decided here

- **Playbooks, and the first job of an agent offered to others.** Both belong to the work
  and not to the agent. Their shape is a later decision, and until then neither has a place
  in a document.
- **A sender that is neither a member nor an agent**, such as an alerting service that
  posts work in a desk's channel. `admits` has no principal for one.
- **The relation between an agent document and a desk document in one folder**, as an
  agent offered with its job would need.

This answers [#430](https://github.com/musher-dev/specifications/issues/430), which asked
where a persona belongs: in the three fields of §2. There is no `persona` field.

## Alternatives considered

**Keep both charters, and the rule that combines them.** It breaks nothing. Rejected
because the count above shows what the second charter is used for, and because every
author has to decide which of two places a line goes in.

**Seat, assignment and grant as document families.** Rejected. A seat is what a
subscription is billed by. Who fills a position and what was granted change without an
author, so a document of either would be wrong as soon as it was written.

**A `capabilities` section.** Rejected because the word already means protocol features,
model features, operating-system privileges and, in some systems, the authority itself.
What an agent knows is its `expertise`, what the work needs is an access requirement, and
what was given is platform state. Any agent may ask for access, so asking describes none.

**One free text about the agent**, as some harnesses read from a file. The easiest to
write. Rejected because nobody could tell a limit from a preference, which is what is
wrong with the charter.

**Principles as a fourth field**, for how an agent chooses when no rule applies. Rejected
because an author would have three similar lists to choose between. A principle that shows
in the work is a statement of work style.

**Keep `access` for an agent with no desk.** Rejected because the document would hold a
field that counts only some of the time.

**Remove the fields in agent v2.** Rejected because every released document that carries
one would stop validating.

## Consequences

- An agent can change desk, and a desk can change agent, without either document being
  edited.
- An agent document gets much shorter. Most of what the five hold today is a list of
  other teams' channels.
- Until agent v3, a fact can still be written in two places. The deprecation and §3 say
  which one counts.
- A harness has to accept the new fields before a host sends them, because the context
  and the briefing are closed schemas. How a host learns what a harness accepts is
  [#474](https://github.com/musher-dev/specifications/issues/474), and comes first.
- A platform that reads `access`, `allowances` or `placement` has to read the desk
  instead before it accepts agent v3.
- An organization that relied on a line of prose where a check was possible has to build
  the check.

## Enforcement

Nothing changes in a schema here. The pull request that adds the fields brings their
requirement IDs and conformance cases, and `task check:compat` fails if a released v2
document stops validating. Agent v3 needs its own pull request and a maintainer's approval
([governance](../governance.md#decision-process)).

No validator can tell whether a line is the individual's or the job's. Review holds that
with the questions in §1. An AI agent that had seen only this record sorted three other
agents' documents with them, and the order and the wording of question 4 come from where it
hesitated. A reviewer also asks of each statement whether someone reading
the agent's work could say that it did this.
