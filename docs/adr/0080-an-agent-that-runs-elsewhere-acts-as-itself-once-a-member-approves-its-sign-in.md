# ADR 0080: An agent that runs elsewhere acts as itself once a member approves its sign-in

- **Status:** Accepted
- **Date:** 2026-12-26
- **Refines:** [ADR 0075](0075-an-agent-acts-for-its-sponsor-until-it-has-an-identity.md) §1, when an agent acts as itself

## Context

[ADR 0075](0075-an-agent-acts-for-its-sponsor-until-it-has-an-identity.md) lets
an agent act as itself only while it has an identity, a verified address among
its accounts. Its consequences then say an agent that runs elsewhere acts as
itself "so it has an identity".

The platform has since decided otherwise (musher-dev/pelorus#1140, its local ADR
0248). An agent that runs elsewhere signs itself in to the platform, giving its
name and what it does, and a member approves it as itself or as them. No seat
and no address is needed, so the reason ADR 0075 gave no longer holds.

## Decision

### 1. An agent acts as itself for one of two reasons

- It has an identity. This is how an agent the platform hosts comes to act as
  itself, as ADR 0075 decided.
- It runs elsewhere, and a member approved its sign-in as itself. It needs no
  identity for this, and may have none.

Otherwise its work is done as its sponsor. The member who approved the sign-in
is accountable for the agent.

### 2. The approval is platform state

Who approved the sign-in, the most the agent may do, and whether it is connected
now are facts the platform holds
([agent v2 §1.2](../../specifications/families/agent/spec.md#platform-state)). The
document gains no field, and the schema stays as it is.

### 3. "Identity" keeps its meaning

An identity is still a verified address. An approved sign-in is not one, and no
account in a document becomes one because of it.

## Alternatives considered

**Call the approved sign-in an identity.** Rejected: the word would then mean an
address for one agent and a connection for another, and a reader could no longer
tell whether an agent can receive mail.

**Keep requiring a verified address.** Rejected: an agent with no mailbox could
then never have its work carry its own name.

## Consequences

- An `ELSEWHERE` agent may list no accounts and still act as itself.
- `agent.acts-as` and `agent.identity` say when each applies. No requirement,
  diagnostic, conformance case or schema changes.
