# ADR 0091: The specifications release as one pack

- **Status:** Accepted
- **Date:** 2026-12-30
- **Supersedes:** [ADR 0001](0001-canonical-repository-architecture.md) §2, §4,
  only a release train and a tag for each family
- **Supersedes:** [ADR 0022](0022-the-musher-document-core-specification.md) §7, releases record the edition
- **Supersedes:** [ADR 0023](0023-published-bytes-are-immutable-release-assets.md) §5, §6,
  the core gate and the core each archive carries
- **Supersedes:** [ADR 0024](0024-the-repository-root-holds-only-what-must-be-there.md) §5,
  where the fixture format lives
- **Supersedes:** [ADR 0029](0029-reproducible-release-and-installation-contracts.md) §1, exact pins between families
- **Supersedes:** [ADR 0038](0038-v2-one-vocabulary-and-v1-retires.md) §15, a core release releases its dependents
- **Supersedes:** [ADR 0082](0082-the-families-that-changed-release-as-one-set.md) §1, §2, §3,
  a tag for each family and what it was written against
- **Refines:** [ADR 0005](0005-platform-divergence-reconciliation.md) §1, what closes the pre-publication window
- **Refines:** [ADR 0017](0017-generated-field-reference.md) §2, the addresses of the reference pages
- **Refines:** [ADR 0022](0022-the-musher-document-core-specification.md) §1, core is not a family
- **Refines:** [ADR 0023](0023-published-bytes-are-immutable-release-assets.md) §2, §3, §7,
  the release, its ledger entry and its pinned addresses
- **Refines:** [ADR 0037](0037-the-repository-adopts-engineering-conventions-0-7-0.md) §1, §3,
  which output delivers a schema, and the archive's two records
- **Refines:** [ADR 0043](0043-registries-are-released-data-interfaces.md) §4, §5, §8,
  one output delivers every interface
- **Refines:** [ADR 0065](0065-an-agent-is-a-document-family.md) §9, the name of core
- **Refines:** [ADR 0076](0076-a-familys-prose-is-a-released-interface.md) §1, which archive delivers the prose
- **Refines:** [ADR 0082](0082-the-families-that-changed-release-as-one-set.md) §4,
  a run publishes one release and needs no order
- **Refines:** [ADR 0089](0089-a-version-belongs-to-what-is-published.md) §2, §3,
  where a family's source is, what is published from it, and what a new major does
- **Refines:** [ADR 0090](0090-a-model-is-a-document-family.md) §9, how a family stays a draft
- **Relies on:** [ADR 0021](0021-repository-organized-around-the-family-version.md) §3, paths are spelled in one module

## Context

Nine specifications live here: core, and eight that each define one kind of
document. Each has its own version, tag, archive and changelog.

[ADR 0001](0001-canonical-repository-architecture.md) §2 chose that because
releasing in step would force releases on documents that change at different rates.
It held until core took the rules they share. A change to core now has to release
every family, because a consumer that holds two of them needs two that agree on core
([ADR 0082](0082-the-families-that-changed-release-as-one-set.md) §2). So most
releases are in step already, and keep the cost of pretending otherwise:

- **Releases.** December 2026 had more than a hundred. The changelog of most of
  them names no change to the family's own rules.
- **Pins.** Nine repositories read these releases. platform-api, musher-cli and
  pelorus hold seven pins each, move them together, and check that they match.
- **Machinery.** A dependency gate, a core gate, a hash of every dependency and an
  order of publication exist to make nine releases behave as one.
- **Reading.** `component` 2.12.0, `listing` 2.8.0 and `core` 2.19.0 were written
  and tested together. Nothing about the numbers says so.

A second difficulty is the word *family*. Core §1.3 defines it as a kind of
document released under its own tag prefix, and then calls core "the family with
no kind". The front page of `specifications/` calls it an independently versioned
specification, and needs the longer "kind family" for what everybody means.

## Decision

### 1. One pack, one version

What is under `specifications/` is released together as one **pack**. It has one
version, one tag, `v<MAJOR>.<MINOR>.<PATCH>`, one GitHub Release, one archive, one
entry in `published.json` and one changelog. An entry in the changelog names the
specification it concerns by its commit scope.

