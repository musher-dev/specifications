# Versions

Two different things here have a version, and they answer different questions.

| Version | Looks like | Answers |
|---|---|---|
| The format's | `specVersion: v2` | Which generation of the rules does this document follow? |
| A release's | `3.0.0` | Which publication of the specifications am I holding? |

On a paper form, the first is the version printed in its corner. The second is the
date on the booklet the form came in. A new booklet can fix a typing error in the
guidance while the form keeps its version.

The two do not have to match. Core and every family are released together, under one
release number, and each family keeps a `specVersion` of its own.

## What `v2` promises

**A document that is valid under a released v2 stays valid for as long as v2 lasts,
and keeps its meaning.** Rules may be relaxed. They never get stricter.

Valid means what the prose says. A tool may start to catch a mistake that the prose
already ruled out, and that is a correction, not a stricter rule.

| Change | In v2? |
|---|---|
| Add an optional field | Yes, when leaving it out means what it meant before |
| Accept something that was refused | Yes |
| Correct the prose | Yes, when no valid document is refused or changes meaning |
| Make a field required | No |
| Remove a field | No |
| Refuse a value that was accepted | No |
| Change what a field means | No |

Anything in the "No" rows needs a **new major version**, `v3`. The full rule is in
[Governance → Compatibility review](../governance.md#compatibility-review).

This is why a field is deprecated and not deleted. A **deprecated** field still
works and still means the same. The mark tells authors to stop using it, so that
fewer documents have to change when the next major removes it.

## What a release is

A **release** is a set of files that will never change again: the prose, the
schemas, the examples and the tests, with a version number. If one is wrong, a
later release corrects it, and the wrong one stays as it was. That is what makes
it safe to build on.

Core and all the families are released together, as one **pack**. It is like a binder
that holds the shared instructions and the rulebook for every form: you replace the
whole binder, so the rulebooks in it always agree with each other.

A pack has one number, with three parts, `MAJOR.MINOR.PATCH`:

- **patch**: a correction;
- **minor**: an addition, or a new family;
- **major**: at least one family has a new major version.

So pack `3.0.0` can hold agents at `v3` and components still at `v2`. A document's
`specVersion` names a major version of its family. The pack's number does not.

A family that did not change still gets the pack's new number. To see whether it
changed, look at `changedIn` in the pack's `specification.json`. It names the last pack
that changed the family's own files. What a family means can also change
when core or another family it applies does, so look at theirs too
([core §9](../../specifications/core/spec.md#packs)).

Before the first pack, core and each family had releases of their own, such as
component `2.12.0`. They still work, and their numbers are all lower than the first
pack's.

How a pack is made is in [Publication](../publication.md).

## Which address to use

| You are | Use | Because |
|---|---|---|
| Editing in an editor | The `v2` address | It follows the newest release |
| Building a program | One exact release, a pack | It is the same tomorrow |

Both are in [Using the schemas](../using-schemas.md#which-url).

## Draft and released

What is on `main` is a draft of the next release, and it can still change. How to
tell whether a version is released is in
[Draft or released](../publication.md#draft-or-released).
