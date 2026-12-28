# ADR 0085: A computer template is a document family

- **Status:** Accepted
- **Date:** 2026-12-28
- **Relies on:** [ADR 0019](0019-external-component-node.md) §1, a family holds what is authored, not what is provisioned
- **Relies on:** [ADR 0051](0051-a-component-states-the-compute-it-needs.md) §1, compute states figures, not profiles
- **Relies on:** [ADR 0084](0084-a-briefing-tells-a-running-agent-where-it-stands.md) §4, the observed computer

## Context

An agent works on a computer. What that computer is built from is written down
in several places: a dev container in one repository, a published image in
another, and a document whose schema the platform's API owns. The platform's
domain model expected that schema to move here once templates are exchanged
between repositories. They now are.

A new family is a structural change, so it needs this record first.

## Decision

### 1. What a computer template is

A **computer template** says what a computer is built from. A **computer** is a
running machine an agent works on. Many computers are made from one template, and
changing a template changes no computer that is running.

This passes ADR 0019's test. A template is written by hand, versioned in a
repository and identified by its path. One machine is an instance, and stays on
the platform.

### 2. The family

The family is `computer-template`, its documents declare
`kind: COMPUTER_TEMPLATE`, its item document is `computer-template.yaml`, and
its requirement prefix is `COMPUTER-`. It starts at v2, as agent and desk did,
and applies core and component.

### 3. What the first release holds

| Field | Meaning |
|---|---|
| `metadata.slug` | The template's handle, bound to its directory as every item document's is |
| `spec.name`, `spec.description` | What people see |
| `spec.source` | Exactly one of `image`, an image reference with a digest, or `devContainer`, the `path` of a `devcontainer.json` inside the item |
| `spec.cpuArchitectures` | Which of `x86_64` and `arm64` it is built for |
| `spec.compute` | `minimum` and `recommended`, in component's `vcpus` and `memoryMiB` |

An image needs a digest because a tag moves, and two computers built from one
revision would then differ. A `devcontainer.json` is already the public format
for a development container, so the family points to one and copies nothing
from it.

### 4. Who decides a computer's size

The template recommends, the blueprint node decides, and the briefing reports
what the machine got. No other document states a size.

### 5. What it never holds

A template holds no credential and no value of one, no price, no compute
profile, no provider and no region. Those are the platform's.

### 6. It is released once a platform reads it

Released bytes never narrow, and the only implementation today is the
platform's. The family merges after the platform's own templates validate
against it, so a mismatch is found while it can still be fixed.

### 7. What is deferred

Dev Container Features, files and preparation steps outside a
`devcontainer.json`, credential slots, outbound network rules, and naming a
template from an agent's `parts.computer`. Each closes by a relaxation.

## Alternatives considered

**`computer` as the family.** Rejected. The word already names the running
machine, in `parts.computer`, in the `COMPUTER` surface and in the platform.

**`environment`, `sandbox`, `workspace`, `host` or `machine`.** Rejected. The
platform uses environment for a deployment's settings, and host for a server
that runs workloads. Sandbox names an isolation technique, and workspace a
person's place to work.

**A section of the agent document.** Rejected. Many agents share one template,
and it changes on its own schedule.

**Describe the machine in a component.** Rejected. A component is one workload
with inputs and outputs, and a template is also used where nothing is deployed,
such as a person's own dev container.

## Consequences

- The repository gains an eighth family and a term context for it.
- The platform's document schema becomes an implementation of this one, and
  keeps the parts §7 defers as its own until they are added here.