The first pack takes the next minor version above every version published before
it. The number keeps rising because consumers compare it: platform-api stores the
release an agent document was checked against, and orders by it.

### 2. `specVersion` stays each family's own

`specVersion` names the generation of one family's format, and the pack version
names one publication of all of them. They are two facts.

| Change | `specVersion` | Pack |
|---|---|---|
| A correction, in any specification | unchanged | patch |
| An addition, or a new family | unchanged; a new family starts at its own first | minor |
| A new major of one family | `v3` in that family, unchanged in the others | major |
| A new major of core | the next major in every family, in the same pack | major |

So a pack 3.0.0 may hold agent v3 beside component v2. The major of a pack is not
the major of any family in it, and nothing may derive one from the other. A pack's
major rises exactly when that of a specification in it does. The title of each
`spec.md` still declares that specification's major, and compatibility is still
judged for each family inside its major.

`CORE-COMPAT-001` tells a validator to use the newest `2.x.y` release it holds. It
comes to say what it meant: the newest release it holds in which the family is at
the document's major. For a document of today that is the same release.

### 3. A pack says what is in it, and what changed

Its ledger entry and its `specification.json` name, for core and for each family:

- the major it declares, its path and its Git tree;
- the digest of its bundle, where it has one;
- the specifications it applies, each with its major;
- `changedIn`, the version of the last pack that changed a released file in its
  directory. In the first pack it is that pack for all of them.

A family's `README.md` is no part of a release, as before, and changing one is not
a change to the family.

**`changedIn` does not follow dependencies.** Core changed in all but the first of
its v2 releases, so a value that followed it would always be the current pack. A
reader who wants to know whether a family means the same as before takes the newest
`changedIn` among the family and the specifications it applies. A consumer that
asks whether a stored document should be checked again compares that, and not the
pack's version.

No exact version is pinned between two specifications. They are in one commit, so
the pack is the pin. Where something records the exact release of each
specification it used, as a blueprint's resolution record does, it writes the
pack's version for each.

### 4. A family is the specification of one kind of document

A **family** is the specification of one kind of Musher document. Its **kind** is
the value a document writes to say which family it follows. **Core** is the rules
every family applies. It is not a family, and "kind family" is no longer needed.

Core keeps its name. The envelope is one of the things it defines, beside
compatibility, items, identifier grammars, the YAML profile, validation phases,
diagnostics and conformance, so "envelope" would name one part of it. JSON Schema,
CloudEvents and SPDX each call the same part "core".

### 5. The folders say the same

```
specifications/
  conformance.md                     the fixture format every corpus follows
  core/                              the shared rules
  families/<family>/                 one directory for each family
    schemas/<family>.schema.json     its authored schema
```

- `schemas/src/` becomes `schemas/`. It was named to stand beside a committed
  `dist/`, which no longer exists, and each family has one file in it.
- The fixture format moves from `docs/`, because it is released and normative, and
  a change to it has to reach a release.
- A family loses its `CHANGELOG.md` and `dependencies.json`. The notes of the
  releases already made stay on GitHub.

### 6. The archive

The repository declares one bundle output, `pack`, which delivers every interface
the nine outputs deliver today, under the same names. Its archive is
`specifications-pack-v<X.Y.Z>.tar.gz`, and holds at its root:

```
release.json          the conventions' release record
specification.json    what §3 says
conformance.md
core/                 spec.md, conformance/, registry/, interfaces/
families/<family>/    spec.md, <family>.schema.json, examples/, conformance/, registry/,
                      and interfaces/ or protocols/ where it has them
LICENSE, NOTICE
```

Nothing is in it twice, because what a family applies is beside it. Each bundle is
also an asset of its own. `SHA256SUMS` and provenance cover every asset, as today.

### 7. Addresses

`<name>` is `core` or a family.

