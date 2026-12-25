# ADR 0078: A desk says what access it needs in plain words

- **Status:** Accepted
- **Date:** 2026-12-25
- **Refines:** [ADR 0072](0072-a-desk-is-a-document-family.md) §4, the access requirement's fields
- **Relies on:** [ADR 0068](0068-an-agent-document-requests-and-the-platform-grants.md) §2, requests and grants

## Context

An access requirement says what the work needs in one tool, and must name at
least one of that tool's permissions. Someone setting up a bookkeeping desk
does not know those names, and nobody can work them out for them: "read" in
GitHub could be `issues:read` or `contents:read`.

So the platform already accepts a requirement that names no permission, and a
desk set up that way cannot be written as a valid document. The platform's
domain model now lets a desk say the same thing in plain words
(musher-dev/pelorus#1088, its local ADR 0245).

## Decision

### 1. A level in plain words

`accessLevel` is OPTIONAL: `READ`, `READ_AND_CHANGE` or `OTHER`. `OTHER` is
said in one line, `levelInWords`, which no other level carries.

### 2. Asking before any change

`asksBeforeChanging` is OPTIONAL and false when left out. It stands beside
`asksFirst`, which names permissions, and where both are given both hold. It is
never true with `READ`, which changes nothing.

### 3. Permission names are optional

`needs` is no longer REQUIRED. A requirement with neither a level nor names is
valid: it says only that the work reaches the place.

### 4. Nothing judges whether a level fits the names

Where both are there, the names say exactly what the level says in short. Only
the system knows which of its permissions change something, so a validator
refuses the contradictions it can see, in §1 and §2, and no other.

### 5. Names

`accessLevel`, `levelInWords` and `asksBeforeChanging` are the model's names
for the same fields of `DeskRegister`'s `AccessRequirement`.

## Alternatives considered

**Reserved permission names**, such as `read` and `write` in `needs`. They
would look like a system's own words, and some systems use them.

**A level or names, never both.** An author who knows one exact name would have
to give up the plain sentence everyone else reads.

**A new major that replaces the names.** Rejected: names stay the exact form,
and every desk written so far uses them.

## Consequences

The change widens what is valid: every document valid at `desk/v2.1.0` stays
valid and keeps its meaning, and the next desk release is a minor. One
conformance case changes its outcome, a requirement without `needs`, from
refused to accepted. A validator for an earlier desk release refuses a document
that uses the new fields or leaves out `needs`, so an author adopts them once
the tools that read the document do.
