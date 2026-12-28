# ADR 0084: A briefing tells a running agent where it stands

- **Status:** Accepted
- **Date:** 2026-12-28
- **Refines:** [ADR 0065](0065-an-agent-is-a-document-family.md) §3, the authored and the provisioned
- **Relies on:** [ADR 0043](0043-registries-are-released-data-interfaces.md) §4, a family delivers interfaces
- **Relies on:** [ADR 0072](0072-a-desk-is-a-document-family.md) §1, what a desk is

## Context

An agent context carries what the agent document says and nothing else. A
harness that receives it does not know which organization the agent works for,
which desk it staffs, whom it acts as, or what machine it is on. Each host adds
those facts in its own way, or leaves them out.

"Grounding" covers both kinds of fact. It is defined as who the agent is *and*
where it stands, so nobody can tell from the word what belongs to the agent and
what was passed in.

## Decision

### 1. Four layers, sorted by one question

*Would this still be true if the agent moved to another desk or computer
tomorrow?* If so, it is the agent's own. Otherwise it is passed in.

| Layer | Holds | Comes from | Changes |
|---|---|---|---|
| Identity | Profile, charter, the names of channels and surfaces | The agent document | Rarely |
| Assignment | Organization, desk, sponsor, whom it acts as | The platform | With the desk or the sponsor |
| Computer | What the machine is now | The host, by looking | At each start |
| Engine | Harness and model in use | The host | With each release |

**Grounding** is all four: everything a running agent is told about who it is
and where it stands. It never includes behaviour.

### 2. The agent context stays the identity layer

`agent-context.schema.json` does not change, and a host still adds no platform
state to it. It carries `placement` as before. Where a desk states the same
fact, the desk's wins, because placement is what the author expected and the
desk is where the agent is.

### 3. The briefing is a new interface

An **agent briefing** is the payload a host hands a harness at start: `agent`,
which is an agent context, and three optional members, `assignment`, `computer`
and `engine`. Its schema is agent v2's `interfaces/agent-briefing.schema.json`.

- Nobody authors one, and it is not a document.
- A host leaves out what it does not know. It never guesses.
- It carries no credential and no grant. What the agent can do is decided by the
  credentials its environment holds, whatever a briefing says.
- It is private to the run. It may name the sponsor, which a document may not.

### 4. The observed computer is described formally

`interfaces/computer.schema.json`, also agent v2's, describes one running
machine as a host observes it:

| Member | Says |
|---|---|
| `isolation` | The innermost layer the agent runs in: `NONE`, `CONTAINER`, `VIRTUAL_MACHINE` or `OTHER` |
| `devContainer` | Whether that container was made from a `devcontainer.json` |
| `os`, `cpuArchitecture` | The operating system, and `x86_64` or `arm64` |
| `vcpus`, `memoryMiB`, `diskGiB` | What the agent may use, not what the host has |
| `accelerator` | The kind, count and memory of any it can use |

Bare metal is `NONE`. A container on a virtual machine is `CONTAINER`, since that
is the layer the agent meets. A dev container is a container, so it is a flag and
not a fifth value.

The schema sits in the agent family because the briefing is what carries it. A
computer template ([ADR 0085](0085-a-computer-template-is-a-document-family.md))
is a different thing: what computers are built from.

## Alternatives considered

**Add the members to the agent context.** Rejected. Its rule that a host adds no
platform state is released, and is what lets any harness run any document.

**Put the machine in the agent document.** Rejected. It would be out of date at
the next start.

**Call it a session or a run.** Rejected. The platform's domain model uses
"session" for a sign-in and "run" for an assistant's work.

## Consequences

- Agent v2 delivers two more interfaces. No document rule changes.
- Placement stays valid. A platform with desks reads it as a hint.
- The two schemas describe the computer once each, because an interface carries
  no reference to another file. A test holds the copies equal.