| Address | Serves |
|---|---|
| `/<name>/v<N>/<file>` | The newest release, a pack or older, in which `<name>` is at major `N`. It does not change, and stays the `$id` an editor binds |
| `/releases/v<X.Y.Z>/<name>/<file>` | One pack's bytes, for good, with a `.sha256` beside each. A pinned bundle carries it as its `$id` |
| `/<name>/v<X.Y.Z>/<file>` | Every release made before the first pack, for good |
| `/<name>/versions.json` | Every release of `<name>`, each with its full address, which a reader uses rather than builds |
| `/reference/releases/v<X.Y.Z>/<name>/` | The reference pages of one pack. Those of earlier releases stay where they are |

Exact versions move because `/agent/v3.1.0/` would read as a version of agent. A
pack version belongs after a word that says it is a release.

When a pack brings a family's v3, v2 of that family is a
[retired major](../publication.md#retired-majors): its address serves the last pack
that held it, and it takes no correction.

### 8. A family that is not ready

A new family may still merge as a draft, before anything reads it. The repository
lists it as one, a pack leaves it out, and its changes count towards no version.
Its pre-publication window ([ADR 0005](0005-platform-divergence-reconciliation.md)
§1) closes with the first pack that holds it, where it closed with the family's
first tag.

### 9. What was published stays

No tag, release, ledger entry or address published before the first pack changes
or stops serving. No tag of the form `<family>/v<X.Y.Z>` is created after it.

The tools keep what verifies the older releases and drop what only decided new
ones: `dependencies.json`, the dependency gate, the core gate and the order of
publication. The dependencies an older release recorded need no further check,
because its tag, its tree and its own copy of the ledger already fix them.

A run still finishes a release that is tagged and not published, and still turns
auto-merge off during a rebuild (ADR 0082 §4, §5).

## Alternatives considered

**Keep a version for each family.** It suits specifications that change and are
adopted apart, as OpenAPI and its companion formats do, and it is what ADR 0001 §2 chose.
Here a change to core reaches all of them, and a consumer of several must take them
together.

**Give every family the same version, with nine tags.** ADR 0082 turned this down
because it gives an unchanged listing a new number. That cost is real, and
`changedIn` pays it. Nine tags for one publication would keep the pins and add
nothing.

**Start again at 1.0.0.** It would mark the change plainly. Rejected because a
consumer that orders releases would read every new one as older than the last.

**Number the packs by date.** A date does not say whether a change is compatible,
which is what a consumer asks before it moves a pin.

**Keep exact versions at `/<name>/v<X.Y.Z>/`.** Three consumers would change less.
Rejected because the first new major of any family would make the address mean two
things.

**An output called `specifications-release`.** Rejected because the conventions'
badges read `<x>-release` as the tag prefix `<x>/v`, and would never find a pack.

## Consequences

- A consumer holds one pin and moves it once. The nine that read releases each
  change how they do it.
- **A consumer that is not changed goes quiet.** It looks for the newest
  `agent/v*`, finds the last one ever made, and reports that it is current. Every
  known consumer therefore moves as part of this work, and the first pack's notes
  and [Publication](../publication.md) say that the family tags have ended.
- An unchanged family gets a new number whenever another changes. `changedIn` is
  where to look.
- A consumer of one family downloads all of them: about 0.8 MB, most of it test
  cases. It may vendor only the interfaces it names.
- One release waits for every change under `specifications/`. A red check on one
  family holds the others, as it has since ADR 0082.
- A bundle's bytes differ in every pack, because its `$id` names the pack.
- Core §1.3, §3, §8 and §9 and each family's §2 change their wording. A conformance
  claim names the pack and the family, and with them both corpora. No document that
  is valid becomes invalid.
- Links to `specifications/<family>/` on `main` stop working when the files move.
  Links at a tag keep working, and ADR 0089 §4 already asks programs not to read
  them.

## Enforcement

`task check:published` rebuilds a pending pack from `HEAD` and compares every tree,
digest, major and `changedIn` with its entry, refuses a pack whose major rose
without a specification's or the reverse, and still verifies each older entry from
its tag. `task check:compat` replays the releases of a family's current major,
whichever way they were tagged. `task site:verify-live` fetches every address in §7,
old and new, after a deploy. The guard in `tools/src/lib/layout.test.ts` holds the
folders in one module. Review holds that no tool derives a family's major from a
pack's version.
