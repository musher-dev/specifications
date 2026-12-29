# ADR 0088: An agent's charter and its desk's combine, and the limits of both apply

- **Status:** Accepted
- **Date:** 2026-12-29
- **Refines:** [ADR 0072](0072-a-desk-is-a-document-family.md) §7, what changes in the agent document
- **Refines:** [ADR 0084](0084-a-briefing-tells-a-running-agent-where-it-stands.md) §2, an agent and the desk it staffs
- **Relies on:** [ADR 0065](0065-an-agent-is-a-document-family.md) §3, the authored and the provisioned
- **Relies on:** [ADR 0087](0087-every-rule-has-an-id-and-a-reworded-rule-is-reviewed.md) §1, a rule carries an ID

## Context

An agent document can hold a charter, and so can a desk document. An agent
briefing can carry both, as `agent.charter` and `assignment.desk.charter`. Nothing
says how the two relate. The briefing's one rule about a clash covers `placement`
only, and the desk specification calls its charter one that "fits an agent's
`charter`", which can be read as replacing it.

[ADR 0072](0072-a-desk-is-a-document-family.md) §7 made the desk the place where a
charter is authored, and left what changes on the agent's side to a later
decision. This is that decision.

It is needed now because a host is about to start agents from these documents. It
has to know what to tell an agent that has two charters.

One fact shaped the answer. In a set of agents and desks in use today, some limits
are only in the agents' charters: when an agent may merge its own changes, and what
it starts only when a person asks. Their desks do not repeat them.

## Decision

### 1. An agent keeps its charter, and it stays optional

`spec.charter` stays in the agent document as it is. An agent that staffs no desk
stands on it alone.

### 2. At a desk, the two combine by what they say

| | The agent staffs a desk | It staffs none |
|---|---|---|
| **What it is responsible for**: what it owns, what it does not own, its priorities | The desk's is in effect where the two differ | The agent's own |
| **Its limits**: what it never does, and when it stops and asks | Both apply, and where they differ the stricter holds | The agent's own |

Neither charter ever loosens the other. That holds in both directions: a desk cannot
lift an agent's limit, and an agent's charter cannot lift its desk's.

The work belongs to the desk, which outlives the agent that staffs it, so the desk
says what the work is. A limit can come from either side, so the two are added.
Access systems treat limits the same way: in AWS IAM, a
[permissions boundary](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html)
only narrows, and an explicit deny in any policy wins.

### 3. Both are handed over, and named

A host or a harness that has both charters hands the agent both and says which is
which. It does not leave out the agent's limits because the desk has limits of its
own. It does not merge the two into one text that hides whose each part is.

### 4. A charter is still guidance

It permits nothing and enforces nothing. What an agent can do is decided by the
credentials its environment holds. Which of two limits is stricter is read from free
text by whoever reads the charters, and no validator decides it.

### 5. What is not decided here

Where an agent's persona and behaviour belong, and how they rank against the two
charters, is left to
[#430](https://github.com/musher-dev/specifications/issues/430).

## Alternatives considered

**Remove the agent's charter.** Rejected. Removing a field is breaking, so it needs
an agent v3. It would also leave an agent that staffs no desk with no stated limits.

**Let the desk's charter replace the agent's.** Rejected. It is the simplest rule,
and it drops every limit the desk does not repeat, such as when an agent may merge
its own changes. Nothing would show that a limit had been lost.

**Let the agent's charter win.** Rejected. The desk would no longer say what its
work is, and the work would change with the agent that staffs it.

**Give the agent's charter the desk's parts.** Not taken. It would let a program
sort responsibilities from limits, and it changes the document. It can still be
added later as a relaxation.

## Consequences

- Agent v2 gains the requirements `AGENT-CHARTER-001` to `AGENT-CHARTER-003`. No
  field, payload or validation changes, and every valid document stays valid.
- The desk specification changes in prose only, to agree.
- A platform that hands an agent its desk's charter in place of the agent's own has
  to hand over both.
- An agent's charter may leave out what its desk's already says. It should keep the
  limits that are the agent's own, because they go with it to another desk.

## Enforcement

`task check:requirements` holds each rule to its ID. None has a conformance case,
because no validation phase or behavioural operation reads two charters or observes
what an agent is told. The `UNPINNED` list in
`tools/src/conformance/conformance.ts` says so for each, and `docs/traceability.md`
prints it. `tests/specifications/briefing.test.ts` proves that a briefing holds both
charters, each in its own member. Review holds the rest: a reviewer of a host or a
harness checks that both reach the agent and that each is named.
