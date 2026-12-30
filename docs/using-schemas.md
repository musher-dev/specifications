# Using the schemas

Every [family](../specifications/README.md#families) publishes one
JSON Schema (draft 2020-12) bundle per major version, and one per exact release.
This page is for anyone validating Musher documents: in an editor, in
automation, or offline. Core publishes no document schema, for the reason
[How the families relate](../specifications/README.md#how-the-families-relate)
gives. What core and each family do publish as data, the registries and the
interface schemas, is in [Registries](#registries).

## <a id="which-url"></a>Which URL

| Name | URL | Serves | Changes? | Use for |
|---|---|---|---|---|
| Major-version alias | `https://specifications.musher.dev/<family>/v<MAJOR>/<family>.schema.json` | The newest release in the major, or a build of `main` before the major's first release | Yes, on every release | Editors and people |
| Exact release | `https://specifications.musher.dev/releases/v<X.Y.Z>/<family>/<family>.schema.json` | Exactly one release | Never | CI, automation, and audit |

Each bundle's `$id` is the URL it is served at. Each exact release URL has a
`.sha256` file beside it. `/<family>/versions.json` lists every release of a
family, each with its full URL: read the URL there rather than build it.

Core and every family are released together, as one
[pack](publication.md#from-commit-to-release), so `v<X.Y.Z>` is the pack's version
and is the same for all of them. It is not the family's `specVersion`.

An [interface schema](#interface-urls) has the same two URLs, ending in its own
name.

Every family's v2 starts at `2.0.0`, and the releases made before the first pack
are each at `/<family>/v<X.Y.Z>/<family>.schema.json`, such as
`https://specifications.musher.dev/component/v2.0.0/component.schema.json`. They stay
there for good. Whether a given version has been released is explained in
[Draft or released](publication.md#draft-or-released).

## <a id="in-your-editor"></a>In your editor

v2 is the current major of every family, and a v2 document declares
`specVersion: v2`. Add a modeline to the top of a document, naming its
family's alias:

```yaml
# yaml-language-server: $schema=https://specifications.musher.dev/<family>/v2/<family>.schema.json
```

| Family | Modeline |
|---|---|
| component | `# yaml-language-server: $schema=https://specifications.musher.dev/component/v2/component.schema.json` |
| blueprint | `# yaml-language-server: $schema=https://specifications.musher.dev/blueprint/v2/blueprint.schema.json` |
| listing | `# yaml-language-server: $schema=https://specifications.musher.dev/listing/v2/listing.schema.json` |
| agent | `# yaml-language-server: $schema=https://specifications.musher.dev/agent/v2/agent.schema.json` |
| desk | `# yaml-language-server: $schema=https://specifications.musher.dev/desk/v2/desk.schema.json` |
| project | `# yaml-language-server: $schema=https://specifications.musher.dev/project/v2/project.schema.json` |
| computer-template | `# yaml-language-server: $schema=https://specifications.musher.dev/computer-template/v2/computer-template.schema.json` |
| model | `# yaml-language-server: $schema=https://specifications.musher.dev/model/v2/model.schema.json` |

Or bind by file name in VS Code's `settings.json`, with the Red Hat YAML
extension. These are the same patterns the catalog below publishes:

```json
{
  "yaml.schemas": {
    "https://specifications.musher.dev/component/v2/component.schema.json": [
      "**/components/*.yaml",
      "**/components/*.yml",
      "**/component.yaml",
      "**/component.yml",
      "**/component-*.yaml",
      "**/component-*.yml"
    ],
    "https://specifications.musher.dev/blueprint/v2/blueprint.schema.json": [
      "**/blueprint.yaml",
      "**/blueprint.yml"
    ],
    "https://specifications.musher.dev/listing/v2/listing.schema.json": [
      "**/listing.yaml",
      "**/listing.yml"
    ],
    "https://specifications.musher.dev/agent/v2/agent.schema.json": [
      "**/agent.yaml",
      "**/agent.yml"
    ],
    "https://specifications.musher.dev/desk/v2/desk.schema.json": [
      "**/desk.yaml",
      "**/desk.yml"
    ],
    "https://specifications.musher.dev/project/v2/project.schema.json": [
      "**/.musher/config.yaml"
    ],
    "https://specifications.musher.dev/computer-template/v2/computer-template.schema.json": [
      "**/computer-template.yaml",
      "**/computer-template.yml"
    ],
    "https://specifications.musher.dev/model/v2/model.schema.json": [
      "**/model.yaml",
      "**/model.yml"
    ]
  }
}
```

The v2 alias serves the newest release in which the family is at v2, so it moves
only when a release ships.

A tool that reads SchemaStore-format catalogs can discover all of this from
`https://specifications.musher.dev/catalog.json`, which binds each family's
file patterns to its major-version alias. Its `url` names the newest released
major, v2 since `2.0.0`, and its `versions` lists every major, v1 included. The
catalog also lists each [interface schema](#interface-urls), with no file pattern:
a tool can find it by name, and no editor applies it to a file by itself.

### <a id="v1-urls"></a>v1 URLs

v1 is retired ([ADR 0038](adr/0038-v2-one-vocabulary-and-v1-retires.md)). Its
URLs keep working, because released bytes never change: every exact v1 release
URL, such as `https://specifications.musher.dev/component/v1.6.1/component.schema.json`,
serves its release asset for good, and the v1 alias keeps serving the newest
v1 release. They validate v1 documents only. v1 takes no further release, so
move a document to v2 with the "Migration from v1" section of its family's
`spec.md`.

## <a id="pinning"></a>Pinning in automation

Automation MUST pin an exact release URL. A major-version alias exists so an
editor picks up backward-compatible additions without a configuration change,
which is exactly what makes it the wrong target for a build: the bytes behind it
change when a release ships. An exact release URL serves the same bytes for as
long as the site exists.

## <a id="offline"></a>Offline and vendoring

Every bundle is self-contained: every `$ref` resolves inside its own `$defs`,
so no validator ever makes a network request to evaluate a document.

To vendor a release, download its assets from
[GitHub Releases](https://github.com/musher-dev/specifications/releases). What
each release attaches, and what its archive holds, is listed in
[Publication → Release assets](publication.md#release-assets). The bundle in a
release is byte-for-byte what its exact release URL serves.

To inspect the schema a checkout would publish, run `task bundle`, which writes
it under `dist/`.

## <a id="registries"></a>Registries and interface schemas

Every release archive carries facts a consumer used to port from the prose by
hand, as JSON ([ADR 0043](adr/0043-registries-are-released-data-interfaces.md)).
A pack carries all of them, under `core/` and `families/<family>/`. Before the first
pack, core, component, blueprint and listing carry them from 2.1.0, and every other
family from its first release, except where the table names a later one:

| File | In | Holds |
|---|---|---|
| `registry/requirements.json` | every family | The family version's own requirement IDs, each with its anchor in `spec.md` and the section stating it. |
| `registry/diagnostics.json` | every family | Every code a document of the family may report: core's, each dependency's and its own, with its phases, its severities and the family declaring it. |
| `registry/vocabulary.json` | core | The ordered phases, the scopes with their phases, the result statuses, the severities, the resolution stages, and the reserved namespaces with whether each is assigned. |
| `registry/terms.json` | core | Every term record, as `docs/terminology.yaml` holds it. |
| `interfaces/validation-result.schema.json` | core | The shape of a validation result ([ADR 0044](adr/0044-the-validation-result-is-a-released-schema.md)). |
| `interfaces/registry/*.schema.json` | core | The schema each registry file and the term records are valid against. |
| `protocols/*.json` | component | One record per connection protocol, with its members, and `categories.json` ([ADR 0045](adr/0045-connection-protocols-are-a-registry.md)). |
| `interfaces/connection-evidence.schema.json` | blueprint | The shape of the `connections` resolution context, generated from component's protocol records. |
| `interfaces/agent-context.schema.json` | agent | The payload a host hands a harness when it runs an agent. |
| `interfaces/agent-briefing.schema.json` | agent, from 2.3.0 | The agent context, with where the agent stands: its assignment, computer and engine ([ADR 0084](adr/0084-a-briefing-tells-a-running-agent-where-it-stands.md)). |
| `interfaces/computer.schema.json` | agent, from 2.3.0 | One running computer, as its host observes it. |
| `interfaces/desk-work.schema.json` | desk, from 2.3.0 | A desk's worklist and its work items ([ADR 0079](adr/0079-the-work-at-a-desk-is-one-worklist-agents-exchange.md)). |

Each is part of a gated interface in [`.repo/outputs.toml`](../.repo/outputs.toml):
`<family>-registry` for a family's `registry/`, `core-validation-result` and
`core-registry-schemas` for core's `interfaces/`, `component-protocols` for
`protocols/`, and `blueprint-connection-evidence`, `agent-context`,
`agent-briefing`, `computer` and `desk-work` for the `interfaces/` of blueprint,
agent and desk. Each is listed with every file's SHA-256 in the archive's
`release.json`, so a vendored copy is checked offline like the bundle. `spec.md`
stays normative: a registry is generated from it by `task docs`, and
`task check:docs` fails when the two disagree. Within a major version an ID, a
code, a term or a list entry is never removed, and a list grows only at its end;
`task check:compat:registry` holds each file to its last release.

The site serves the interface schemas, at the URLs below. It does not serve
`registry/` or `protocols/`: read those from the release archive.

### <a id="interface-urls"></a>Interface schema URLs

| Name | URL | Serves |
|---|---|---|
| Its `$id` | `https://specifications.musher.dev/<family>/v<MAJOR>/<name>` | The newest release in the major that carries it |
| Exact release | `https://specifications.musher.dev/releases/v<X.Y.Z>/<family>/<name>` | Exactly one pack, for good. One from before the first pack is at `/<family>/v<X.Y.Z>/<name>` |

`<family>` is `core` or a family. `<name>` is the file's path under `interfaces/`
without `.schema.json`, so
`interfaces/agent-context.schema.json` is at
`https://specifications.musher.dev/agent/v2/agent-context`, and
`interfaces/registry/terms.schema.json` is at
`https://specifications.musher.dev/core/v2/registry/terms`. Unlike a bundle's, the
URL has no extension, because it is the `$id` the schema was released with.

Both URLs serve the file as the release archive holds it, byte for byte. Its
`$id` therefore names the major at an exact release too. Pin the exact release in
automation, as for a bundle: it has a `.sha256` file beside it, and
`/<family>/versions.json` lists each one with its SHA-256. An interface schema has
no URL until a release carries it.

## <a id="verifying"></a>Verifying what you downloaded

Checksums, provenance attestations, and the ledger of every release's hash are
covered, with commands, in
[Verifying a release](../.github/SECURITY.md#verifying-a-release).

## <a id="headers"></a>Headers you will see

Every path is served with open CORS, so a browser-based validator can fetch a
schema directly. An exact release is cached as immutable, and an alias is
revalidated within five minutes of a release. The full table is in
[Publication → Cache policy](publication.md#cache-policy).

## <a id="moved-host"></a>Moved host

These schemas were first served from `schemas.musher.dev`. That host is retired,
and answers with a `301` to the same path on `specifications.musher.dev`. Every
`$id` names the new host, and nothing was ever released under the old one, so no
exact release URL moves. Point automation, and every modeline and binding, at
`specifications.musher.dev` rather than relying on the redirect, because not
every validator follows one.
