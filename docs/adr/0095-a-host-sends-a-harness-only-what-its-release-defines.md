# ADR 0095: A host sends a harness only what its release defines

- **Status:** Accepted
- **Date:** 2027-01-02
- **Refines:** [ADR 0084](0084-a-briefing-tells-a-running-agent-where-it-stands.md) §4, what a host sends
- **Relies on:** [ADR 0094](0094-an-agent-document-describes-the-individual-and-a-desk-document-the-job.md) §7,
  the fields that come with this release

## Context

A host tells a harness who the agent is in an agent context or a briefing. Both are closed
schemas, so a harness written against one release refuses a payload that holds a member
from a later one. Release 2.21.0 added two members, and
[ADR 0094](0094-an-agent-document-describes-the-individual-and-a-desk-document-the-job.md)
adds six. The specification said that a host sends one "only to a harness that accepts
them", and not how a host would know ([#474](https://github.com/musher-dev/specifications/issues/474)).

One of the six is the agent's limits. Leaving it out in silence would start an agent that
does not know what it must never do.

## Decision

1. **A harness says which release it accepts, and a host sends no member that is not in
   it** (`AGENT-CONTEXT-002`).
2. **Where a harness says nothing, the host leaves out every member that came after the
   first release.** The agent specification lists them with the release of each.
3. **A harness says it in its documentation or its settings.** There is no message for it.
   No harness asks a host for a payload today, so there is no exchange to put one in.
4. **Limits are never left out in silence** (`AGENT-SELF-004`). A host hands them over in
   another way, such as in the text the harness reads its instructions from, or reports
   that it could not.

The [Model Context Protocol](https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle)
works the same way at its own scale: each side states the version it supports, each uses
only what was agreed, and a server that is told nothing assumes an earlier version.

## Alternatives considered

**Open the schemas, so that a harness ignores what it does not know.** Hosts could send
everything. Rejected because a harness would then ignore an agent's limits and nobody
would be told.

**A message in which a harness states its release.** The natural next step once a harness
asks a host for a payload. Rejected for now because there is nothing to attach it to, and a
message nobody sends cannot be tested.

**Put the release in each payload.** Rejected because it tells a harness what it was sent
and not the host what to send. A harness that refuses an unknown member refuses it with or
without a number.

## Consequences

- A harness gets new members only after somebody records that it accepts them.
- The table in the agent specification gains a row with each member added later.

## Enforcement

No validator sees what a host sends, so both requirements are listed in
`tools/src/conformance/exemptions.ts` with the reason. Review holds the table to the
interface schemas.
