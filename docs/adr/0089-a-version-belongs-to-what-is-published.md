# ADR 0089: A version belongs to what is published

- **Status:** Accepted
- **Date:** 2026-12-29
- **Supersedes:** [ADR 0021](0021-repository-organized-around-the-family-version.md) §2, a directory per major only
- **Refines:** [ADR 0038](0038-v2-one-vocabulary-and-v1-retires.md) §17, §18, where a major lives on `main`
- **Relies on:** [ADR 0021](0021-repository-organized-around-the-family-version.md) §3, paths are spelled in one module
- **Relies on:** [ADR 0023](0023-published-bytes-are-immutable-release-assets.md) §3, the ledger keeps each path

## Context

A release says its version in four places: its tag, its archive's name, its URLs
and its schema's `$id`. The source says part of it again, in a directory name:
`specifications/<family>/v2/`.

That directory was meant to let two majors stand side by side.
[ADR 0038](0038-v2-one-vocabulary-and-v1-retires.md) §17 decided otherwise: v1 was
moved to v2 with `git mv`, and its releases stayed where they were published. No
two majors of a family have ever been on `main` together. So the name repeats a
fact that the tag, the ledger and the title of `spec.md` already hold, and the
next major would have to move every file again to change it.

The directory cannot simply go, because released files name it.
[ADR 0021](0021-repository-organized-around-the-family-version.md) §2 says the
layout "is a fact about this repository, and an adapter reading a vendored release
should not have to learn it". That is not yet true. In the archive of component
2.10.0:

- all 414 of the family's conformance cases cite their clause as a path in this
  repository, such as `specifications/component/v2/spec.md#envelope`;
- none of the 81 relative links in `spec.md` resolve, because they were written
  for the source tree and the archive has another shape;
- a description in one of core's interface schemas names a source path.

Readers of the source tree exist too. Three repositories were found copying files
out of it at a tag or a commit, although every file they took is in a release
archive.

## Decision

### 1. A released file does not name a path under `specifications/`

What a release publishes makes sense without the source tree beside it.

- **Links.** A relative link in released prose is written for the source tree, and
  staging a release rewrites it. A link to a specification becomes the site's page
  for the version the release was built against, where the site has one. Any other
  link becomes the file on GitHub at the release's tag. A link within one page stays
  as it is.
- **Clauses.** A conformance case cites its clause as `<family>#<anchor>`, such as
  `core#envelope`. The anchor is one in that family's `spec.md`, and the version is
  the one the archive carries.
- **Anything else.** Prose, a schema's description and a registry name a
  specification or a file of its release, never where the source keeps it. A
  `$comment` may still cite a decision record or a test: it is a note to
  maintainers, and what it cites is not part of a specification.

This starts with each family's next release. A published archive never changes. A
tool that replays an older release accepts the older form of a clause, and only
there.

`clause` stays RECOMMENDED, and what it points at does not change. No validation
result, diagnostic or requirement changes with it.

### 2. A source directory carries no major

A family's source is `specifications/<family>/`. It holds what
`specifications/<family>/v2/` holds today, and it is the family's release-please
package.

The title of `spec.md` declares the major: "Musher Component Document
Specification, version 2". Every `$id` in the family's schemas, the `specVersion`
they accept and the version release-please records agree with it.

A family's `README.md` describes the source and is no part of a release. The
archive leaves it out, and so does the hash that
[ADR 0082](0082-the-families-that-changed-release-as-one-set.md) §2 records for a
dependent. A commit that changes it and nothing else in the family has a type that
releases nothing.

What is published keeps its shape: the tags, the archives' names and their root
directory `<family>-v2/`, the URLs, the `$id`s, and every entry already in
`published.json`. An entry's `path` records where that release lived, so an entry
made after the move names the new directory and the older ones stay true.

### 3. The next major replaces the current one in place

A new major changes the files where they are, and `spec.md` declares it in its
title. The major before it becomes a retired major under
[ADR 0038](0038-v2-one-vocabulary-and-v1-retires.md) §17: its tags, releases, ledger
entries and URLs stay, and it takes no further release. "Has no directory on
`main`" there now reads "is not the major `spec.md` declares".

### 4. A consumer reads what is released

The interfaces of this repository are its releases and its site. No path in the
source tree is one, on `main` or at a tag, and any of them may move without notice.
A link that shows a person a file at a tag is fine. A program that fetches one is
not.

## Alternatives considered

**Keep `v2/`.** It costs little from day to day. Rejected because it states a
second time what the tag already says, and suggests that two majors can stand
together, which ADR 0038 decided against.

**Keep both majors on `main`, in two directories.** It suits a repository that
releases fixes to both. Rejected for the reason ADR 0038 gives: every shared check,
document and review would run twice for a major nobody is meant to start on.

**Declare the major in a file of its own.** Rejected because the title of `spec.md`
already says it, in every family, where a reader sees it.

**Rewrite links to other files in the archive.** An archive that carries core could
link to its own copy. Rejected because the archive's layout would become a second
set of paths that prose depends on, and a reader of the text wants the page, with
its anchors.

**Cite a clause by URL.** Rejected because a pinned URL would change in every case
at every release, and an unpinned one can point at text newer than the case.

**Move the directory and leave the old path in released files.** Rejected because
every later release would then name a path that does not exist.

## Consequences

- 984 case files change their `clause`, and the next release of every family carries
  it. An adapter that parses `clause` as a path has to change. None was found that
  does.
- An archive can be read on its own, and every link in its prose goes somewhere.
- Moving the source is then a change to this repository alone. It releases nothing.
- Links to `specifications/<family>/v2/` on `main` stop working when the directory
  moves. Links at a tag keep working.
- The history of a file crosses the move with `git log --follow`.
- Where the glossary is released from is a separate question, and this record does
  not decide it.

## Enforcement

`task check:links` fails when a file a release carries names a path under
`specifications/` outside a full URL, and staging a release refuses a link it cannot
place. `task check:conformance` resolves every clause to an anchor, and refuses the
older form, which only `task check:compat` reads. `task check:schema` holds each
`$id`, each accepted `specVersion` and the recorded version to the title of
`spec.md`. A check refuses a README-only change with a type that releases. Each
arrives with the change it guards, and with a case that must fail.

Review holds §4, which concerns other repositories.
