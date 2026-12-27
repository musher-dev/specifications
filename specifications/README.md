# Specifications

Each directory here is one **family**: an independently versioned specification
of one kind of Musher document, or, for `core`, of the rules every kind shares.

<a id="kind-family"></a>A **kind family** is a family whose documents declare a
`kind`: today `component`, `blueprint`, `listing`, `agent`, `desk` and
`project`. Each publishes a JSON Schema bundle and example documents. Core is
the one family that is not a kind family, as
[How the families relate](#how-the-families-relate) explains.

## <a id="families"></a>Families

| Family | `kind` | Requirement IDs | Describes | Front page |
|---|---|---|---|---|
| [core](core/v2/spec.md) | none: the base every family applies | [`CORE-*`](core/README.md#requirement-ids) | The rules every Musher document shares: the envelope, version compatibility, the [catalog item](core/v2/spec.md#item-directory), the identifier and placeholder grammars, the YAML profile, validation phases, and shared diagnostics. | [README](core/README.md) |
| [component](component/v2/spec.md) | `COMPONENT` | [`COMP-*`](component/README.md#requirement-ids) | A reusable, versioned definition that a blueprint node deploys: a workload Musher runs, or an external node, plus the component contract it exposes. | [README](component/README.md) |
| [blueprint](blueprint/v2/spec.md) | `BLUEPRINT` | [`BP-*`](blueprint/README.md#requirement-ids) | A graph of nodes, each deploying a component, that deploys as one unit, and the deployment parameters it asks for. | [README](blueprint/README.md) |
| [listing](listing/v2/spec.md) | `LISTING` | [`LIST-*`](listing/README.md#requirement-ids) | The catalog entry for a blueprint or component item. | [README](listing/README.md) |
| [agent](agent/v2/spec.md) | `AGENT` | [`AGENT-*`](agent/README.md#requirement-ids) | An agent: who it is, where it is reached, what it should be given and what it runs on. | [README](agent/README.md) |
| [desk](desk/v2/spec.md) | `DESK` | [`DESK-*`](desk/README.md#requirement-ids) | A desk: a standing area of work agents staff, its charter, its kinds of work and what any agent that staffs it must reach. | [README](desk/README.md) |
| [project](project/v2/spec.md) | `PROJECT` | [`PROJ-*`](project/README.md#requirement-ids) | A project config, `.musher/config.yaml`: what marks a directory as a Musher project, its slug, and where its images are pushed. | [README](project/README.md) |

Families version independently. Each major version is a directory, `v<MAJOR>`,
and the exact releases within it are git tags of the form
`<family>/v<MAJOR>.<MINOR>.<PATCH>`. Each requirement ID prefix above links to
the family's table of its full prefixes.

v2 is the current major of every family. v1 is a
[retired major](../docs/publication.md#retired-majors): its directories are gone
from `main`, and its releases keep serving at their pinned URLs
([ADR 0038](../docs/adr/0038-v2-one-vocabulary-and-v1-retires.md)). The agent,
desk and project families started at v2 and never had a v1
([ADR 0065](../docs/adr/0065-an-agent-is-a-document-family.md) §8,
[ADR 0072](../docs/adr/0072-a-desk-is-a-document-family.md) §6,
[ADR 0073](../docs/adr/0073-a-project-is-a-document-family.md) §3). Each
other v2 `spec.md` maps every renamed v1 field, value, code and requirement ID
in its "Migration from v1" section.

## <a id="how-the-families-relate"></a>How the families relate

```
core ◄─┬── component ◄─┬── blueprint
       │               └── project
       ├── listing
       ├── agent ──► listing, component
       └── desk ──► listing, agent
```

- **Core defines no kind.** No document declares it and none is validated
  against it alone. Every other family applies it and fixes what it leaves to a
  family ([core v2 §1.1](core/v2/spec.md#family-fixes)). Core also owns the
  `${{ }}` placeholder grammar and the namespaces a family may permit
  ([core v2 §5.2](core/v2/spec.md#placeholder-grammar)), and the five
  validation phases, `parser`, `structural`, `semantic`, `admission` and
  `resolution` ([core v2 §6](core/v2/spec.md#validation-phases)).
- **Blueprint applies component** as well as core: each node of a blueprint
  deploys a component document, a binding supplies each of its inputs from an
  origin, and blueprint reaches component's value schemas through that
  declared dependency. A **deployment** is a blueprint revision deployed with
  the deployment parameters its deployer chose. `admission` checks the
  obligations that need authorized platform context, and `resolution` turns an
  admitted revision into one deployment's values.
- **Listing applies core only.** It presents an item in the catalog without
  influencing how anything in it runs.
- **Agent applies listing and component** as well as core: its charter is
  written in listing's overview Markdown profile and its avatar is held to
  listing's media rules, and its credential slots and model part use
  component's environment-variable grammar and connection protocol registry. It
  names a blueprint only by a catalog reference, and applies no blueprint
  rule.
- **Desk applies listing and agent** as well as core: each part of its charter
  is written in listing's overview Markdown profile and held to listing's media
  rules, and its charter written out fits the agent charter's bound, so it can
  be handed to any agent as its charter. Its access requirements use the agent
  family's system and permission grammars. It names no agent.
- **Project applies component** as well as core: the image repositories its
  config names take the name grammar of component's image references, and its
  project directory is the source root of a component document that has a build
  recipe and no source yet. It names no blueprint and no listing.
- **All of them share core's item directory**
  ([core v2 §4.1](core/v2/spec.md#item-directory)): a catalog item is one
  directory, whose `blueprint.yaml` and `listing.yaml` are its item documents
  and whose component documents sit inside it. In a project that directory is
  `.musher/`, and its `config.yaml` gives the item its name
  ([core v2 §4.1](core/v2/spec.md#item-name)).

Each family names what it applies in the "Normative dependencies" table of its
own §2, and that table, not this diagram, is authoritative.

## <a id="anatomy"></a>Anatomy of a family version

```
specifications/<family>/
  README.md             the family's front page; outside every release
  v<MAJOR>/             one release-please package: one release train
    spec.md             normative prose
    schemas/src/        authored JSON Schema modules (kind families only)
    examples/           example documents, validated in CI (kind families only)
    conformance/        the corpus, in the format docs/conformance.md defines
    registry/           requirement IDs and diagnostic codes as JSON, and for core
                        its ordered lists and the term records; generated by task docs
    interfaces/         JSON Schemas of what is not a document (core, blueprint, agent and desk)
    protocols/          the connection protocol registry (component only)
    dependencies.json   a hash of each specification it depends on (kind families only);
                        generated by task docs, in no release
    CHANGELOG.md        written by release-please, from the first release on
```

Everything under `v<MAJOR>/` belongs to that family version, fixtures included,
so a releasable commit touching it enters that family's next release
([Commit messages](../.github/CONTRIBUTING.md#commit-messages)). A change to a
specification others depend on also changes their `dependencies.json`, so the
same commit enters their next releases too
([ADR 0082](../docs/adr/0082-the-families-that-changed-release-as-one-set.md)).

Build output is not in git. `task bundle` compiles `schemas/src/` into a
self-contained bundle under `dist/`, and every check builds it in memory.

## <a id="what-is-normative"></a>What is normative

Core's `spec.md` defines the behaviour every family shares. A kind family's
`spec.md`, read together with the core specification it applies, defines that
family's complete behaviour. Each has executable forms:

- **The JSON Schema bundle** built from a kind family's `schemas/src/` is the
  executable form of that family's structural validity, and states core's
  envelope rules for that family's documents. Core publishes no document
  schema.
- **The registries** in `registry/` are projections of `spec.md` and the term
  records, committed so a release can deliver them as JSON. They are not a
  second source: `task check:docs` fails when one disagrees with the prose
  ([ADR 0043](../docs/adr/0043-registries-are-released-data-interfaces.md)).
- **The conformance corpus** is the executable form for observable outcomes. A
  family release is covered by its own corpus together with the core corpus.
- **The fixture format**, [docs/conformance.md](../docs/conformance.md),
  defines how every corpus is read: the case layout, what `metadata.json` and
  `diagnostics.json` declare, and the validation scopes an implementation claims. This
  page does not restate it; a corpus means what that page says it means.

The prose, the bundle, the corpora and the fixture format are normative, and
none is permitted to disagree with another. A disagreement between two of them
is a defect in the specification and blocks a release. Until it is fixed the
prose governs, but that is how to read a broken specification, not a licence
for a schema or a fixture to be wrong.

Diagnostic codes (`ERR_*`) and the phase at which validation fails are
normative. Schema `description` fields, examples, generated documentation (the
reference on the site and [docs/traceability.md](../docs/traceability.md)
included), and human-readable validator messages are informative.

What within a single conformance case is normative is set out in
[docs/conformance.md](../docs/conformance.md#what-is-normative).

## <a id="implementing"></a>Implementing a family

1. **Read core first**, then the family. Core's
   [§6 Validation phases](core/v2/spec.md#validation-phases),
   [§7 Diagnostics](core/v2/spec.md#diagnostics) and
   [§8 Conformance](core/v2/spec.md#conformance) apply to every family. A
   family's set of diagnostic codes is its own table plus core's plus those of the
   families it declares as dependencies, so a blueprint implementation reads
   component too. The family version's `registry/diagnostics.json` lists that
   set, with each code's phases, severities and declaring family.
2. **Run two corpora**: the family version's `conformance/`, and core's at the
   core release the family release records
   ([core v2 §9](core/v2/spec.md#core-releases)). That core release is `requires.core` in
   the release's [ledger](../docs/publication.md#the-ledger) entry in
   `published.json`, repeated in `specification.json` inside its release archive
   (`release.json` in an archive cut before
   [ADR 0037](../docs/adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md)).
   Before a family's first release there is no recorded core release: use core
   as it stands on `main`. Core cases run through the parser
   alone. Declare the validation scope you claim, as
   [docs/conformance.md](../docs/conformance.md#validation-scopes) describes.
3. **Trace what you cover.** [docs/traceability.md](../docs/traceability.md)
   maps every requirement ID to the clause stating it and the cases pinning it.

## <a id="draft-or-released-pointer"></a>Draft or released

Nothing in this directory records whether a version has been released: a
`spec.md` on `main` is always the draft of its major's next release. What makes
a version released, and how to tell, is in
[Draft or released](../docs/publication.md#draft-or-released).
