# Writing a specification

How an idea becomes something every program treats the same way. The steps to
follow, with commands, are in
[Contributing](../../.github/CONTRIBUTING.md#making-a-change). This page is the
thinking behind them.

## A specification is a promise between strangers

The person who writes a document, the person who writes the program that reads it,
and you may never meet. The specification is all they share. So each rule has to
answer four questions:

1. What must be true?
2. What happens when it is not?
3. When can that be known?
4. How would anyone check?

## One rule, four forms

Here is a real rule from the project family, in each place it lives:

| Form | What it says |
|---|---|
| Prose, in `spec.md` | [`PROJ-ID-001`](../../specifications/families/project/spec.md#PROJ-ID-001): `metadata` MUST hold `slug` … and MUST hold nothing else |
| Schema | `"required": ["slug"], "additionalProperties": false` |
| Diagnostic | `ERR_UNKNOWN_FIELD`, at `/metadata` |
| Conformance case | A document with an extra field, marked as failing with that code |

The prose is written first, because it decides. If you cannot say the rule in a
sentence, the schema will only hide that.

**MUST, SHOULD and MAY** have fixed meanings
([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119)). MUST is a rule, and breaking
it is an error. SHOULD is strong advice. MAY is permission. Use MUST only for
something that can be checked or that somebody can be held to.

**An ID is forever.** `PROJ-ID-001` never comes to mean something else, because
programs, tests and people cite it.

## What a schema can and cannot do

A schema checks the shape of one file: which fields, which types, which values. It
cannot see:

- another file, such as whether the component a blueprint names exists;
- another part of the same file, such as whether a name matches one defined above;
- the world, such as whether an organization may use a size.

Those rules are as real as the others. They are checked in a later
[phase](implementing.md#phases), and `spec.md` says which.

## Choosing a field

- **Leave it out until somebody needs it.** An optional field can be added at any
  time. A field can be removed only in a new major version.
- **Say what it means when it is absent.** Then every program does the same.
- **Name what it is, not how you will use it.** `description` lasts longer than
  `subtitle`.
- **One fact, one place.** Two fields that say the same thing will disagree one
  day.
- **Refuse what you do not know.** Unknown fields are errors here, so that a
  misspelt field is caught and not ignored.

How names are spelled is [ADR 0007](../adr/0007-naming-conventions.md).

## Tests that teach

A conformance case is one document and the right answer. A good set has, for each
rule, a case that keeps it and a case that breaks it and nothing else. If a case
breaks two rules, nobody can tell which one a program got right.

## <a id="a-new-family"></a>When something deserves a family of its own

Ask these, and expect "yes" to all:

1. **Does a person write it?** What a program produces is an interface, and what a
   platform records is the platform's.
2. **Does it stand alone?** If it only makes sense inside another document, it is a
   section of that one. A worklist is part of its desk.
3. **Does it have its own owner or its own pace?** If the two always change
   together, they are one document.
4. **Does something read it, or will it soon?** A format nobody reads is a guess,
   and guesses are hard to take back.

A new family, and any change to core, needs a
[decision record](../adr/README.md#when-an-adr-is-required) first.
