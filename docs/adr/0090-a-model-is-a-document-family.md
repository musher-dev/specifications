# ADR 0090: A model is a document family

- **Status:** Accepted
- **Date:** 2026-12-30
- **Relies on:** [ADR 0003](0003-controlled-vocabulary-placement.md) §1, a cited vocabulary
- **Relies on:** [ADR 0005](0005-platform-divergence-reconciliation.md) §1, the window before a first release
- **Relies on:** [ADR 0019](0019-external-component-node.md) §1, a family holds what is authored, not what is provisioned
- **Relies on:** [ADR 0031](0031-one-grammar-for-the-authored-documents.md) §1, `type` names a category
- **Relies on:** [ADR 0085](0085-a-computer-template-is-a-document-family.md) §6, released once a platform reads it

## Context

The platform offers AI models in two ways: it reaches some through the companies
that host them, and it runs open ones on its own machines. What it knows about a
model is spread over a database row staff type in, a file of engine settings in the
catalog repository, and context sizes written by hand into two agent blueprints.
The row has room for a context size and for capabilities, but nothing supplies them.

A document per model, reviewed like the catalog's other documents, gives those
facts one home. Before writing a format, the existing ones were read, on 2026-12-30:

| Format | What it is | Why it is not enough by itself |
|---|---|---|
| [Hugging Face model card metadata](https://huggingface.co/docs/hub/model-cards) | YAML at the top of a repository's README. The habit for open models, after [Mitchell et al.](https://arxiv.org/abs/1810.03993) | No context size and no tool support. Written by the author, for open models |
| [CNCF ModelPack](https://github.com/modelpack/model-spec) | A JSON description inside an OCI artifact that holds weights | Describes packaged weights, so it has no place for a model reached only by API. Before 1.0, and a CNCF sandbox project |
| [models.dev](https://github.com/anomalyco/models.dev) | An open database of models, one TOML file each | A database with its own release habits, not a versioned format. Keeps no GPU or engine facts |
| Model lists of the APIs, such as [OpenRouter's](https://openrouter.ai/api/v1/models) and [Anthropic's](https://platform.claude.com/docs/en/api/http/models) | What one host serves today | Each has its own shape, and mixes what the model is with what the host offers |
| The `modelCard` of [CycloneDX](https://github.com/CycloneDX/specification) and the AI package of [SPDX 3](https://github.com/spdx/spdx-3-model) | Bills of materials | For audits. No limits, tool support or way to run a model |
| [NIST AI 300-1](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.300-1.ipd.pdf) and the EU code of practice's documentation form | What a model's maker should publish | Addressed to the maker, and the NIST text is a first draft |

No one of them covers both kinds of model and also says how to run one. They
agree on most of the facts, and models.dev had already met the main design
question: which facts belong to a model, and which to a company that hosts it.

## Decision

### 1. What a model document is

A **model document** says what one AI model is, and, where its weights are public,
how to run it. The maker of the model does not write it. Whoever offers the model
does, from what the maker publishes.

It passes ADR 0019's test: it is written by hand and reviewed in a repository.
Whether the model is on offer, what it costs, who hosts it and with which key is
provisioned, and stays on the platform.

### 2. The family

The family is `model`, its documents declare `kind: MODEL`, its item document is
`model.yaml`, and its requirement prefix is `MODEL-`. It starts at v2, as agent,
desk, project and computer-template did. It applies core, and listing for the
grammars of a licence and a URL.

### 3. No format is adopted whole, and none is ignored

- **The dividing line is models.dev's.** A fact is in the document only when it is
  true wherever the model runs. Structured output, streaming, prompt caching and
  price differ by host, so they are left out.
- **Words come from the formats that have them.** Input and output modalities are
  OpenRouter's, `intendedUses`, `outOfScopeUses` and `limitations` are a model
  card's sections, and a licence is an SPDX expression. A capability is spelled as
  the connection protocols spell it.
- **The maker's own model card is linked and not restated.** `modelCardURL` is
  REQUIRED. Training, evaluation and safety are the maker's to state, and a copy
  would be wrong first.
- **The specification maps its fields** to ModelPack, Hugging Face and models.dev,
  so a document can be drafted from any of them and exported to them.

### 4. A valid document is a complete one

Every fact somebody needs before choosing a model is REQUIRED. Validation cannot
tighten inside a major, and can always relax, so a fact that every model tried had
is REQUIRED from the first release. A platform that asks for a valid document
before it offers a model gets a complete one, and the diagnostics are the list of
what is missing.

Two kinds of absence are told apart. An empty `capabilities` says the model calls
no tools and does no separate reasoning. A missing `knowledgeCutoff` says its maker
states none.

### 5. `type` picks the fields

`type` is `LANGUAGE` or `EMBEDDING`, the two kinds of model a connection protocol
exists for. A language model has a context size, and an embedding model has the
length of its vectors. A further type needs its own facts settled first, and is
then a minor release.

### 6. The limit of the model and the limit of a deployment are two facts

`limits.contextTokens` is the most the model accepts. `contextTokens` under an
engine is what was served on the smallest accelerator named beside it. For one
model tried, the first is 262,144 and the second 32,768. One field for both would
have published the wrong one.

### 7. An engine entry records a test

`weights` pins the files of an open model to a commit. An entry under its `engines`
exists once that engine has served those files on an accelerator, with the figures
it was served at. There is no field for "not tested yet": an entry that is not
there says it. Engine settings are named fields, one by one, and never a list of
arguments, because an argument can make an engine run code from the repository it
downloads.

### 8. What is deferred

GGUF files and the llama.cpp engine, more than one accelerator, gated
repositories, weights kept somewhere other than Hugging Face, a model derived from
another, benchmark results, languages, and further types. Each closes by a
relaxation.

### 9. It is released once a platform reads it

As ADR 0085 §6 says. The family may merge as a draft of its first release, and is
tagged once the documents of the models on offer validate against it.

## Alternatives considered

**Adopt ModelPack.** It is the nearest thing to a standard. Rejected as the format,
because most models on offer are reached by API and have no weights to package, and
it says nothing of accelerators, engines or uses. Its nouns are mapped, so packaging
weights as ModelPack artifacts later needs no change here.

**Adopt the models.dev file.** Its split is the right one, and its records are a good
source for a draft. Rejected as the format, because its schema is internal to one
database and changes when that database needs it to.

**Put the document in a Hugging Face README.** Rejected. The repository belongs to
the maker, and a closed model has none.

**`model-card` as the family.** The phrase people use for the page this document
fills. Rejected because the document links to another model card, the maker's, and
because each family is named for what its documents describe.

**A list of supported features, as LiteLLM keeps.** Rejected. It grows by one
boolean for each host's feature, and most are facts of the host.

**Record the platform's provider and price here too.** Rejected. They change on
another schedule, and one model has several.

**Benchmark scores.** Rejected for now. A score means little without its setup, and
none of the readers of the first release would act on one.

## Consequences

- The file of engine settings in the catalog repository is replaced by one document
  per model. A platform imports it, and its staff correct a fact by pull request.
- An agent blueprint no longer needs a context size written by hand, once the
  platform's own model list carries the one stated here.
- An agent document names the models it was written for by each provider's own name.
  Naming them by `modelID` is a separate change to that family.
- Somebody has to write a document before a new model can be offered.
- Core's term schema gains the `model` context, so core is released with the family.

## Enforcement

`task check:conformance` and `task check:examples` hold the rules and the examples.
A unit test holds the licence and URL grammars to listing's. Review holds what no
check can see: that a fact is true wherever the model runs, that it comes from the
maker's own pages, and that an engine entry was tested.
