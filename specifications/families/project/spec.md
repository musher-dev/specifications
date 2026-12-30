# Musher Project Document Specification, version 2

**Status:** Stable
**Family:** `project`
**Schema:** `https://specifications.musher.dev/project/v2/project.schema.json`

The key words "MUST", "MUST NOT", "REQUIRED", "SHALL", "SHALL NOT",
"SHOULD", "SHOULD NOT", "RECOMMENDED", "NOT RECOMMENDED", "MAY", and
"OPTIONAL" in this document are to be interpreted as described in
BCP 14 [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) and
[RFC 8174](https://www.rfc-editor.org/rfc/rfc8174) when, and only when, they
appear in all capitals, as shown here.

> **What is normative.** This document, together with the specifications it
> applies ([§2](#envelope)), defines the complete behaviour of this
> specification. The JSON Schema bundle is its executable form for structural
> validity, and the [conformance corpus](../../conformance.md) is its
> executable form for observable outcomes. Both are normative, and neither is
> permitted to disagree with this document or with the other. Schema
> `description` fields, examples, generated documentation, and validator
> message text are informative.
>
> A disagreement between two normative artifacts is a defect in this
> specification and blocks a release. Until it is fixed this document governs.
> That is how to read a broken specification, not a licence for the schema to
> be wrong.

---

## <a id="scope"></a>1. Scope

A **project config** is the file `.musher/config.yaml`. It does two things: it
marks the directory holding `.musher/` as a Musher project, and it states the
project's slug. It is written by a person or a tool, committed with the project
and read by every tool that needs to know what a directory is.

**One file marks a project, and nothing else does.** A `.musher/` directory
without a `config.yaml` is not a project, and neither is a directory that only
holds a component document or another item document.

[ADR 0073](../../../docs/adr/0073-a-project-is-a-document-family.md) records why
the marker is this file and why the slug is read from it.

### <a id="terms"></a>1.1 Terms

- **Project**: a directory and what it holds, marked for Musher by the
  `.musher/config.yaml` in it.
- **Project directory**: the directory holding a project's `.musher/`, which is
  the parent of the item root ([§3](#identity)). The project's source, where it
  has any, sits there too.
- **Project config**: the document this specification defines.

### <a id="left-out"></a>1.2 What the config leaves out

Each fact below belongs somewhere else. A config MUST NOT carry any of them,
and the schema defines no field that could:

| Left out | Where it belongs |
|---|---|
| Other projects, as a list of members | Each is marked by its own config. A directory inside a project directory may be a project too, and neither config says anything about the other |
| Replicas, an environment or any other deployment setting | The deployment, chosen when deploying |
| A name or a description of the project | The project's other documents |
| A registry credential, or any other secret ([§9](#security)) | The machine the tool runs on, whose user holds it |
| The last deployment, a login or other local state | The platform, or the machine the tool runs on |
| Which other documents the project holds | The item root, whose files a tool reads |
| The work being done on the project | A desk's worklist ([desk §13](../desk/spec.md#worklist)), or the application the work came from |

## <a id="envelope"></a>2. Document envelope

```yaml
specVersion: v2
kind: PROJECT
metadata: { slug: … }
spec: {}
```

A project config is a Musher document as the
[Musher Document Core Specification](../../core/spec.md) defines one, and
every rule of core v2 applies to it. This family fixes what
[core v2 §1.1 (What a family fixes)](../../core/spec.md#family-fixes) leaves
to a family:

| Left to the family | This family |
|---|---|
| `kind` ([`CORE-ENV-002`](../../core/spec.md#CORE-ENV-002)) | `PROJECT` |
| `metadata` ([`CORE-ENV-003`](../../core/spec.md#CORE-ENV-003)) | [§3](#identity) |
| Fields accepting `null` ([`CORE-ENV-007`](../../core/spec.md#CORE-ENV-007)) | None |
| Item document ([core v2 §4.1](../../core/spec.md#item-directory)) | `config.yaml` |

`spec` is REQUIRED, as in every family, and is written `{}` when the project
configures nothing. `spec:` with nothing after it is `null`, which no field here
accepts.

This specification narrows core v2 where it says so and relaxes it nowhere. It
cites core by its major version ("core v2 §N"), and the core release a release
of this family was built and tested against is recorded with that release
([core v2 §9](../../core/spec.md#core-releases)).

The family applies component for the name in an image reference and for the
build recipe and its source root.

**Normative dependencies**

| Specification | Major version |
|---|---|
| [core](../../core/spec.md) | v2 |
| [component](../component/spec.md) | v2 |

## <a id="identity"></a>3. Identity and location

```
<project directory>/      any name, anywhere
  .musher/                the item root
    config.yaml           this document
    …                     the project's other documents, and its media
```

`config.yaml` is this family's item document, so `.musher/` is the item root
[core v2 §4.1](../../core/spec.md#item-directory) defines, and the project's
other item documents sit beside the config in it, whichever families they are
of: a blueprint and its listing, an agent document or a desk document.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="PROJ-ID-001"></a>`PROJ-ID-001` | `metadata` MUST hold `slug`, in the DNS-label grammar ([core v2 §5.1](../../core/spec.md#dns-label-grammar)), and MUST hold nothing else. | `structural` | `ERR_MISSING_FIELD` without a slug, `ERR_UNKNOWN_FIELD` with another field, `ERR_INVALID_VALUE` for a slug outside the grammar | `/metadata`, or `/metadata/slug` for its value |
| <a id="PROJ-LOC-001"></a>`PROJ-LOC-001` | The item root MUST be named `.musher`. | `semantic` | `ERR_PROJECT_LOCATION` | `""` |

**The slug names the project, and the project directory does not.** A clone, a
worktree, a CI checkout and a downloaded archive may each give the project
directory another name. The slug need not equal any of them, and a tool MUST
NOT report that it differs.

**Every other item document in `.musher/` carries this slug.** The item name of
an item root named `.musher` is the slug its `config.yaml` states
([core v2 §4.1](../../core/spec.md#item-name)), and
[`CORE-ITEM-001`](../../core/spec.md#CORE-ITEM-001) compares each item
document's slug with it. The config meets that rule by stating the name. A
config outside `.musher/` does not state a name for anything: it breaks
`PROJ-LOC-001`, and its own slug is compared with its directory's name.

A config handed over without a directory has no item root, and the
no-directory rule of core v2 §4.1 applies to every rule here that reads one.

## <a id="images"></a>4. Images

`images` is OPTIONAL. It says where the image built from each of the project's
component documents is pushed:

```yaml
spec:
  images:
    storefront: ghcr.io/acme/storefront
    worker: ghcr.io/acme/storefront-worker
```

A key names a component document of the item
([core v2 §4.1](../../core/spec.md#component-documents)) by its **file
stem**: its file name without the `.yaml` or `.yml` ending, whichever directory
of the item holds it. `.musher/components/storefront.yaml` is `storefront`. A
component document states no name of its own, and its file stem is the name it
answers to ([component §4](../component/spec.md#metadata)).

A value is an image repository: the name part of an OCI image reference as
[`COMP-SRC-002`](../component/spec.md#COMP-SRC-002) defines one, without
the tag and without the digest. A build decides both of those, so neither can be
written before it.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="PROJ-IMG-001"></a>`PROJ-IMG-001` | Each key of `images` MUST be in the DNS-label grammar ([core v2 §5.1](../../core/spec.md#dns-label-grammar)), and each value MUST be the name of an OCI image reference, at most 512 characters, with no tag and no digest. | `structural` | `ERR_INVALID_VALUE` | `/spec/images` for a key, `/spec/images/<key>` for a value |
| <a id="PROJ-IMG-002"></a>`PROJ-IMG-002` | Each key of `images` MUST be the file stem of exactly one component document of the item, compared character for character. | `semantic` | `ERR_INVALID_IMAGE_COMPONENT` | `/spec/images/<key>` |

Two component documents may share a stem, such as `web.yaml` in two
directories, as long as no key names it.

A component document that no key names is not an error: the config does not say
where its image goes, and the tool that builds it asks or is told. A key may
also name a component document that is not built from the project, and then
nothing reads the entry.

## <a id="building"></a>5. Building from the project directory

A component document may carry a `build` and no `source` while it is being
written ([`COMP-BUILD-001`](../component/spec.md#COMP-BUILD-001)). Its
build recipe is complete, but nothing says what it is built from: component
defines a source root for a `git` and for an `upload` source only
([component §5.1](../component/spec.md#source)).

<a id="PROJ-BUILD-001"></a>**`PROJ-BUILD-001`**: In a project, the project
directory supplies the source root. A tool that builds a component document of
the item whose workload carries a `build` and no `source` MUST take the project
directory as the source root.

`build.context` is relative to it, so `context: .` is the whole project
directory and `context: services/api` is `services/api` inside it. Everything
component says of a source root and of a build context then applies, including
that the build reads nothing outside `context`
([`COMP-BUILD-005`](../component/spec.md#COMP-BUILD-005)).

A component document that carries a `source` is built or run from that source,
whether or not it sits in a project. What a tool does with the image it built
is the tool's to define. Publishing the component still requires a `source`
([`COMP-SRC-004`](../component/spec.md#COMP-SRC-004)).

## <a id="validation-phases"></a>6. Validation phases

As defined in [core v2 §6](../../core/spec.md#validation-phases), and
written in the YAML profile
[core v2 §6.2](../../core/spec.md#yaml-profile) states. This family's rules
run in three of the five phases:

| Phase | This family's rules |
|---|---|
| `parser` | None of its own |
| `structural` | The schema, including [`PROJ-ID-001`](#PROJ-ID-001) and [`PROJ-IMG-001`](#PROJ-IMG-001) |
| `semantic` | [`PROJ-LOC-001`](#PROJ-LOC-001) and [`PROJ-IMG-002`](#PROJ-IMG-002) |

A config is neither published on its own nor deployed, so it has no `admission`
and no `resolution` rules.

## <a id="diagnostics"></a>7. Diagnostics

The codes in [core v2 §7](../../core/spec.md#diagnostics) apply to every
document in this family, and so do those of the family [§2](#envelope) declares
as a dependency. This family adds:

| Code | Phase | Meaning |
|---|---|---|
| `ERR_PROJECT_LOCATION` | `semantic` | The config's item root is not named `.musher`. |
| `ERR_INVALID_IMAGE_COMPONENT` | `semantic` | A key of `images` is the file stem of no component document of the item, or of more than one. |

### <a id="conformance"></a>7.1 Conformance

An implementation conforms to this specification when it produces the declared
outcome for every case in [this family's corpus](conformance/), and in the
corpora of core and of the family [§2](#envelope) declares, at the releases the
release records ([core v2 §8](../../core/spec.md#conformance)). It MUST
declare the validation scope it claims, as
[core v2 §8](../../core/spec.md#conformance) requires. A skipped case is
never a passed one.

[`PROJ-BUILD-001`](#PROJ-BUILD-001) states what a tool that builds does. No
document can break it, so no case pins it.

## <a id="known-debt"></a><a id="not-supported"></a>8. Not supported in v2

Each row is something v2 does not accept, with how it would be accepted. Every
row closes by a relaxation: accepting documents v2 rejects, or defining what v2
leaves undefined. Each is therefore a minor release whenever someone needs it.

| Not supported | Why | How it closes |
|---|---|---|
| Any fact [§1.2](#left-out) lists | It belongs somewhere else | An optional field, by a later ADR |
| A source root above or beside the project directory | A project is built from what it holds | An optional field naming the source root |
| A tag or a digest in `images` | A build decides both | An optional field saying how a tag is chosen |
| A component document whose file stem is outside the DNS-label grammar, as a key of `images` | One grammar for a name of this kind ([ADR 0007](../../../docs/adr/0007-naming-conventions.md) §4) | Widen the grammar of a key |

## <a id="security"></a>9. Security considerations

[Core v2 §11](../../core/spec.md#security) applies in full: a project config
is untrusted input. This section adds what is specific to projects.

**A config never holds a secret.** It is committed and shared. An author MUST
NOT write a credential, or any other secret, in any field of a config. An
implementation that finds a recognisable credential in one SHOULD refuse the
document and MUST NOT echo the value in a diagnostic
([core v2 §11](../../core/spec.md#security)).

**A config never grants trust.** It says what a directory is, and nothing about
who wrote it or whether its contents are safe.

<a id="PROJ-SEC-001"></a>**`PROJ-SEC-001`**: A tool MUST NOT take the presence
of a config, or anything in it, as permission to run, build, push or deploy what
the directory holds. A directory a person has only downloaded can carry one.

**An image repository is a destination the author chose.** A tool pushes to it
with the credentials its user holds for that registry, so a config from someone
else can send a build where its author wants it. A tool SHOULD show the
repository before it first pushes to it.

**A build reads the project directory.** `context: .` puts every file of the
project directory in the build context, files that are not committed included. A
tool SHOULD honour the ignore file its builder defines, so that a local
credential stays out of an image.
