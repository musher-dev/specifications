# ADR 0077: A desk says what success looks like and where it is met

- **Status:** Proposed
- **Date:** 2026-12-24
- **Refines:** [ADR 0072](0072-a-desk-is-a-document-family.md) §3, §7, what readiness reads, and desk channels
- **Relies on:** [ADR 0068](0068-an-agent-document-requests-and-the-platform-grants.md) §2, requests and grants

## Context

[ADR 0072](0072-a-desk-is-a-document-family.md) gave the desk a charter in six
parts, kinds of work and access requirements, and §7 deferred desk channels. It
made readiness read three things: a mission, at least one kind of work and a
person's confirmation of the access requirements.

The platform's domain model has since changed the desk
(musher-dev/pelorus#1077, its local ADR 0240). A person setting a desk up is
asked why it matters, how they would know it is doing well and where people
meet it. They are no longer asked for kinds of work, and a desk is ready
without one. The desk document has nowhere to write the two new answers, so a
desk kept in a repository would lose them
([#367](https://github.com/musher-dev/specifications/issues/367)).

## Decision

### 1. Success criteria are a list in the charter

`spec.charter.successCriteria` is OPTIONAL: one to 12 criteria, each one line of
at most 280 characters. It is a list, not one Markdown text as every other part
is, so that each criterion can be shown and read on its own. Each is held to
the same Markdown profile as the other parts.

Written out, the criteria are a section headed "Success criteria" after the
mission, one list item each. They count toward the 20 000 characters the
charter written out must fit, so a desk's charter still fits any agent's.

A criterion states an aim. Whether it is met is a desk's outcome, which
[ADR 0072](0072-a-desk-is-a-document-family.md) §7 still defers.

### 2. Channels are a list on the desk

`spec.channels` is OPTIONAL: at most ten, each a `system`, a `name`, a `link`
and what it is `usedFor`, all four REQUIRED. It sits beside the charter, not in
it, and is not written out with it.

`system` is the author's own words, such as "Slack", and not the kebab-case
grammar of an access requirement's `system`: it is read by people and matched
with nothing. `link` is an `https` URL that no validator fetches.

A channel describes and does nothing. It connects no system, admits nobody and
grants no access, as [ADR 0068](0068-an-agent-document-requests-and-the-platform-grants.md)
§2 keeps for everything a document says. Who may instruct whoever staffs the
desk stays the agent's ([ADR 0072](0072-a-desk-is-a-document-family.md) §7).

### 3. Readiness needs no kind of work

A desk is ready to staff with a mission and a person's confirmation of its
access requirements. The section that says so is informative, and no document's
validity changes.

`spec.kindsOfWork` stays, OPTIONAL and with its rules. Musher no longer reads
it, and the specification says so. Removing it would refuse documents valid
today, which needs a new major.

### 4. Purpose is what, mission is why

`purpose` says what the desk does and `mission` why that matters. Only the
wording changes: both keep their bounds and their meaning to a validator.

### 5. Names

| Document | Model (`DeskRegister`) |
|---|---|
| `spec.charter.successCriteria` | `DeskCharter.successCriteria` |
| `spec.channels` | `Desk.channels`, each a `DeskChannel` |
| `system`, `name`, `link`, `usedFor` | `DeskChannel`'s fields of the same names |

## Alternatives considered

**Success criteria as one Markdown text**, as the other parts are. Every part
would then have one shape, but showing or checking one criterion would mean
parsing an author's list out of prose.

**Channels in the charter.** The charter is handed to an agent and bounded for
that. A link is not a responsibility or a limit, and channels would spend the
charter's characters.

**Removing `kindsOfWork`.** Rejected in §3.

## Consequences

The change is additive: every document valid at `desk/v2.0.2` stays valid, and
the next desk release is a minor. A validator for an earlier desk release
refuses a document that uses either field, as it refuses any field it does not
know, so an author adopts them once the tools that read the document do.
