# Musher Model Document Specification, version 2

**Status:** Stable
**Family:** `model`
**Schema:** `https://specifications.musher.dev/model/v2/model.schema.json`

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

A **model document** is the file `model.yaml`. It says what one AI model is: who
made it, what it takes in and gives out, how much it accepts, what it is good for
and on what terms. For a model whose files are public, it also says how to run it.
People choose a model by it, and software reads the same facts from it.

It is written by whoever offers the model, from what the model's maker publishes,
and reviewed like any other file.
[ADR 0090](../../../docs/adr/0090-a-model-is-a-document-family.md) records why it is a
family of its own, and which existing formats it follows.

### <a id="terms"></a>1.1 Terms

- **Model document**: the document this specification defines. The page a person
  reads is often called a model card.
- **Model ID**: the name a request gives to say which model it wants
  ([§3](#identity)).
- **Token**: the unit a model reads and writes text in, about four characters of
  English ([§7](#limits)).
- **Weights**: the files a model is loaded from ([§10](#weights)).
- **Model engine**: the program that loads weights and answers requests, such as
  vLLM ([§11](#engines)).

### <a id="true-everywhere"></a>1.2 Only what is true wherever the model runs

One model is often reached through more than one company, and may also run on an
organization's own machine. This document holds what stays the same. Everything
else belongs to the place that serves it:

| Left out | Where it belongs |
|---|---|
| A price, a provider, a region or a rate limit | The platform |
| Whether the model is on offer, and which model replaces it | The platform |
| A credential, or the value of one ([§16](#security)) | The platform |
| Streaming, structured output and prompt caching | The connection. The [protocol registry](../component/spec.md#protocol-registry) lists the capabilities one can declare |
| How the model was trained, tested and made safe | The maker's own model card, which `modelCardURL` links to ([§9](#terms-of-use)) |

[§10](#weights) and [§11](#engines) are about running the model, and are true of
the weights and the engine they name.

### <a id="complete"></a>1.3 A valid document is a complete one

The rules below ask for every fact a person or a program needs before choosing a
model. A platform can therefore ask for a valid document before it offers a
model, and the diagnostics say what is still missing.

What it means to leave an optional field out is said where the field is defined.

## <a id="envelope"></a>2. Document envelope

```yaml
specVersion: v2
kind: MODEL
metadata: { slug: … }
spec: { modelID: …, name: …, author: …, type: …, … }
```

A model document is a Musher document as the
[Musher Document Core Specification](../../core/spec.md) defines one, and
every rule of core v2 applies to it. This family fixes what
[core v2 §1.1 (What a family fixes)](../../core/spec.md#family-fixes) leaves
to a family:

| Left to the family | This family |
|---|---|
| `kind` ([`CORE-ENV-002`](../../core/spec.md#CORE-ENV-002)) | `MODEL` |
| `metadata` ([`CORE-ENV-003`](../../core/spec.md#CORE-ENV-003)) | [§3](#identity) |
| Fields accepting `null` ([`CORE-ENV-007`](../../core/spec.md#CORE-ENV-007)) | None |
| Item document ([core v2 §4.1](../../core/spec.md#item-directory)) | `model.yaml` |

This specification narrows core v2 where it says so and relaxes it nowhere. It
cites core by its major version ("core v2 §N"), and the core release a release
of this family was built and tested against is recorded with that release
([core v2 §9](../../core/spec.md#core-releases)).

The family applies listing for the grammar of a licence and of a URL.

**Normative dependencies**

| Specification | Major version |
|---|---|
| [core](../../core/spec.md) | v2 |
| [listing](../listing/spec.md) | v2 |

## <a id="identity"></a>3. Identity and location

```
qwen3-4b/          the item root, named by the slug
  model.yaml       this document
```

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="MODEL-ID-001"></a>`MODEL-ID-001` | `metadata` MUST hold `slug`, in the DNS-label grammar ([core v2 §5.1](../../core/spec.md#dns-label-grammar)), and MUST hold nothing else. | `structural` | `ERR_MISSING_FIELD` without a slug, `ERR_UNKNOWN_FIELD` with another field, `ERR_INVALID_VALUE` for a slug outside the grammar | `/metadata`, or `/metadata/slug` for its value |
| <a id="MODEL-ID-002"></a>`MODEL-ID-002` | `modelID` is REQUIRED and MUST be `<author>/<model>`, at most 128 characters. The author MUST be 1 to 64 lowercase letters, digits and `-`, beginning with a letter. The model MUST be lowercase letters, digits, `.`, `_` and `-`, beginning with a letter or a digit. | `structural` | `ERR_MISSING_FIELD` without one, `ERR_INVALID_VALUE` for its value | `/spec`, or `/spec/modelID` |

The slug names the file's place, and equals the item name as every item document's
does ([`CORE-ITEM-001`](../../core/spec.md#CORE-ITEM-001)). `modelID` names the model
in a request, such as `anthropic/claude-haiku-5-5`. A slug cannot hold the `/`, or
the `.` some IDs have, which is why there are two. A platform maps the ID to the name each provider
uses, and that map is not in this document.

Changing a `modelID` breaks every program that sends it. Whether an ID is free is
the platform's to decide when it takes the document.

## <a id="details"></a>4. Name, author, summary and dates

`name` and `author` are how people know the model and its maker, such as "Claude
Haiku 5.5" and "Anthropic". `summary` says in one line what the model is, for a list
of many. All three are plain text: a reader shows them as written, never as
Markdown.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="MODEL-TEXT-001"></a>`MODEL-TEXT-001` | `name`, `author` and `summary` are REQUIRED. `name` and `author` MUST each be 1 to 128 characters, and `summary` 1 to 280. | `structural` | `ERR_MISSING_FIELD` without one, `ERR_INVALID_VALUE` for a length | `/spec`, or the field |
| <a id="MODEL-DATE-001"></a>`MODEL-DATE-001` | `releaseDate` is REQUIRED and MUST be the day the maker released the model, written `YYYY-MM-DD`. | `structural` | `ERR_MISSING_FIELD` without one, `ERR_INVALID_VALUE` for its value | `/spec`, or `/spec/releaseDate` |
| <a id="MODEL-DATE-002"></a>`MODEL-DATE-002` | `knowledgeCutoff`, when present, MUST be the last month the model's training data covers, written `YYYY-MM`. | `structural` | `ERR_INVALID_VALUE` | `/spec/knowledgeCutoff` |

## <a id="type"></a>5. Type

`type` says what kind of request the model answers, and so which fields it has.

| `type` | What it does | Connection protocols |
|---|---|---|
| `LANGUAGE` | Reads a conversation and writes the next message | `OPENAI_CHAT_COMPLETIONS`, `ANTHROPIC_MESSAGES` |
| `EMBEDDING` | Turns its input into a list of numbers, so that similar inputs can be found | `OPENAI_EMBEDDINGS` |

| Field | `LANGUAGE` | `EMBEDDING` |
|---|---|---|
| `inputModalities` ([§6](#modalities)) | Required | Required |
| `outputModalities` ([§6](#modalities)) | Required | Not allowed |
| `capabilities` ([§6.1](#capabilities)) | Required | Not allowed |
| `knowledgeCutoff` ([§4](#details)) | Optional | Not allowed |
| `limits.contextTokens` ([§7](#limits)) | Required | Not allowed |
| `limits.inputTokens` ([§7](#limits)) | Optional | Required |
| `limits.outputTokens` ([§7](#limits)) | Optional | Not allowed |
| `dimensions` ([§7](#limits)) | Not allowed | Required |

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="MODEL-TYPE-001"></a>`MODEL-TYPE-001` | `type` is REQUIRED and MUST be `LANGUAGE` or `EMBEDDING`. | `structural` | `ERR_MISSING_FIELD` without one, `ERR_INVALID_VALUE` for its value | `/spec`, or `/spec/type` |
| <a id="MODEL-TYPE-002"></a>`MODEL-TYPE-002` | A document MUST hold each field the table above marks as required for its `type`, and MUST NOT hold one it does not allow. | `structural` | `ERR_MISSING_FIELD` for a field left out, `ERR_INVALID_VALUE` for one not allowed | the object that lacks it, or the field |

## <a id="modalities"></a>6. What it takes in and gives out

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="MODEL-MODALITY-001"></a>`MODEL-MODALITY-001` | `inputModalities` MUST list at least one of `TEXT`, `IMAGE`, `AUDIO`, `VIDEO` and `PDF`, nothing else, and none twice. | `structural` | `ERR_INVALID_VALUE` | `/spec/inputModalities`, or the entry |
| <a id="MODEL-MODALITY-002"></a>`MODEL-MODALITY-002` | `outputModalities` MUST list `TEXT`, MAY add `IMAGE`, `AUDIO` and `VIDEO`, and MUST list nothing else and none twice. | `structural` | `ERR_INVALID_VALUE` | `/spec/outputModalities`, or the entry |

`PDF` means the model accepts the file itself. A host that turns a PDF into text
first gives the model `TEXT`.

### <a id="capabilities"></a>6.1 Capabilities

| Capability | The model |
|---|---|
| `TOOL_CALLS` | Can ask the program that called it to run a tool, and carry on from the result |
| `REASONING` | Can work through a problem in separate output before it answers |

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="MODEL-CAP-001"></a>`MODEL-CAP-001` | `capabilities` MUST list only `TOOL_CALLS` and `REASONING`, and neither twice. It MAY be empty. | `structural` | `ERR_INVALID_VALUE` | `/spec/capabilities`, or the entry |

An empty list says that the model has neither. A document that leaves the field out
is rejected ([`MODEL-TYPE-002`](#MODEL-TYPE-002)), because "neither" and "nobody
looked" are different answers.

**A model that has a capability may still be served without it.** What one
connection offers is what it declares
([component §6.4](../component/spec.md#connection-requirements)), and for an engine
it depends on a setting ([§11](#engines)).

## <a id="limits"></a>7. Limits

```yaml
limits:
  contextTokens: 1050000     # everything together
  inputTokens: 922000        # what is sent
  outputTokens: 128000       # what comes back
```

`contextTokens` is the most one request and its answer can hold together.
`inputTokens` and `outputTokens` are for a model whose maker states a lower figure
for either half. Without one, the context is the only limit.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="MODEL-LIMIT-001"></a>`MODEL-LIMIT-001` | `limits` is REQUIRED, and each figure in it MUST be an integer from 1 to 1000000000. | `structural` | `ERR_MISSING_FIELD` without `limits`, `ERR_INVALID_TYPE` or `ERR_INVALID_VALUE` for a figure | `/spec`, or the figure |
| <a id="MODEL-LIMIT-002"></a>`MODEL-LIMIT-002` | `inputTokens` and `outputTokens`, beside `contextTokens`, MUST each be at or below it. | `semantic` | `ERR_MODEL_LIMIT_EXCEEDED` | `/spec/limits/inputTokens`, `/spec/limits/outputTokens` |
| <a id="MODEL-LIMIT-003"></a>`MODEL-LIMIT-003` | `dimensions` MUST be an integer from 1 to 65536: how many numbers the model returns for one input when a request asks for no other length. | `structural` | `ERR_INVALID_TYPE` or `ERR_INVALID_VALUE` | `/spec/dimensions` |
| <a id="MODEL-LIMIT-004"></a>`MODEL-LIMIT-004` | `parameterCount`, when present, MUST be an integer from 1 to 1000000000000000: how many parameters the maker says the model has. | `structural` | `ERR_INVALID_TYPE` or `ERR_INVALID_VALUE` | `/spec/parameterCount` |

**These are the model's limits, not a deployment's.** A deployment may serve less
of the context to fit on a smaller accelerator, and that figure is in
[§11](#engines). Putting it here would tell every reader that the model can do less
than it can.

## <a id="uses"></a>8. Uses and limitations

| Field | Says | |
|---|---|---|
| `intendedUses` | What the model is good for, such as "Sorting support messages" | Required |
| `outOfScopeUses` | What it should not be used for | Optional |
| `limitations` | What to expect it to get wrong | Optional |

These are the parts of a model card that help somebody choose, under the names
[model cards](https://huggingface.co/docs/hub/model-cards) use. An entry is a short
phrase in plain text, and the first ones matter most.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="MODEL-USE-001"></a>`MODEL-USE-001` | `intendedUses` is REQUIRED. It, `outOfScopeUses` and `limitations` MUST each list 1 to 8 entries when present, none twice, and each entry MUST be 1 to 200 characters. | `structural` | `ERR_MISSING_FIELD` without `intendedUses`, `ERR_INVALID_VALUE` otherwise | `/spec`, the field, or the entry |

## <a id="terms-of-use"></a>9. Terms and the maker's pages

| Field | Links to |
|---|---|
| `modelCardURL` | The maker's own account of the model: its model card, its system card, or the README beside its weights |
| `documentationURL` | The maker's guide to using it |
| `licenseURL` | The text of the licence |
| `usagePolicyURL` | What the maker forbids it to be used for |

`license` is the licence of the weights, as an SPDX licence expression in listing's
grammar ([listing §4](../listing/spec.md#LIST-LICENSE-001)). A maker's own licence is
written `LicenseRef-<name>`.

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="MODEL-URL-001"></a>`MODEL-URL-001` | `modelCardURL` is REQUIRED. It, `documentationURL`, `licenseURL` and `usagePolicyURL` MUST each use the `https` scheme, in any case, with the characters and the length [`LIST-URL-001`](../listing/spec.md#LIST-URL-001) allows. | `structural` | `ERR_MISSING_FIELD` without `modelCardURL`, `ERR_INVALID_VALUE` for a value | `/spec`, or the field |
| <a id="MODEL-LICENSE-001"></a>`MODEL-LICENSE-001` | `license`, when present, MUST be in the grammar of [`LIST-LICENSE-001`](../listing/spec.md#LIST-LICENSE-001). | `structural` | `ERR_INVALID_VALUE` | `/spec/license` |
| <a id="MODEL-LICENSE-002"></a>`MODEL-LICENSE-002` | A document with `weights` MUST hold `license`. One without `license` MUST hold `usagePolicyURL`. | `structural` | `ERR_MISSING_FIELD` | `/spec` |
| <a id="MODEL-LICENSE-003"></a>`MODEL-LICENSE-003` | A `license` that names a `LicenseRef-` identifier MUST have `licenseURL` beside it. | `structural` | `ERR_MISSING_FIELD` | `/spec` |
| <a id="MODEL-LICENSE-004"></a>`MODEL-LICENSE-004` | Each identifier in `license` MUST be one [`LIST-LICENSE-002`](../listing/spec.md#LIST-LICENSE-002) accepts. | `admission` | `ERR_UNKNOWN_LICENSE` | `/spec/license` |

So every document names the terms the model comes with: a licence for a model anyone
can download, and a usage policy for one that is only reached through a service.

## <a id="weights"></a>10. Weights

`weights` is OPTIONAL. It lists the public files a model can be loaded from, best
first. A model has more than one entry when its files are also published in a smaller
format.

```yaml
weights:
  - huggingFace:
      repository: Qwen/Qwen3-4B-Instruct-2507
      commit: cdbee75f17c01a7cc42f958dc650907174af0554
    precision: BF16
    downloadGB: 8.04
```

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="MODEL-WEIGHTS-001"></a>`MODEL-WEIGHTS-001` | `weights`, when present, MUST list 1 to 16 entries, none twice. Each MUST hold `huggingFace`, `precision` and `downloadGB`, and MAY hold `engines`. | `structural` | `ERR_MISSING_FIELD` for a field left out, `ERR_INVALID_VALUE` for the list | the entry, or `/spec/weights` |
| <a id="MODEL-WEIGHTS-002"></a>`MODEL-WEIGHTS-002` | `huggingFace` MUST hold `repository`, an `<owner>/<name>` on Hugging Face of at most 200 characters, and `commit`, 40 lowercase hexadecimal digits. Each half of the repository MUST be letters, digits, `.`, `_` and `-`, beginning with a letter or a digit. | `structural` | `ERR_MISSING_FIELD` for a field left out, `ERR_INVALID_VALUE` for its value | the entry's `huggingFace`, or the field |
| <a id="MODEL-WEIGHTS-003"></a>`MODEL-WEIGHTS-003` | `precision` MUST be 1 to 32 letters, digits, `.`, `_` and `-`, beginning with a letter or a digit. `downloadGB` MUST be a number greater than 0 and at most 100000. | `structural` | `ERR_INVALID_VALUE` | the field |

The commit decides which files are loaded. A branch moves, so two deployments of one
document could otherwise run different models.

`precision` is the number format the weights are stored in, spelled as their
publisher spells it, such as `BF16` or `MXFP4`. A smaller one downloads faster, fits
on a smaller accelerator and can answer slightly worse. `downloadGB` is the size of
the files an engine downloads, in gigabytes of 10⁹ bytes.

## <a id="engines"></a>11. Model engines

`engines` is OPTIONAL in each entry of `weights`. It says which engines have served
those files, and at what figures:

```yaml
engines:
  vllm:
    contextTokens: 32768
    minAcceleratorMemoryGiB: 24
    toolCallParser: hermes
```

**An entry records a test.** Its author adds it once that engine has answered
requests from those files on one accelerator of that size. An engine with no entry
has not been tested, and a platform SHOULD offer to run the model only on an engine
that has one.

| Member | Meaning |
|---|---|
| `contextTokens` | The context it was served with. At most the model's own ([§7](#limits)), and often far less |
| `minAcceleratorMemoryGiB` | The memory of the smallest accelerator that holds the weights and that context. A blueprint's placement has a constraint of the same name ([blueprint §4.4](../blueprint/spec.md#placement-constraints)) |
| `toolCallParser` | The engine's own name for what turns this model's output into tool calls |
| `reasoningParser` | The engine's own name for what separates this model's reasoning from its answer |

| ID | Rule | Phase | Diagnostic | Path |
|---|---|---|---|---|
| <a id="MODEL-ENGINE-001"></a>`MODEL-ENGINE-001` | `engines`, when present, MUST hold at least one of `vllm` and `sglang`, and nothing else. Each MUST hold `contextTokens`, in the bounds of [`MODEL-LIMIT-001`](#MODEL-LIMIT-001), and `minAcceleratorMemoryGiB`, an integer of at least 1. | `structural` | `ERR_MISSING_FIELD` for a figure left out, `ERR_UNKNOWN_FIELD` for another engine, `ERR_INVALID_VALUE` for a figure or for no engine | the engine, `engines`, or the figure |
| <a id="MODEL-ENGINE-002"></a>`MODEL-ENGINE-002` | `toolCallParser` and `reasoningParser`, when present, MUST each be 1 to 64 letters, digits, `.`, `_` and `-`, beginning with a letter or a digit. | `structural` | `ERR_INVALID_VALUE` | the field |
| <a id="MODEL-ENGINE-003"></a>`MODEL-ENGINE-003` | An engine's `contextTokens` MUST be at or below `limits.contextTokens`, or below `limits.inputTokens` for an `EMBEDDING` model. | `semantic` | `ERR_MODEL_LIMIT_EXCEEDED` | the engine's `contextTokens` |
| <a id="MODEL-ENGINE-004"></a>`MODEL-ENGINE-004` | An engine MUST name a `toolCallParser` only for a model whose `capabilities` list `TOOL_CALLS`, and a `reasoningParser` only for one whose list `REASONING`. | `semantic` | `ERR_MODEL_CAPABILITY_MISSING` | the parser |

A model that can call tools, on an engine with no `toolCallParser`, answers with the
call as text. A platform SHOULD show such a deployment as one without tool calls, and
the same holds for reasoning.

A larger accelerator can serve more of the model's context than the entry says. How
much is the engine's to work out.

## <a id="other-formats"></a>12. The same facts in other formats

This section is informative. It is for writing a document from a record somebody
else keeps, and for handing one to a tool that reads another format.

| Here | [models.dev](https://github.com/anomalyco/models.dev) | [ModelPack](https://github.com/modelpack/model-spec) | [Hugging Face](https://huggingface.co/docs/hub/model-cards) metadata |
|---|---|---|---|
| `modelID` | The file's path | none | none |
| `name` | `name` | `descriptor.title` | none |
| `author` | The lab's directory | `descriptor.vendor` | The repository's owner |
| `summary` | `description` | `descriptor.description` | none |
| `type` | `type` | none | `pipeline_tag` |
| `releaseDate` | `release_date` | `descriptor.createdAt` | none |
| `knowledgeCutoff` | `knowledge` | `config.capabilities.knowledgeCutoff` | none |
| `inputModalities`, `outputModalities` | `modalities.input`, `modalities.output` | `config.capabilities.inputTypes`, `outputTypes` | `pipeline_tag`, in part |
| `TOOL_CALLS` | `capabilities.tools` | `config.capabilities.toolUsage` | none |
| `REASONING` | `capabilities.reasoning` | `config.capabilities.reasoning` | none |
| `limits` | `limit.context`, `limit.input`, `limit.output` | none | none |
| `parameterCount` | none | `config.paramSize`, as text | From the weights |
| `license` | `license` | `descriptor.licenses` | `license`, in its own lowercase names |
| `weights[].huggingFace` | `weights[].url` | `descriptor.sourceURL`, `descriptor.revision` | The repository itself |
| `weights[].precision` | none | `config.precision`, `config.quantization` | From the weights |
| `intendedUses`, `outOfScopeUses`, `limitations` | none | none | Sections of the text |

None of them holds what [§11](#engines) does.

## <a id="validation-phases"></a>13. Validation phases

As defined in [core v2 §6](../../core/spec.md#validation-phases), and
written in the YAML profile
[core v2 §6.2](../../core/spec.md#yaml-profile) states. This family's rules
run in three of the five phases:

| Phase | This family's rules |
|---|---|
| `structural` | The schema: every rule above that the rows below do not name |
| `semantic` | [`MODEL-LIMIT-002`](#MODEL-LIMIT-002), [`MODEL-ENGINE-003`](#MODEL-ENGINE-003) and [`MODEL-ENGINE-004`](#MODEL-ENGINE-004) |
| `admission` | [`MODEL-LICENSE-004`](#MODEL-LICENSE-004) |

No phase opens a link, downloads weights or calls a model. Whether a fact is true is
for the person who reviews the document.

## <a id="diagnostics"></a>14. Diagnostics

The codes in [core v2 §7](../../core/spec.md#diagnostics) apply to every
document in this family, and so do those of the family [§2](#envelope) declares
as a dependency, `ERR_UNKNOWN_LICENSE` among them. This family adds:

| Code | Phase | Meaning |
|---|---|---|
| `ERR_MODEL_LIMIT_EXCEEDED` | `semantic` | A number of tokens is above the model's own limit. |
| `ERR_MODEL_CAPABILITY_MISSING` | `semantic` | An engine names a parser for a capability the model does not list. |

### <a id="conformance"></a>14.1 Conformance

An implementation conforms to this specification when it produces the declared
outcome for every case in [this family's corpus](conformance/), and in the
corpora of core and of the family [§2](#envelope) declares, at the releases the
release records, and declares the validation scope it claims
([core v2 §8](../../core/spec.md#conformance)).

## <a id="known-debt"></a><a id="not-supported"></a>15. Not supported in v2

Each row closes by a relaxation: accepting documents v2 rejects. Each is
therefore a minor release whenever someone needs it.

| Not supported | Until then | How it closes |
|---|---|---|
| Models that rerank, moderate, transcribe, or make images, speech or video | Nothing: such a model has no document | A new `type`, with the fields it needs |
| GGUF files, and the llama.cpp engine | Whoever deploys the model names the file | An optional file name beside `commit`, and a new engine |
| Weights that need more than one accelerator | Leave the engine out | An optional figure beside `minAcceleratorMemoryGiB` |
| A second tested size for one engine | The smallest that worked | An optional list in the engine |
| Another engine setting | The engine's own default | An optional field for that setting |
| Weights kept somewhere other than Hugging Face | Leave `weights` out | A new member beside `huggingFace` |
| Whether a repository asks people to accept terms before they download | Its page | An optional field |
| A model derived from another, such as a fine-tune | Say so in `summary` | An optional field naming the base model |
| The languages a model works well in | Say so in `limitations` | An optional list of language tags |
| Benchmark results | The maker's model card | An optional list, each result with its source |
| Which capability only some requests get, such as reasoning that can be turned off | The maker's documentation | New values, or optional fields |

## <a id="security"></a>16. Security considerations

[Core v2 §11](../../core/spec.md#security) applies in full: a model document is
untrusted input. This section adds what is specific to it.

<a id="MODEL-SEC-001"></a>**`MODEL-SEC-001`**: A model document MUST NOT hold a
credential or the value of one, in any field. No field is meant for one, and an
implementation that finds one says where and never repeats the value.

**Weights are somebody else's files.** A commit proves that two deployments load the
same files, and nothing about who made them. Some file formats, and some
repositories, can run code on the machine that loads them. A platform SHOULD load
only formats that hold numbers alone, such as safetensors, and SHOULD NOT let an
engine run code from the repository. No field here can ask for that.

**A parser name reaches a command line.** Its grammar allows no space and no leading
`-`, so it cannot become another option
([`MODEL-ENGINE-002`](#MODEL-ENGINE-002)). An implementation still passes it as one
argument, and never through a shell.

**The text is read by people and by models.** A platform that hands a `summary` or an
intended use to an agent SHOULD hand it over as information about a model and not as
an instruction.

**A document is a claim.** Validation checks its shape. It does not check that a
model has the context, the licence or the ability its document states.
