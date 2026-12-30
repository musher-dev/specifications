# Implementing a specification

You are writing a program that reads Musher documents: a command-line tool, a
service, an editor plugin. This page explains how to think about it.
[Implementing a family](../../specifications/README.md#implementing) lists what to
read and what to run.

## You need less than you think

Many programs need only the schema. If yours checks documents in an editor or a
build, take the family's schema and a JSON Schema library, and you have a useful
checker. Say that it checks structure, because that is all it does. One thing a
schema library will not do for you is Musher's own YAML rules, such as no duplicate
keys and no anchors ([core §6.2](../../specifications/core/spec.md#yaml-profile)).

## <a id="phases"></a>The five phases

Checking goes outward, from the bytes of one file to the world around it. Each step
needs to know more than the one before.

| Phase | The question | Needs |
|---|---|---|
| `parser` | Is this YAML that everyone reads the same way? | The bytes |
| `structural` | Does it have the right fields and values? | The schema |
| `semantic` | Do its parts fit each other, and the files beside it? | The directory it is in |
| `admission` | May this organization publish or deploy it? | The platform |
| `resolution` | What values does this one deployment get? | The deployment |

Think of a passport office. Can the clerk read your form? Is every box filled in?
Does the name match your birth certificate? Are you allowed a passport? Then,
which number is yours?

A program stops after the first phase that fails, because a document with a missing
field gives a confusing answer to any later question. Within that phase it reports
every problem it finds, so that the author fixes them in one go.

## Scope: how far you go

You do not have to run every phase. A **scope** says how far you go, and it includes
everything before it:

| Scope | Ends after the phase | Usually |
|---|---|---|
| `parser` | `parser` | A formatter |
| `structural` | `structural` | An editor |
| `document` | `semantic` | A command-line tool on somebody's laptop |
| `publication` | `admission` | A service that publishes |
| `deployment` | `resolution` | A platform that deploys |

State your scope, and nobody will mistake "the shape is right" for "this will
deploy".

## Not known is not the same as fine

Sometimes a rule cannot be decided. The document names a component that you cannot
look up. Do not pass it and do not fail it: report it as **deferred**. If nothing
else failed, the result is `INCOMPLETE`, which tells the reader that a later step
still has to look.

## Report the code, then your own words

A problem is reported as a **diagnostic**: a code such as `ERR_UNKNOWN_FIELD`, a
phase, and a path to the place, such as `/metadata`. Those are the same in every
program, so tools and people can rely on them. The sentence you show is yours. Make
it say how to fix the problem.

## Proving it

A **conformance corpus** is a folder of documents with the right answer beside each
one. It is data, with no program in it, so it works in any language:

```mermaid
flowchart LR
    I[cases.json] --> A[Your adapter]
    A -- each document --> P[Your program]
    P -- result --> A
    A -- compares with --> E[Expected outcome,<br/>codes, phase and path]
```

Write a small adapter: a script that reads the list of cases (`cases.json`), runs
your program on each document and compares. Run the family's corpus and core's. When every case your scope covers
passes, you can claim to conform, naming the release and the scope.

If your program and the corpus disagree, read the prose. If the prose agrees with
you, you have found a defect here:
[report it](https://github.com/musher-dev/specifications/issues).

The format of a case is in the [fixture format](../../specifications/conformance.md).

## Build on a release

Read a [release](versions.md#what-a-release-is), never `main`. Record which one you
used, and move to the next on purpose.
