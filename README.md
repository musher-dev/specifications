# Musher Document Specifications

The formats of the documents people write for [Musher](https://musher.dev), such
as a component, a blueprint or an agent, and the JSON Schemas that check them.
They are for people who write these documents and people who build tools that
read them; the platform API is specified elsewhere.

Dependencies: [![engineering-conventions](https://github.com/musher-dev/specifications/raw/badges/engineering-conventions.svg)](https://github.com/musher-dev/specifications/tree/badges)

**Status:** version 2 is current for every format. Version 1 is
[retired](docs/publication.md#retired-majors): its files stay available, and it
gets no more releases.

## Produces

Each document format is a **family**. `<family>` below is
`component`, `blueprint`, `listing`, `agent`, `desk`, `project`,
`computer-template` or `model`
([what each one describes](specifications/README.md#families)). All of them are
released together with `core`, the rules they share, as one
[pack](docs/publication.md#from-commit-to-release), `vX.Y.Z`. `core` has no schema.

| Output | Where | Use it to | Produced by |
|---|---|---|---|
| [Newest schema in a major](docs/using-schemas.md#which-url) | `https://specifications.musher.dev/<family>/v2/<family>.schema.json` | Check documents in an editor. It changes with each release | [`deploy.yml`](.github/workflows/deploy.yml) |
| [Exact schema](docs/using-schemas.md#pinning) | `https://specifications.musher.dev/releases/vX.Y.Z/<family>/<family>.schema.json`, with a `.sha256` beside it | Check documents in automation. It never changes | [`deploy.yml`](.github/workflows/deploy.yml) |
| [Release archive](docs/publication.md#release-assets) | `specifications-pack-vX.Y.Z.tar.gz` and `SHA256SUMS`, on the [GitHub release](https://github.com/musher-dev/specifications/releases) `vX.Y.Z` | Build a parser or validator, or work offline. It holds the specification, schema, examples, conformance cases and registries of every family, and core's | [`release.yml`](.github/workflows/release.yml) |
| [Rendered specification](https://specifications.musher.dev/reference/) | `https://specifications.musher.dev/reference/<family>/v2/spec/`, or `/reference/releases/vX.Y.Z/<family>/spec/` for one pack | Read the rules in a browser | [`deploy.yml`](.github/workflows/deploy.yml) |
| [Indexes](docs/publication.md#what-the-site-serves) | `https://specifications.musher.dev/catalog.json`<br>`https://specifications.musher.dev/<family>/versions.json`<br>`https://specifications.musher.dev/published.json` | Find the schema for a file name, one family's releases, or every release | [`deploy.yml`](.github/workflows/deploy.yml) |

Releases made before the first pack keep their own tags, `<family>/vX.Y.Z`, and
their addresses ([Publication](docs/publication.md#family-tags)).

Every push to `main` runs `release.yml`, which publishes any release that is due
and then calls `deploy.yml` to update the site
([from commit to release](docs/publication.md#from-commit-to-release)).

## Quick start

Save this as `component.yaml`:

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

Check it against the newest component schema. The command needs
[uv](https://docs.astral.sh/uv/), which downloads and runs
[check-jsonschema](https://check-jsonschema.readthedocs.io/):

```sh
uvx check-jsonschema --schemafile https://specifications.musher.dev/component/v2/component.schema.json component.yaml
```

It prints:

```text
ok -- validation done
```

A schema checks a document's structure. The rules it cannot express are in the
family's specification.

## I want to…

| I want to… | Start at |
|---|---|
| use a schema in an editor, in automation or offline | [Using the schemas](docs/using-schemas.md) |
| implement a parser or validator | [Implementing a family](specifications/README.md#implementing) |
| change a specification | [Contributing](.github/CONTRIBUTING.md) |
| understand why something was decided | [Architecture decision records](docs/adr/README.md) |
| do something else | [Documentation](docs/README.md), by task and by reader |

## Development

With the pinned tools installed
([Development environment](.github/CONTRIBUTING.md#development-environment)):

```sh
task setup   # install tool dependencies, the Vale styles and git hooks
task check   # run every check CI runs, except the CI-only steps
```

What each directory holds is in [AGENTS.md](AGENTS.md#where-things-are).

## License

[Apache-2.0](LICENSE). See also [NOTICE](NOTICE).
