# Component specification

A component document is a reusable, versioned definition that a blueprint node
deploys ([blueprint §4](../blueprint/spec.md#components)). Its `type` says
what the platform runs for it: a workload (a service, a worker or a job), or
nothing, for an external component that stands in the graph for a connection or
an outside service. Its component contract says which inputs it consumes and
which outputs it produces. A component is never deployed on its own; a
[blueprint](../blueprint/README.md) composes it.

Component documents sit inside a
[catalog item](../../core/spec.md#item-directory) rather than naming one, commonly
as `components/<name>.yaml`, `component.yaml` or `component-<name>.yaml`, the
patterns [editors bind](../../../docs/using-schemas.md#in-your-editor).

## Versions

| Major | Specification | Examples | Released? |
|---|---|---|---|
| `v2` | [`spec.md`](spec.md) | [`examples/`](examples/) | Released from [`2.0.0`](https://github.com/musher-dev/specifications/releases/tag/component%2Fv2.0.0). Every release is in [`published.json`](../../../published.json) ([how to tell](../../../docs/publication.md#draft-or-released)) |
| `v1` | Retired: v2 supersedes it, and its released bytes stay at their tags | | Released from [`1.0.0`](https://github.com/musher-dev/specifications/releases/tag/component%2Fv1.0.0) |

What changed from v1, field by field:
[§1.2 Migration from v1](spec.md#migration).

## Start here

1. The [core specification](../../core/README.md), which this one applies
2. [§1.1 Terms](spec.md#terms) and [§2 Document envelope](spec.md#envelope),
   for what this family fixes
3. [§5 What the platform runs](spec.md#workload), including
   [§5.1 Source and build recipe](spec.md#source),
   [§5.6 External components](spec.md#external) and
   [§5.7 Jobs and schedules](spec.md#jobs)
4. [§6 Component contract](spec.md#contract), including
   [§6.3 Value schemas](spec.md#value-schema) and
   [§6.4 Connection inputs](spec.md#connection-requirements)
5. [§8 Diagnostics](spec.md#diagnostics)

An implementation implements every section of this specification and of each
specification it builds on, together with the external specifications they cite.
Logical values use the bounded value-schema profile in §6.3. The list above is
where to begin, not what to implement.

## Builds on

Core v2. The authoritative list is the "Normative dependencies" table in
[§2](spec.md#envelope). Which families apply this one in turn is in
[How the families relate](../../README.md#how-the-families-relate).

## Requirement IDs

| Prefix | Covers | Section |
|---|---|---|
| `COMP-ID` | Revision | [§4](spec.md#metadata) |
| `COMP-TYPE` | What the platform runs, and the workload fields each type allows | [§5](spec.md#workload) |
| `COMP-CMD` | Command | [§5](spec.md#command) |
| `COMP-EXT` | Workload or external node | [§5](spec.md#workload), [§5.6](spec.md#external) |
| `COMP-SRC` | Image, Git or upload source | [§5.1](spec.md#source) |
| `COMP-BUILD` | Build recipe, build context and build secrets | [§5.1](spec.md#build) |
| `COMP-EP` | Endpoints, probes, and the fields naming them | [§5.2](spec.md#endpoints), [§5.4](spec.md#health) |
| `COMP-ENVVAR` | Environment variables | [§5.3](spec.md#env-vars) |
| `COMP-ENVFROM` | Environment variables written from an entry map | [§5.3.1](spec.md#env-from) |
| `COMP-HEALTH` | When a replica has started and is ready | [§5.4](spec.md#health) |
| `COMP-PROBE` | TCP, gRPC and exec probes, and HTTP probe headers | [§5.4](spec.md#health) |
| `COMP-VOL` | Volume mount paths, and whether replicas share a volume | [§5.5](spec.md#volumes) |
| `COMP-JOB` | When a job runs, its schedule, and the time limit that stops a run | [§5.7](spec.md#jobs) |
| `COMP-FILE` | Files the platform writes into the container before the process starts | [§5.8](spec.md#files) |
| `COMP-COMPUTE` | The compute a component needs | [§5.9](spec.md#compute) |
| `COMP-SECURITY` | Workload security settings | [§5.10](spec.md#workload-security) |
| `COMP-DIR` | Read-only directories mounted from archives pinned by digest | [§5.11](spec.md#directories) |
| `COMP-CONTRACT` | Input and output names | [§6](spec.md#contract) |
| `COMP-DESC` | Component, input and output descriptions | [§4](spec.md#metadata), [§6](spec.md#contract) |
| `COMP-INPUT` | Inputs with no environment target | [§6.1](spec.md#inputs) |
| `COMP-OUT` | Outputs | [§6.2](spec.md#outputs) |
| `COMP-PLACEHOLDER` | Placeholders in output templates | [§6.2](spec.md#outputs) |
| `COMP-VAL` | Value schemas | [§6.3](spec.md#value-schema) |
| `COMP-CONNECTION` | Connection inputs, their protocols, and the connections a component provides | [§6.4](spec.md#connection-requirements), [§6.5](spec.md#provided-connections) |
| `COMP-SEC` | Keeping sensitive values out of public output, and trusting a viewer's identity | [§11](spec.md#security) |

Every ID, the clause stating it, and the cases pinning it:
[component/v2 in docs/traceability.md](../../../docs/traceability.md#componentv2).

## Schema

| | URL |
|---|---|
| Major-version alias | `https://specifications.musher.dev/component/v2/component.schema.json` |
| Exact release | `https://specifications.musher.dev/component/v2.<MINOR>.<PATCH>/component.schema.json` |

Which one to use, and how to bind it, is in
[Using the schemas](../../../docs/using-schemas.md). The schema is authored in
[`schemas/`](schemas/) and built with `task bundle`.
