# ADR 0092: A title belongs to a position at a desk

- **Status:** Accepted
- **Date:** 2026-12-30
- **Refines:** [ADR 0065](0065-an-agent-is-a-document-family.md) §5, §7, the profile's fields
- **Refines:** [ADR 0068](0068-an-agent-document-requests-and-the-platform-grants.md) §4, a title is optional
- **Refines:** [ADR 0072](0072-a-desk-is-a-document-family.md) §4, the sections of a desk
- **Refines:** [ADR 0084](0084-a-briefing-tells-a-running-agent-where-it-stands.md) §2, §3,
  what the context and the briefing carry
- **Relies on:** [ADR 0065](0065-an-agent-is-a-document-family.md) §3, the authored and the provisioned
- **Relies on:** [ADR 0005](0005-platform-divergence-reconciliation.md) §1, validation never tightens within a major

## Context

`profile.title` says an agent is "Head of Platform". That is a fact about where it
works, not about who it is. Move the agent to another desk and the title is wrong.
Take it away, and the desk still needs a head.

[ADR 0068](0068-an-agent-document-requests-and-the-platform-grants.md) §4 met one
side of this when it made `title` optional: an agent that works for one person has
no job title, and was made to invent one. The other side is still open. A desk
cannot say which positions it has, so nobody can see that one is vacant.

What is lost with a title is a short answer to "what is this agent good at?".
`description` answers it at length, and lists and directories want one line.

People's directories already keep the two apart. The
[W3C Organization ontology](https://www.w3.org/TR/vocab-org/) has a *Post* that
exists whether or not anybody holds it, and
[JSContact](https://www.rfc-editor.org/rfc/rfc9553) records a person's titles and
their expertise as different things.

## Decision

### 1. An agent says its expertise

`profile.expertise` is OPTIONAL: one line of plain text, of at most 200 characters,
naming a field of work, such as "Site reliability engineering". It is true wherever
the agent works. It describes, and grants nothing.

The agent context and the agent briefing carry it with the rest of the profile.

### 2. A desk says its positions

`spec.positions` is OPTIONAL: a map of at most 32 positions. Each key names a
position, in the DNS-label grammar, and each position has a REQUIRED `title`, one
line of plain text of at most 200 characters.

```yaml
positions:
  head-of-platform:
    title: Head of Platform
```

A position belongs to the desk and stays when whoever fills it leaves. A desk may
have several, and any may be vacant. A desk without the field is staffed as it is
today.

### 3. Who fills a position is the platform's

A desk document names no agent, and that does not change. The platform records
which position an agent fills when it staffs the desk, beside the staffing it
already records. An agent's title is then the title of the position it fills, read
and not stored a second time.

An agent fills at most one position, at the desk it staffs, and may staff a desk
without filling one. One agent at a time fills a position, so two agents doing the
same job fill two.

The agent briefing tells a running agent its position, by key and title, in
`assignment.desk`. A host never writes it into the agent's own profile, which says
only what the agent document says.

### 4. `title` is deprecated, and stays for this major

`profile.title` keeps its meaning and its bounds throughout agent v2, and is marked
deprecated in the prose and the schema. A new document SHOULD NOT carry it. A
reader that knows the agent's position prefers the position's title. Removing the
field needs agent v3, and is not on its own a reason for one.

A directory entry's `title` (SCIM) is the title of the position. Expertise never
stands in for it. A surface may show expertise where there is no position, and
labels it as what it is. An A2A Agent Card's `description` falls back to
`expertise` before it falls back to `title`.

### 5. The word is position

"Seat" stays the unit a subscription is billed by, and
[ADR 0072](0072-a-desk-is-a-document-family.md) §1 stands: a desk is never a seat.

## Alternatives considered

**`craft` for the agent's field of work.** Shorter and warmer. Rejected because a
reader has to be told what it holds, and "expertise" is the word directories use.

**`seat` for the position.** The picture is a good one: a desk has seats. Rejected
because a customer buys seats, and the same screen would show both.

**A family of its own for positions.** Rejected because a position has no life
apart from its desk, and nothing else refers to one.

**Name the holder in the desk document.** Rejected because it is provisioned, not
authored, and would put an agent's identity in a document that outlives it.

**Remove `title` now.** Rejected because every released agent document that
carries one would stop validating.

## Consequences

- An organization can see a vacancy, and an agent can change desks without its
  document being edited.
- For as long as agent v2 lasts, a title can be read from two places. §4 says
  which one is preferred.
- The agent context and briefing are closed schemas. A harness has to accept
  `expertise` before a host sends it, so harnesses move first.
- The platform's domain model says that a title stays on the agent (pelorus
  decision 0230). That decision is replaced there, not here.
- What a position is responsible for, whom it reports to and what access it needs
  stay on the desk. A position holds a title alone until something needs more.

## Enforcement

Requirement IDs and conformance cases in the agent and desk families pin the
fields and their bounds. `task check:compat` fails if a document that carries
`title` stops validating within agent v2. Review holds that no document names who
fills a position.
