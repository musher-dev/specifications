# Musher Computer Template Document Specification, version 2

**Status:** Stable
**Family:** `computer-template`
**Schema:** `https://specifications.musher.dev/computer-template/v2/computer-template.schema.json`

The key words "MUST", "MUST NOT", "REQUIRED", "SHALL", "SHALL NOT",
"SHOULD", "SHOULD NOT", "RECOMMENDED", "NOT RECOMMENDED", "MAY", and
"OPTIONAL" in this document are to be interpreted as described in
BCP 14 [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) and
[RFC 8174](https://www.rfc-editor.org/rfc/rfc8174) when, and only when, they
appear in all capitals, as shown here.

> **What is normative.** This document, together with the specifications it
> applies ([§2](#envelope)), defines the complete behaviour of this
> specification. The JSON Schema bundle is its executable form for structural
> validity, and the [conformance corpus](../../../docs/conformance.md) is its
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

A **computer template** is the file `computer-template.yaml`. It says what a
computer that agents work on is built from: an image or a dev container, for
which CPU architectures, and how much compute it needs. It is written by hand,
kept in a repository and reviewed like any other file.

[ADR 0085](../../../docs/adr/0085-a-computer-template-is-a-document-family.md)
records why it is a family of its own.

### <a id="terms"></a>1.1 Terms

- **Computer template**: the document this specification defines.
- **Template source**: the one thing a computer is built from, an image or a
  `devcontainer.json` ([§5](#source)).
- **Recommended size**: the vCPUs and memory a template suggests
  ([§7](#compute)).

### <a id="template-and-computer"></a>1.2 A template is not a computer

A computer is a running machine an agent works on. A template is what computers
are built from, and one template makes many:

```
 computer-template.yaml            computers
 (a file, in a repository)         (machines, on a platform)

                        build   +--> computer A, running
 musher-dev-container  ---------+--> computer B, running
                                +--> computer C, stopped
```

| | Computer template | Computer |
|---|---|---|
| Is | A document | A machine |
| Comes from | An author | A platform or a person, who makes it from a template |
| Is found by | Its slug and its place in a repository | An identifier its platform gives it |
| Changes | When someone edits the file | As the agent works |

Editing a template changes no computer that already exists. The next one made
from it gets the change.

An agent document says which machine an agent works on in `parts.computer`
([agent v2 §8](../../agent/v2/spec.md#parts)). That is the computer, and it
does not name a template yet ([§10](#not-supported)). What a running computer
reports about itself is
[agent v2 §10.2](../../agent/v2/spec.md#computer).

### <a id="left-out"></a>1.3 What a template leaves out

The schema has no field for any of these, because each belongs somewhere else:

| Left out | Where it belongs |
|---|---|
| A credential, or the value of one ([§11](#security)) | The platform, or the environment the computer runs in |
| A price, a compute profile, a provider or a region | The platform that runs the computer |
| The size a computer gets | The blueprint node that runs it ([§7](#compute)) |
| Anything about one running computer | The platform, and [agent v2 §10.2](../../agent/v2/spec.md#computer) |

## <a id="envelope"></a>2. Document envelope

```yaml
specVersion: v2
kind: COMPUTER_TEMPLATE
metadata: { slug: … }
spec: { name: …, source: …, cpuArchitectures: … }
```

A computer template is a Musher document as the
[Musher Document Core Specification](../../core/v2/spec.md) defines one, and
every rule of core v2 applies to it. This family fixes what
[core v2 §1.1 (What a family fixes)](../../core/v2/spec.md#family-fixes) leaves
to a family:

| Left to the family | This family |
|---|---|
| `kind` ([`CORE-ENV-002`](../../core/v2/spec.md#CORE-ENV-002)) | `COMPUTER_TEMPLATE` |
| `metadata` ([`CORE-ENV-003`](../../core/v2/spec.md#CORE-ENV-003)) | [§3](#identity) |
| Fields accepting `null` ([`CORE-ENV-007`](../../core/v2/spec.md#CORE-ENV-007)) | None |
| Item document ([core v2 §4.1](../../core/v2/spec.md#item-directory)) | `computer-template.yaml` |

This specification narrows core v2 where it says so and relaxes it nowhere. It
cites core by its major version ("core v2 §N"), and the core release a release
of this family was built and tested against is recorded with that release
([core v2 §9](../../core/v2/spec.md#core-releases)).

The family applies component for the grammar of an image reference and for the
shape of `compute`.

**Normative dependencies**

| Specification | Major version |
|---|---|
| [core](../../core/v2/spec.md) | v2 |
| [component](../../component/v2/spec.md) | v2 |

## <a id="identity"></a>3. Identity and location

```
musher-dev-container/          the item root, named by the slug
  computer-template.yaml       this document
  .devcontainer/
    devcontainer.json          what spec.source names, when it is a dev container
```

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="COMPUTER-ID-001"></a>`COMPUTER-ID-001` | `metadata` MUST hold `slug`, in the DNS-label grammar ([core v2 §5.1](../../core/v2/spec.md#dns-label-grammar)), and MUST hold nothing else. | `structural` | `ERR_MISSING_FIELD` without a slug, `ERR_UNKNOWN_FIELD` with another field, `ERR_INVALID_VALUE` for a slug outside the grammar | `/metadata`, or `/metadata/slug` for its value |

The slug equals the item name, as every item document's does
([`CORE-ITEM-001`](../../core/v2/spec.md#CORE-ITEM-001)). A template handed over
without a directory has no item root, and the no-directory rule of
[core v2 §4.1](../../core/v2/spec.md#item-directory) applies to every rule here
that reads one.

## <a id="details"></a>4. Name and description

`name` is how people name the template, such as "Musher dev container". It need
not be unique. `description` is OPTIONAL and says in one line what a computer
made from it has on it. Both are plain text: a reader shows them as written,
never as Markdown.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="COMPUTER-TEXT-001"></a>`COMPUTER-TEXT-001` | `name` is REQUIRED and MUST be 1 to 200 characters. `description`, when present, MUST be 1 to 280 characters. | `structural` | `ERR_MISSING_FIELD` without a name, `ERR_INVALID_VALUE` for a length | `/spec`, or the field |

## <a id="source"></a>5. Source

`source` says what the computer is built from:

```yaml
source:
  image: ghcr.io/acme/computer@sha256:…
```

```yaml
source:
  devContainer: { path: .devcontainer/devcontainer.json }
```

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="COMPUTER-SRC-001"></a>`COMPUTER-SRC-001` | `source` is REQUIRED and MUST hold exactly one of `image` and `devContainer`. | `structural` | `ERR_MISSING_FIELD` for no `source` or neither, `ERR_INVALID_VALUE` for both | `/spec` for no `source`, or `/spec/source` |

### <a id="image"></a>5.1 An image

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="COMPUTER-SRC-002"></a>`COMPUTER-SRC-002` | `image` MUST be an OCI image reference as [`COMP-SRC-002`](../../component/v2/spec.md#COMP-SRC-002) defines one, at most 512 characters, and MUST carry its SHA-256 digest. | `structural` | `ERR_INVALID_VALUE` | `/spec/source/image` |

A component may name a tag alone; a template may not. A tag moves, so two
computers built from one revision of a template would differ. A tag may stand
before the digest for people to read, and the digest decides.

### <a id="dev-container"></a>5.2 A dev container

`devContainer.path` names a `devcontainer.json`, the public format for a
development container. The
[Dev Container Specification](https://containers.dev/implementors/spec/) says
what the file means, and nothing here repeats it.

The path is relative to the item root, wherever `computer-template.yaml` is
opened from.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="COMPUTER-DEV-001"></a>`COMPUTER-DEV-001` | `path` is REQUIRED and MUST be segments joined by `/`, at most 512 characters in all. The last MUST be `devcontainer.json` or `.devcontainer.json`. Each earlier one MUST be letters, digits, `.`, `_` and `-`, and begin with a letter, a digit or `_`, after at most one `.`. | `structural` | `ERR_MISSING_FIELD` without a path, `ERR_INVALID_VALUE` for its value | `/spec/source/devContainer`, or its `path` |
| <a id="COMPUTER-DEV-002"></a>`COMPUTER-DEV-002` | The path MUST resolve to a file that exists. | `semantic` | `ERR_DEV_CONTAINER_NOT_FOUND` | `/spec/source/devContainer/path` |
| <a id="COMPUTER-DEV-003"></a>`COMPUTER-DEV-003` | The path MUST resolve to a location inside the item root, decided as [core v2 §11](../../core/v2/spec.md#security) says. | `semantic` | `ERR_DEV_CONTAINER_ESCAPE`, and not `ERR_DEV_CONTAINER_NOT_FOUND` as well | `/spec/source/devContainer/path` |
| <a id="COMPUTER-DEV-004"></a>`COMPUTER-DEV-004` | Validation MUST NOT judge what the file holds, run anything it names, or fetch anything it names. | `semantic` | None: a template is valid whatever its `devcontainer.json` says | none |

The grammar cannot spell `..` or an absolute path, so only a symbolic link can
lead out of the item.

A `devcontainer.json` may itself name an image by tag. That is its author's
choice, and it means two computers built from one revision can differ. An author
who needs them equal names an image here instead.

## <a id="cpu-architectures"></a>6. CPU architectures

`cpuArchitectures` lists what the source is built for. A platform places a
computer on a machine of one of these.

An image is already built, so its template states them. A dev container is not:
its `devcontainer.json` does not say what it can be built for, and its author
states them only to limit it. Without them, the build decides.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="COMPUTER-ARCH-001"></a>`COMPUTER-ARCH-001` | `cpuArchitectures` is REQUIRED beside `source.image` and OPTIONAL beside `source.devContainer`. When present, it MUST list at least one of `x86_64` and `arm64`, nothing else, and none twice. | `structural` | `ERR_MISSING_FIELD` for an image without it, `ERR_INVALID_VALUE` otherwise | `/spec`, `/spec/cpuArchitectures`, or the entry |

The names are the ones a blueprint's placement uses
([blueprint §4.4](../../blueprint/v2/spec.md#placement-constraints)). Validation does not
open the image to see whether the list is true.

## <a id="compute"></a>7. Compute

`compute` is OPTIONAL. It suggests a size:

```yaml
compute:
  minimum: { vcpus: 2, memoryMiB: 4096 }
  recommended: { vcpus: 4, memoryMiB: 8192 }
```

`minimum` is the least a computer made from the template is expected to work
with, and `recommended` is what its author suggests. Each is OPTIONAL.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="COMPUTER-COMPUTE-001"></a>`COMPUTER-COMPUTE-001` | `minimum` and `recommended` MUST each have the shape and bounds [`COMP-COMPUTE-001`](../../component/v2/spec.md#COMP-COMPUTE-001) gives them: `vcpus`, a number greater than 0 and at most 256, and `memoryMiB`, an integer from 64 to 4194304. | `structural` | `ERR_MISSING_FIELD` at the object lacking a figure, `ERR_INVALID_VALUE` at a figure out of range | `/spec/compute/<member>`, or the figure |
| <a id="COMPUTER-COMPUTE-002"></a>`COMPUTER-COMPUTE-002` | `recommended`, beside a `minimum`, MUST be at or above it in both figures, as [`COMP-COMPUTE-002`](../../component/v2/spec.md#COMP-COMPUTE-002) says for a component. | `semantic` | `ERR_INVALID_COMPUTE` | each `/spec/compute/recommended/<figure>` below its minimum |

**The template suggests and the blueprint node decides.** A computer that runs
on a deployment gets the compute profile its node names
([blueprint §4.3](../../blueprint/v2/spec.md#node-compute)), whatever the
template says.

## <a id="validation-phases"></a>8. Validation phases

As defined in [core v2 §6](../../core/v2/spec.md#validation-phases), and
written in the YAML profile
[core v2 §6.2](../../core/v2/spec.md#yaml-profile) states. This family's rules
run in two of the five phases:

| Phase | This family's rules |
|---|---|
| `structural` | The schema: [`COMPUTER-ID-001`](#COMPUTER-ID-001), [`COMPUTER-TEXT-001`](#COMPUTER-TEXT-001), [`COMPUTER-SRC-001`](#COMPUTER-SRC-001), [`COMPUTER-SRC-002`](#COMPUTER-SRC-002), [`COMPUTER-DEV-001`](#COMPUTER-DEV-001), [`COMPUTER-ARCH-001`](#COMPUTER-ARCH-001) and [`COMPUTER-COMPUTE-001`](#COMPUTER-COMPUTE-001) |
| `semantic` | [`COMPUTER-DEV-002`](#COMPUTER-DEV-002), [`COMPUTER-DEV-003`](#COMPUTER-DEV-003), [`COMPUTER-DEV-004`](#COMPUTER-DEV-004) and [`COMPUTER-COMPUTE-002`](#COMPUTER-COMPUTE-002) |

Whether a registry serves the image, and whether the dev container builds, is
found out when a computer is made. No validation phase decides it.

## <a id="diagnostics"></a>9. Diagnostics

The codes in [core v2 §7](../../core/v2/spec.md#diagnostics) apply to every
document in this family, and so do those of the family [§2](#envelope) declares
as a dependency, `ERR_INVALID_COMPUTE` among them. This family adds:

| Code | Phase | Meaning |
|---|---|---|
| `ERR_DEV_CONTAINER_NOT_FOUND` | `semantic` | `devContainer.path` names no file of the item. |
| `ERR_DEV_CONTAINER_ESCAPE` | `semantic` | `devContainer.path` resolves outside the item root. |

### <a id="conformance"></a>9.1 Conformance

An implementation conforms to this specification when it produces the declared
outcome for every case in [this family's corpus](conformance/), and in the
corpora of core and of the family [§2](#envelope) declares, at the releases the
release records, and declares the validation scope it claims
([core v2 §8](../../core/v2/spec.md#conformance)).

## <a id="known-debt"></a><a id="not-supported"></a>10. Not supported in v2

Each row closes by a relaxation: accepting documents v2 rejects. Each is
therefore a minor release whenever someone needs it.

| Not supported | Until then | How it closes |
|---|---|---|
| Dev Container Features on top of an image | A `devcontainer.json` that lists them | An optional field |
| Files to write, and commands to run, before the computer is used | A `devcontainer.json`, or an image that already holds them | Optional fields |
| Credential slots: the names of the credentials the computer needs | The agent document's `credentials` ([agent v2 §6.1](../../agent/v2/spec.md#credentials)) | An optional field holding names, never values |
| Rules for what the computer may reach on the network | The platform's own settings | An optional field |
| An agent document naming a template in `parts.computer` | The platform keeps which template an agent's computer uses | A new member there, in the agent family |
| A `devcontainer.json` outside the item, such as one beside a project's `.musher/` | Keep the template in the directory that holds it | An optional field naming where the path starts |
| A disk size | The volume of the deployment the computer runs on | An optional figure in `compute` |
| Another CPU architecture | Nothing: such a computer has no template | A new value |

## <a id="security"></a>11. Security considerations

[Core v2 §11](../../core/v2/spec.md#security) applies in full: a computer
template is untrusted input. This section adds what is specific to it.

<a id="COMPUTER-SEC-001"></a>**`COMPUTER-SEC-001`**: A template MUST NOT hold a
credential or the value of one, in any field. It is committed, shared and built
into every computer made from it. No field is meant for one, and an
implementation that finds one says where and never repeats the value.

**A `devcontainer.json` is untrusted input too.** It can name commands that run
on the machine that builds it, before any container exists, and it can ask for a
privileged container or for a folder of its host. Validation only looks at where
the file is ([`COMPUTER-DEV-004`](#COMPUTER-DEV-004)), so a valid template says
nothing about whether its file is safe. A platform SHOULD build one only where
the build can reach nothing of the platform's or of another customer's, and
SHOULD refuse what it does not offer rather than ignore it.

**A digest says which image, not whose.** It proves that two computers run the
same bytes, and nothing about who made them. A platform SHOULD decide which
registries it takes images from.
