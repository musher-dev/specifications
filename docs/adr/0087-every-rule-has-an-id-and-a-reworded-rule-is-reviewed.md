# ADR 0087: Every rule has an ID, and a reworded rule is reviewed

- **Status:** Accepted
- **Date:** 2026-12-28
- **Refines:** [ADR 0032](0032-correcting-a-released-family-within-its-major.md) §2, a requirement ID names one rule
- **Relies on:** [ADR 0081](0081-tests-holds-the-checks-and-one-list-of-them.md) §2, one list of checks

## Context

Every requirement ID has a conformance case or a written reason for having none.
Two gaps remain. A sentence that says MUST and carries no ID is invisible to that
check. And an ID's text can change while its cases stay as they were, with
nothing asking whether they still test it.

StrictDoc, and a requirements tool generally, was considered for both.

## Decision

### 1. A rule carries an ID or a listed exemption

A check reads every sentence in a v2 `spec.md` that uses MUST, MUST NOT, SHALL,
SHALL NOT or REQUIRED. The block holding it declares or cites a requirement ID,
or the sentence is in a list of exemptions with a reason. An exemption whose
sentence changed or went away fails the check, so the list cannot go stale.

The exemptions that exist on the day the check lands include real gaps. They are
marked as such, and each is closed by giving the rule an ID in its family.

### 2. A reworded requirement is confirmed

The repository records a hash of each requirement's text. When the text changes,
a check fails and names the cases to read again. A person or an agent then
accepts the new text with a command of its own. `task docs` never accepts it.

Whitespace and link targets do not count as a change.

### 3. The matrix says why

`docs/traceability.md` prints the written reason beside an ID that has no case.

### 4. No requirements tool

The IDs stay inline in `spec.md`. The exemptions and the hashes are tooling, are
non-normative, and are in no release.

## Alternatives considered

**StrictDoc.** Rejected. It would move released prose into a format of its own,
its Markdown support is marked experimental, and the tracing it offers from a
requirement to its tests is what this repository already has.

**Give every existing sentence an ID now.** Rejected. Many restate a rule or
address an author, and an ID is permanent once released.

## Consequences

- A new MUST without an ID fails `task check`.
- Rewording a rule costs one more step.
