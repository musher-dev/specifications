# ADR 0066: An input may write each entry of a sensitive map as a variable

- **Status:** Accepted
- **Date:** 2026-12-11
- **Refines:** [ADR 0048](0048-a-workload-environment-is-the-image-environment-overlaid-by-inputs.md) §1, §2,
  what a target writes
- **Refines:** [ADR 0035](0035-how-identity-and-credentials-reach-a-workload.md) §1, declarations fail closed
- **Relies on:** [ADR 0033](0033-inputs-are-the-only-way-into-a-component.md) §1, inputs are the only way in
- **Relies on:** [ADR 0050](0050-entrypoint-config-files-and-mixed-case-environment-names.md) §3, the name grammar
- **Closes:** [#275](https://github.com/musher-dev/specifications/issues/275)

## Context

An agent's deployment is handed the credentials its owner gives it: a GitHub
token, a Slack token, a DigitalOcean token, each with the environment variable
name the owner chose
([platform-api#2275](https://github.com/musher-dev/platform-api/issues/2275)).
How many there are, and what they are called, is known only when the
deployment is made, and changes when the owner adds or removes one.

No input can carry that. An input's `target.envVar` writes one value to one
variable the component names, and a value schema's object is closed: it
declares every property, and `additionalProperties` is `false`. A component
could declare one sensitive input per credential it might ever be given, which
fixes the set when the component is written, or one string input holding JSON,
which hides every credential inside one variable the workload must parse. So
platform-api cannot build `HandAgentAccessToDeployment`, and the
`agent_roster.agent_access` flag stays off until a value can reach its agent.

Kubernetes solved the same problem with `envFrom`: a container names a Secret,
and the node agent writes each of its keys as an environment variable holding
that key's value, the set decided by the Secret rather than by the pod
specification. The owner decided on 2026-12-11 that the specification follows
that convention.

## Decision

### 1. An entry map, written by `target.envFrom`

A value input may declare an **entry map**: an object schema whose
`additionalProperties` is a string value schema, and which declares nothing
else. Its value is a JSON object, each key an entry's name and each value a
string. Its target is `envFrom`, and the platform writes each entry as an
environment variable of its own, named by the key and holding the value:

```yaml
inputs:
  access:
    description: Credentials the agent is given, one environment variable each.
    schema:
      type: object
      additionalProperties: { type: string }
    sensitive: true
    required: false
    target: { envFrom: {} }
```

`COMP-ENVFROM-001`, structural: a target names exactly one of `envVar` and
`envFrom`, and `envFrom` is an empty object. It is an object so that a later
minor can add to it, as Kubernetes adds `prefix`, without a field beside it.

`COMP-ENVFROM-002`, structural: an input whose target is `envFrom` declares
`sensitive: true` and an entry map, and an entry map is valid nowhere else: not
as an output's schema, not nested in another schema, and not on an input that
writes one variable. Every existing value schema keeps its form and its
meaning, because the entry map is a schema of its own, accepted only beside
`envFrom`.

The names follow `envFrom`'s practice and `target.envVar`'s grammar. The field
names where the variables come from, as Kubernetes users already read it, and
the schema is plain JSON Schema, so no keyword is invented for it.

### 2. Entries are values, checked when they arrive

The entry names are part of the value, so no document phase can see them.
Resolution checks them in two stages:

- `COMP-ENVFROM-003`, in the `values` stage: at most 64 entries, each name in
  `COMP-ENVVAR-004`'s grammar, and each value at most 16384 bytes of UTF-8 and
  satisfying the entry map's string schema. Otherwise `ERR_VALUE_CONSTRAINT`
  at the binding that supplies the input. 64 entries of 16 KiB stay within
  1 MiB, under the space Linux gives a process's environment beside its
  arguments, and 16 KiB holds a PEM private key.
- `COMP-ENVFROM-004`, in the `environment` stage: no entry is named `PATH`,
  `HOME` or `HOSTNAME`, the names the platform may set
  ([ADR 0048](0048-a-workload-environment-is-the-image-environment-overlaid-by-inputs.md)
  §1), no entry takes a name another input of the component targets with
  `envVar`, and no two `envFrom` inputs of one node write one name. Otherwise
  `ERR_CONFLICTING_ENV_VAR`, the code two inputs claiming one variable already
  carry, at the binding that supplies the later input.

ADR 0048 §2 reserves no name for an `envVar` target, and that stands: a
component author who targets `PATH` means to. An entry's name is chosen by
whoever deploys, who cannot see what the component relies on, so the three
names the runtime may supply are kept from entries alone.

A collision is an error rather than a precedence, unlike Kubernetes, where an
`env` entry silently wins over an `envFrom` key. A component reads its declared
variables and its deployer's entries for different purposes, and an entry that
replaced one would change the workload's configuration without anyone having
written that change.

`COMP-ENVFROM-005`, in the `environment` stage: each entry becomes one
variable, its value the entry's string unchanged and sensitive. An empty map,
and an absent optional input, write nothing, so the deployer of an agent that
holds no credential leaves the input out.

### 3. Still one input, not a second way in

ADR 0048 §1 turned down injecting platform facts because it would be a second
way into a component beside its inputs, which ADR 0033 §1 removed. An entry map
is not that. It is one input the component declares, with a description, a
schema and a target, bound by one binding and resolved in the `values` stage
like any other. Its value comes from a parameter the blueprint names, so a
reviewer reading the documents sees exactly where it enters. What differs is
only how many variables its target writes: one per entry instead of one.

So `COMP-ENVVAR-005`, the precedence ADR 0048 §1 decided, is amended in wording
alone: the variables an `envFrom` target writes are input targets, written over
the image's environment as `envVar` targets are, and the platform still adds
nothing of its own.

ADR 0035 §1's sixth principle says declarations fail closed and every
enumeration is closed. An entry map's names are not an enumeration the
component declares: they are a value, and the deployer, who already chooses
every value, chooses them. The component still constrains what it accepts,
the names' grammar and the values' schema, and it says by declaring the input
at all that it reads a set of variables it does not name. Every other set in
the documents stays closed.

### 4. The blueprint binds it as any input

A blueprint binds an entry-map input with a `parameter` binding, usually a
submitted parameter the platform API fills, as platform-api's agent hand-over
will. Because the input is sensitive, no `value` binding or parameter `default`
may supply it (`BP-BIND-008`, `BP-PARAM-014`), so its entries are never
authored literals. A template produces a string, which an entry map rejects.

`BP-PARAM-002` intersects an entry map with the inputs beside it: an entry map
holds any property whose value its string schema admits, so a closed object
requiring a property is compared, for that property, with the entry map's
string schema, and two entry maps always share the empty map. A deploy form
offers an entry-map parameter as a list of entries, each a name and a concealed
value.

## Alternatives considered

**A JSON array in one variable**, as the catalog passes `mcpServers`. It needs
no change here, but every workload parses JSON from one variable to find its
credentials, the variable names the owner chose never exist, and a tool that
reads `GITHUB_TOKEN` from its environment sees nothing. That is the gap the
issue names.

**An open-map value type**, a new `type` beside `object` or an open
`additionalProperties` accepted anywhere. Every rule that reads a value schema
would have to handle it: outputs, forwarding, templates, files, build secrets
and the intersection. Confining the entry map to an `envFrom` input decides
the one use asked for, and widening it later is a relaxation.

**A mounted file**, one file per entry under a directory. Files are the better
path for a secret ([component v2 §11](../../specifications/families/component/spec.md#security)),
but the tools an agent runs read their tokens from the environment, so a file
would need a wrapper to export each one. A later minor can add a files target
for an entry map beside `envFrom`.

**One sensitive input per credential.** It fixes the set when the component is
written, so adding a credential publishes a new component revision.

## Consequences

Core, component and blueprint release a minor version: component the target
and `COMP-ENVFROM-001` to `COMP-ENVFROM-005`, blueprint the binding,
intersection and form rules, and core the new term record in its terms
registry. `ERR_CONFLICTING_ENV_VAR` may now be reported in the `resolution`
phase. No document that validated before stops validating, and none changes
meaning: a document without `envFrom` reads exactly as it did. A validator of
an earlier release rejects `envFrom` with `ERR_UNKNOWN_FIELD`, so a consumer
adopts this release before accepting one.

platform-api builds `HandAgentAccessToDeployment` as a submitted parameter
whose value is the agent's access entries, and the host agent writes each
entry as a variable. Turning a credential's value into a variable it did not
hold before restarts the workload, as any changed input does.
