# ADR 0073: A project is a document family

- **Status:** Accepted
- **Date:** 2026-12-22
- **Relies on:** [ADR 0005](0005-platform-divergence-reconciliation.md) §1, the pre-publication window
- **Relies on:** [ADR 0007](0007-naming-conventions.md) §4, the DNS label as the grammar of a slug
- **Relies on:** [ADR 0022](0022-the-musher-document-core-specification.md) §2, §4, what core may hold and a family fixes
- **Relies on:** [ADR 0065](0065-an-agent-is-a-document-family.md) §8, starting at v2

## Context

Nothing marks a folder as a Musher project. The CLI's `musher init` writes a
`musher.yaml` of `kind: App` in the folder's root, a shape no specification
defines (musher-dev/musher-cli#105). The catalog keeps each item in a folder
named after it, and the examples keep an application's documents in a `musher/`
folder beside its source. A person cannot tell from a folder whether Musher can
read it, and neither can a tool.

Core v2 adds a second obstacle. `CORE-ITEM-001` requires an item document's
`metadata.slug` to equal the name of the directory holding it. That works for
`items/acme-wiki/blueprint.yaml`. It cannot work for documents kept beside an
application's source in a folder with a conventional name: every item document
in the examples' `musher/` folders fails it today.

A project needs one marker, defined once, that every tool can look for, and a
name that does not depend on where the project was cloned. Adding a family and
changing a core rule are both structural changes, so they need this record
first ([governance](../governance.md#decision-process)).

## Decision

### 1. The marker is `.musher/config.yaml`

**A directory holding `.musher/config.yaml` is a Musher project.** That
directory is the **project directory**. Nothing else marks one: not a
`.musher/` folder without the file, and not a blueprint or a component
document on its own.

The project's documents and media sit directly in `.musher/`, which is their
item root. The project's source stays outside it:

```
storefront/                 the project directory: any name, anywhere
  Dockerfile
  .musher/                  the item root
    config.yaml
    …                       the project's other documents and media
```

One folder keeps what Musher reads apart from what the application is, and the
item rules of core v2 §4 apply to it as they stand. A path that leaves
`.musher/` leaves the item.

### 2. The slug is read from the config

The name of the project directory is not a fact about the project. A second
clone, a worktree, a CI checkout, a downloaded archive and a fork each give it
another name, and the documents must mean the same thing in all of them. The
name `.musher` is the same for every project, so it identifies none.

So the config states the slug, and the project's other documents are measured
against it. Core v2 defines an **item name**: the item directory's name, except
in an item root named `.musher`, where it is the `metadata.slug` of the
`config.yaml` in that root. `CORE-ITEM-001` compares a slug with the item name.
Where there is no `config.yaml`, or it cannot be read for a slug, the
directory's name still applies, and every item document there fails with
`ERR_SLUG_MISMATCH` as it does today.

This goes into core because it passes
[ADR 0022](0022-the-musher-document-core-specification.md) §2's test: it names a
file and no kind, every family with an item document applies it, and it only
relaxes. `.musher` is outside the DNS-label grammar, so no item document in such
a directory was ever valid.

### 3. The family

The family is `project`, its documents declare `kind: PROJECT`, its item
document is `config.yaml`, and its requirement ID prefix is `PROJ-`. It applies
two specifications:

| Specification | What the project family takes from it |
|---|---|
| core v2 | The envelope, the item rules, the YAML profile, the phases and the shared diagnostics |
| component v2 | The name grammar of an OCI image reference, the build recipe and its source root |

`metadata` holds `slug` and nothing else. `spec` may be empty. Its one field,
`images`, says where the image built from each component document of the item is
pushed. That is a fact about the project and not about the component: the
component document records the image once it exists, and a fork pushes its own
somewhere else.

Like agent and desk, the family starts at **v2**
([ADR 0065](0065-an-agent-is-a-document-family.md) §8): the release-please
package has `initial-version: 2.0.0` and a manifest entry of `0.0.0`, and there
is no project v1.

### 4. What the config leaves out

| Left out | Why |
|---|---|
| A list of member projects or workspaces | Each project is marked by its own config, so a tool finds them. A list is a second record of the same fact, and goes stale. |
| Deployment settings, such as replicas and the environment | They belong to one deployment and differ between two of them. They are given when deploying. |
| A name or a description | The documents beside the config carry the ones people see. A copy here would disagree with them. |
| Local state, such as the last deployment or a login | The config is committed and shared. State belongs to one person's machine or to the platform. |
| Any mention of a blueprint, a listing or a catalog | A project need not have any of them, and how they are divided may change. A tool is given a path, and reads what is there. |

Each can be added later as an optional field, which is a minor release. None
could be removed again within v2.

### 5. How this releases

Core's change is a relaxation, and its term records gain a context, `project`,
and a `source` that may cite `project v<N> §<n>`. Core releases a minor
version, and each dependent family then releases against it. The item name is
pinned by cases in listing's corpus, because core's own corpus holds only
`parser` cases and an item needs a document of some family
([ADR 0022](0022-the-musher-document-core-specification.md) §6).

The project family records its first release, `project/v2.0.0`, after core and
component. The release order becomes core, then component, then blueprint,
listing and project, then agent, then desk.

## Alternatives considered

**A `musher.yaml` in the project directory.** It is one file fewer to explain.
But a project also has documents and media, which need a folder either way, so
a project would be marked in one place and described in another. The CLI's
existing `musher.yaml` has a different shape under the same name, so finding
one would not say which it is.

**TOML.** It is common for configuration. Every Musher document is written in
core's YAML profile, with one parser, one set of bounds and one set of
diagnostics. A second syntax would need its own of each, and an author would
write two languages in one folder.

**Another file name, such as `project.yaml`.** Every other item document is
named after its kind. This one is the configuration of the folder it sits in,
and `config` is what people look for in a tool's own folder. The name is
generic, so an editor binds the schema to `.musher/config.yaml` and never to
`config.yaml` alone.

**The project directory's name as the slug.** It needs no change to core beyond
reading the parent's name, and it breaks on the first clone into another name.

**A marker with no contents.** An empty file would mark the project and leave
its slug to be repeated by every document, with nothing to say which is right.

**The image repository on the component document.** It would sit beside the
build recipe it belongs to. But a component document is published and reused,
and where one project pushes its builds is no part of what it defines.

## Consequences

A new family, `project`, at `specifications/project/v2`, with its schema,
prose, examples, a corpus and its registries. Core §4 gains the item name, and
the `core.kind` record gains `PROJECT`. The family is registered everywhere a
family is listed: release-please, the release outputs, the site and catalog,
commit scopes, the release notification and the term records.

A document that was valid stays valid. Tools that read `.musher/` must read
`config.yaml` before they judge the slug of anything beside it. A validator
holding an older core release rejects those documents with `ERR_SLUG_MISMATCH`.

The prose of the blueprint, listing, agent and desk families still says that
`CORE-ITEM-001` binds a slug to the item directory's name. Core states that
those words mean the item name, and each family's prose can follow when it next
changes.

The project family is unreleased until `project/v2.0.0` is tagged, and
[ADR 0005](0005-platform-divergence-reconciliation.md) §1's window is open until
then.
