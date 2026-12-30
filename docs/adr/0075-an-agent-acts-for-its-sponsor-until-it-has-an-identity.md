# ADR 0075: An agent acts for its sponsor until it has an identity

- **Status:** Accepted
- **Date:** 2026-12-22
- **Supersedes:** [ADR 0065](0065-an-agent-is-a-document-family.md) §2, teammate as a standing an agent has

## Context

[ADR 0065](0065-an-agent-is-a-document-family.md) §2 kept one kind, `AGENT`, and
made "teammate" a standing: an agent that belongs to an organization, acts as
itself and has one sponsor. An agent outside it, such as one acting for a single
member, had no word of its own.

The platform has since dropped the standing (#320). Every agent has a sponsor,
and acts for that sponsor until it is given an identity of its own, a verified
address among its accounts. While it has one, it acts as itself. The
specification still defined "teammate", had no word for the identity, and
none for whom an agent acts as.

It also used "identity" for something else: the `account` record called an
account "one identity an agent should have on another system". An agent has many
accounts and at most one identity, so the two uses cannot both stand.

## Decision

### 1. Two terms replace the standing

- **Identity**: the one of an agent's accounts that it acts as itself under. It
  is an address, it is verified, and a person named it as the agent's.
- **Acts as**: whom an agent's work is done as, its sponsor or itself.

The kind stays `AGENT`, as ADR 0065 §2 decided. Whom an agent acts as may change
without it becoming another agent.

### 2. Both are platform state, and the document gains no field

An identity rests on a verification and on a person's decision, which are
facts the platform holds
([agent v2 §1.2](../../specifications/families/agent/spec.md#platform-state)). A field
in the document would let an author claim either by writing it. The schema and
every document stay as they are.

### 3. An account is a login

The `account` record and
[agent v2 §5](../../specifications/families/agent/spec.md#accounts) now call an account
the agent's own login on another system. The field, its members and its rules do
not change.

### 4. `agent.teammate` is deprecated, not deleted

A released term record survives within its major, so a reader of an earlier
release can still resolve it. The record stays, marked `deprecated` and replaced
by `agent.acts-as`. The word remains free for ordinary prose.

## Alternatives considered

**An `identity` field naming one of `accounts`.** It would let a repository say
which address an agent is meant to have. Rejected for now: nobody has asked for
it, and it is a relaxation a later minor release can add.

**Redefine "teammate" as an agent that acts as itself.** Rejected: the word would
name what "acts as itself" already says, and the platform no longer uses it.

## Consequences

- Core releases a new `registry/terms.json` with two more records and one
  deprecated. No requirement, diagnostic or schema changes.
- An agent that runs elsewhere acts as itself, as before, so it has an identity.
