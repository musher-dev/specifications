# Concepts

What the ideas in this repository mean, and why they are there. These pages only
explain. The rules are in each `spec.md`, and the pages link to them.

Read this page first. It follows one small document from writing it to checking
it, and uses every idea the others explain.

| Page | Answers |
|---|---|
| [Families and kinds](families-and-kinds.md) | What is a family, a kind, and core? How do families use each other? |
| [Versions](versions.md) | What does `v2` promise, and what is a release? |
| [Documents and running things](documents-and-running-things.md) | What is the difference between a blueprint and a deployment, or a computer template and a computer? |
| [Agents](agents.md) | What is an agent, whose name does it work in, and what is it told? |
| [Writing a specification](writing-a-specification.md) | How does an idea become a rule, a schema and a test? |
| [Implementing a specification](implementing.md) | How do I read, check and prove my own implementation? |

## One document, start to finish

A **Musher document** is a YAML file a person writes to say what they want. This
is the smallest one there is, a project config:

```yaml
specVersion: v2
kind: PROJECT
metadata:
  slug: storefront
spec: {}
```

Every Musher document has these four parts, called the **envelope**. Think of a
paper form:

| Part | On a paper form |
|---|---|
| `specVersion` | The version of the form, printed in the corner |
| `kind` | The title of the form |
| `metadata` | The box at the top that says whom it is about |
| `spec` | The rest of the page, different on every form |

Change the `kind`, and `spec` holds something else. This component is one part of an
app:

```yaml
specVersion: v2
kind: COMPONENT
metadata:
  revision: 1
  description: Static web server with one HTTP endpoint.
spec:
  type: SERVICE
  workload:
    source:
      image: nginx:1.29.4-alpine
    endpoints:
      web:
        targetPort: 8080
        protocol: HTTP
```

### Something has to say what is allowed

Go back to the project config, and suppose someone adds a line under `slug`:

```yaml
metadata:
  slug: storefront
  owner: ada
```

Is that right? Three things answer:

1. **The prose.** The project specification's `spec.md` has the rule
   [`PROJ-ID-001`](../../specifications/families/project/spec.md#PROJ-ID-001): `metadata`
   holds `slug`, and nothing else. A rule has a name so that everything else can
   point at it.
2. **The schema.** `project.schema.json` says the same in
   [JSON Schema](https://json-schema.org), a format programs read. An editor uses it
   to underline the mistake while you type.
3. **The conformance case.** A folder holds a document like this one, with the
   answer beside it: this fails, with the code `ERR_UNKNOWN_FIELD`, at
   `/metadata`, the part that holds the extra field. Every program that reads
   project configs can run the case and see that it gets the same answer.

The prose decides. The schema and the cases are how a machine can check that
everyone read it the same way. If the three ever disagree, that is a defect here.

### Some rules need more than the file

A schema sees one file. The rule that this file lives in a directory called
`.musher` ([`PROJ-LOC-001`](../../specifications/families/project/spec.md#PROJ-LOC-001))
needs to know where the file is, and other rules need to know what your
organization may deploy. So checking runs in steps, from the file alone to the
world around it. [Implementing a specification](implementing.md#phases) walks
through them.

### What it is not

The document says what somebody wants. It is not the running thing. Writing a
blueprint starts nothing, and editing one changes nothing that already runs.
[Documents and running things](documents-and-running-things.md) is about that
difference.

## Words

The words on these pages are defined in the [glossary](../terminology.md).
