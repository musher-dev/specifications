# Specifications

Each directory in `families/` is one **family**: an independently versioned
specification of one kind of Musher document. Core, the rules every kind shares,
is versioned as a family too, and has [`core/`](core/spec.md) to itself.
The platform API and Musher's internal data models are specified elsewhere.

<a id="kind-family"></a>A **kind family** is a family whose documents declare a
`kind`: today `component`, `blueprint`, `listing`, `agent`, `desk`, `project`,
`computer-template` and `model`. Each publishes a JSON Schema bundle and example documents. Core is
the one family that is not a kind family, as
[How the families relate](#how-the-families-relate) explains.

## <a id="families"></a>Families

| Family | `kind` | Requirement IDs | Describes | Front page | Rendered |
|---|---|---|---|---|---|
| [core](core/spec.md) | none: the base every family applies | [`CORE-*`](core/README.md#requirement-ids) | The rules every Musher document shares: the envelope, version compatibility, the [catalog item](core/spec.md#item-directory), the identifier and placeholder grammars, the YAML profile, validation phases, and shared diagnostics. | [README](core/README.md) | [core v2](https://specifications.musher.dev/reference/core/v2/spec/) |
| [component](families/component/spec.md) | `COMPONENT` | [`COMP-*`](families/component/README.md#requirement-ids) | A reusable, versioned definition that a blueprint node deploys: a workload Musher runs, or an external node, plus the component contract it exposes. | [README](families/component/README.md) | [component v2](https://specifications.musher.dev/reference/component/v2/spec/) |
| [blueprint](families/blueprint/spec.md) | `BLUEPRINT` | [`BP-*`](families/blueprint/README.md#requirement-ids) | A graph of nodes, each deploying a component, that deploys as one unit, and the deployment parameters it asks for. | [README](families/blueprint/README.md) | [blueprint v2](https://specifications.musher.dev/reference/blueprint/v2/spec/) |
| [listing](families/listing/spec.md) | `LISTING` | [`LIST-*`](families/listing/README.md#requirement-ids) | The catalog entry for a blueprint or component item. | [README](families/listing/README.md) | [listing v2](https://specifications.musher.dev/reference/listing/v2/spec/) |
| [agent](families/agent/spec.md) | `AGENT` | [`AGENT-*`](families/agent/README.md#requirement-ids) | An agent: who it is, where it is reached, what it should be given and what it runs on. | [README](families/agent/README.md) | [agent v2](https://specifications.musher.dev/reference/agent/v2/spec/) |
| [desk](families/desk/spec.md) | `DESK` | [`DESK-*`](families/desk/README.md#requirement-ids) | A desk: a standing area of work agents staff, its charter, its kinds of work and what any agent that staffs it must reach. | [README](families/desk/README.md) | [desk v2](https://specifications.musher.dev/reference/desk/v2/spec/) |
| [project](families/project/spec.md) | `PROJECT` | [`PROJ-*`](families/project/README.md#requirement-ids) | A project config, `.musher/config.yaml`: what marks a directory as a Musher project, its slug, and where its images are pushed. | [README](families/project/README.md) | [project v2](https://specifications.musher.dev/reference/project/v2/spec/) |
| [computer-template](families/computer-template/spec.md) | `COMPUTER_TEMPLATE` | [`COMPUTER-*`](families/computer-template/README.md#requirement-ids) | A computer template: the image or dev container that computers agents work on are built from, and the size they need. | [README](families/computer-template/README.md) | [computer-template v2](https://specifications.musher.dev/reference/computer-template/v2/spec/) |
| [model](families/model/spec.md) | `MODEL` | [`MODEL-*`](families/model/README.md#requirement-ids) | An AI model: what it takes in and gives out, its limits, what it is good for, its terms, and how to run it when its weights are public. | [README](families/model/README.md) | [model v2](https://specifications.musher.dev/reference/model/v2/spec/) |

Families version independently, and each release is a git tag of the form
`<family>/v<MAJOR>.<MINOR>.<PATCH>`. A family's directory holds its current
major version alone ([Anatomy of a family](#anatomy)). Each requirement ID prefix above links to
the family's table of its full prefixes.

v2 is the current major of every family. Core, component, blueprint and listing
also had a v1, now a [retired major](../docs/publication.md#retired-majors), and
each of their `spec.md` files maps every renamed v1 field, value, code and
requirement ID in its "Migration from v1" section. The agent, desk, project,
computer-template and model families started at v2
([ADR 0065](../docs/adr/0065-an-agent-is-a-document-family.md) §8,
[ADR 0072](../docs/adr/0072-a-desk-is-a-document-family.md) §6,
[ADR 0073](../docs/adr/0073-a-project-is-a-document-family.md) §3,
[ADR 0085](../docs/adr/0085-a-computer-template-is-a-document-family.md) §2,
[ADR 0090](../docs/adr/0090-a-model-is-a-document-family.md) §2).

## <a id="how-the-families-relate"></a>How the families relate

Every kind family applies core. An arrow points from a family to another it
also applies, and says what it takes.

```mermaid
flowchart BT
    subgraph kinds["Kind families"]
        blueprint -->|"deploys its documents as nodes"| component
        project -->|"image name grammar, source root"| component
        agent -->|"variable names, protocols"| component
        agent -->|"charter Markdown, media rules"| listing
        desk -->|"charter Markdown, media rules"| listing
        desk -->|"access grammars, charter bound"| agent
        computer-template["computer template"] -->|"image grammar, compute bounds"| component
        model -->|"licence and URL grammars"| listing
    end
    kinds ==>|"envelope, YAML profile, grammars, phases"| core
```

- **Core defines no kind.** No document declares it and none is validated
  against it alone. Every other family fixes what core leaves to a family
  ([core v2 §1.1](core/spec.md#family-fixes)). Core also owns the `${{ }}`
  placeholder grammar and the namespaces a family may permit
  ([core v2 §5.2](core/spec.md#placeholder-grammar)).
- **Blueprint** binds each input of a node's component from an origin, and
  reaches component's value schemas through that dependency. A **deployment** is
  a blueprint revision deployed with the deployment parameters its deployer
  chose.
- **Listing** presents an item in the catalog without influencing how anything
  in it runs.
- **Agent** uses component's grammars in its credential slots and model part. It
  names a blueprint only by a catalog reference, and applies no blueprint rule.
- **Desk** writes its charter to fit the agent charter's bound, so it can be
  handed to any agent, beside the agent's own. It names no agent.
- **Project**'s directory is the source root of a component document that has a
  build recipe and no source yet. It names no blueprint and no listing.
- **Computer template** pins its image by digest, which component leaves
  optional, and takes component's shape and bounds for compute. It names no
  agent.
- **Model** states what is true of an AI model wherever it runs. It names no
  provider and no price, and no other family names a model document yet.
- **All of them share core's item directory**
  ([core v2 §4.1](core/spec.md#item-directory)): a catalog item is one
  directory, whose `blueprint.yaml` and `listing.yaml` are its item documents
  and whose component documents sit inside it. In a project that directory is
  `.musher/`, and its `config.yaml` gives the item its name
  ([core v2 §4.1](core/spec.md#item-name)).

Each family names what it applies in the "Normative dependencies" table of its
own §2, and that table, not this diagram, is authoritative.

## <a id="anatomy"></a>Anatomy of a family

```
families/<family>/         one release-please package: one release train
  spec.md                  normative prose; its title declares the major version
  schemas/                 authored JSON Schema modules (kind families only)
  examples/                example documents, validated in CI (kind families only)
  conformance/             the corpus, in the format conformance.md defines
  registry/                requirement IDs and diagnostic codes as JSON, and for core
                           its ordered lists and the term records; generated by task docs
  interfaces/              JSON Schemas of what is not a document (core, blueprint, agent and desk)
  protocols/               the connection protocol registry (component only)
  dependencies.json        a hash of each specification it depends on (kind families only);
                           generated by task docs, in no release
  CHANGELOG.md             written by release-please, from the first release on
  README.md                the family's front page, in no release
```

Core has the same shape in `core/`, without `schemas/` and `examples/`. The
fixture format every corpus follows is [conformance.md](conformance.md), beside
them.

A family holds one major version at a time, and the next one replaces it in
place. Earlier majors are at their tags and on the site
([ADR 0089](../docs/adr/0089-a-version-belongs-to-what-is-published.md)).

Everything here belongs to the family's release, fixtures included, except
`README.md` and `dependencies.json`. A releasable commit touching the directory
enters that family's next release
([Commit messages](../.github/CONTRIBUTING.md#commit-messages)). A change to a
specification others depend on also changes their `dependencies.json`, so the
same commit enters their next releases too
([ADR 0082](../docs/adr/0082-the-families-that-changed-release-as-one-set.md)).

Build output is not in git. `task bundle` compiles `schemas/` into a
self-contained bundle under `dist/`, and every check builds it in memory.

## <a id="what-is-normative"></a>What is normative

Core's `spec.md` defines the behaviour every family shares. A kind family's
`spec.md`, read together with the core specification it applies, defines that
family's complete behaviour. Each has executable forms:

- **The JSON Schema bundle** built from a kind family's `schemas/` is the
  executable form of that family's structural validity, and states core's
  envelope rules for that family's documents. Core publishes no document
  schema.
- **The registries** in `registry/` are projections of `spec.md` and the term
  records, committed so a release can deliver them as JSON. They are not a
  second source: `task check:docs` fails when one disagrees with the prose
  ([ADR 0043](../docs/adr/0043-registries-are-released-data-interfaces.md)).
- **The conformance corpus** is the executable form for observable outcomes. A
  family release is covered by its own corpus together with the core corpus.
- **The fixture format**, [specifications/conformance.md](conformance.md),
  defines how every corpus is read: the case layout, what `metadata.json` and
  `diagnostics.json` declare, and the validation scopes an implementation claims. This
  page does not restate it; a corpus means what that page says it means.

The prose, the bundle, the corpora and the fixture format are normative, and
none is permitted to disagree with another. A disagreement between two of them
is a defect in the specification and blocks a release. Until it is fixed the
prose governs, but that is how to read a broken specification, not a licence
for a schema or a fixture to be wrong. An implementation that disagrees with
what is published here is defective.

Diagnostic codes (`ERR_*`) and the phase at which validation fails are
normative. Schema `description` fields, examples, generated documentation (the
reference on the site and [docs/traceability.md](../docs/traceability.md)
included), and human-readable validator messages are informative.

What within a single conformance case is normative is set out in
[specifications/conformance.md](conformance.md#what-is-normative).

## <a id="implementing"></a>Implementing a family

1. **Read core first**, then the family. Core's
   [§6 Validation phases](core/spec.md#validation-phases),
   [§7 Diagnostics](core/spec.md#diagnostics) and
   [§8 Conformance](core/spec.md#conformance) apply to every family. A
   family's set of diagnostic codes is its own table plus core's plus those of the
   families it declares as dependencies, so a blueprint implementation reads
   component too. The family version's `registry/diagnostics.json` lists that
   set, with each code's phases, severities and declaring family.
2. **Run two corpora**: the family version's `conformance/`, and core's at the
   core release the family release records
   ([core v2 §9](core/spec.md#core-releases)). That core release is `requires.core` in
   the release's [ledger](../docs/publication.md#the-ledger) entry in
   `published.json`, repeated in `specification.json` inside its release archive
   (`release.json` in an archive cut before
   [ADR 0037](../docs/adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md)).
   Before a family's first release there is no recorded core release: use core
   as it stands on `main`. Core cases run through the parser
   alone. Declare the [validation scope](#phases-and-scopes) you claim.
3. **Trace what you cover.** [docs/traceability.md](../docs/traceability.md)
   maps every requirement ID to the clause stating it and the cases pinning it.

### <a id="phases-and-scopes"></a>Phases and scopes

Validation runs in five phases, in order. A **scope** is how far an
implementation goes. Each scope includes the ones inside it, and only a server
can go past `document`.

```mermaid
flowchart LR
    subgraph deployment["scope: deployment"]
        subgraph publication["scope: publication"]
            subgraph document["scope: document"]
                subgraph structuralScope["scope: structural"]
                    subgraph parserScope["scope: parser"]
                        P["parser<br/>YAML profile"]
                    end
                    T["structural<br/>JSON Schema"]
                end
                M["semantic<br/>references, paths"]
            end
            A["admission<br/>account, region, quota"]
        end
        R["resolution<br/>one deployment's values"]
    end
    P --> T --> M --> A --> R
```

[Core v2 §6](core/spec.md#validation-phases) defines the phases, and
[specifications/conformance.md](conformance.md#validation-scopes) which cases each
scope must pass.

## <a id="draft-or-released-pointer"></a>Draft or released

Nothing in this directory records whether a version has been released: a
`spec.md` on `main` is always the draft of its major's next release. What makes
a version released, and how to tell, is in
[Draft or released](../docs/publication.md#draft-or-released).
