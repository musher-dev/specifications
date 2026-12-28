# ADR 0086: An agent, a harness, a model and a computer

- **Status:** Accepted
- **Date:** 2026-12-28
- **Refines:** [ADR 0065](0065-an-agent-is-a-document-family.md) §1, identity survives change
- **Relies on:** [ADR 0067](0067-a-listing-says-which-parts-of-an-agent-it-provides.md) §2, the names of the parts
- **Relies on:** [ADR 0084](0084-a-briefing-tells-a-running-agent-where-it-stands.md) §1, the layers of grounding

## Context

The parts of an agent are defined one at a time, across five sections. No page
says how they fit, and readers fill the gap with "runtime" and "environment",
which mean something different to each of them. An author can state the protocol
a model must speak, but not which model the agent was written for.

## Decision

### 1. One sentence

**A running agent is an agent, driven by a harness, using a model, on a
computer.** Change any of the last three and it is still the same agent.

| Word | Is | Is not |
|---|---|---|
| Agent | Who does the work | The software, the model or the machine |
| Harness | The software that turns a model's output into action | The agent |
| Model | What the harness asks for the next step | A part that is deployed |
| Computer | The machine the harness runs on | The agent's identity |

"Runtime" and "environment" are not terms of this specification for any of the
four.

### 2. The parallels a guide may use

A guide may compare an agent to a person, and says where the comparison ends.
The model is aptitude and education: a better one makes fewer mistakes, and the
person is the same. Memory is experience, because experience is what one
individual gathers. The harness is the nervous system, the computer is the
workplace, accounts are the staff badge and credentials are the keys. The
parallels explain, and no rule rests on one.

### 3. A preferred model

`spec.parts.model` gains an optional `preferred`: a list of model names, best
first. It is advice. `protocol` and `capabilities` remain the requirement, and a
host that has none of the preferred models still runs the agent. The model in
use is reported in the briefing's `engine`.

The names are the provider's own, and no rule checks them. A list of valid
models would be out of date before it was released.

## Alternatives considered

**Require a model by name.** Rejected. A model is retired by its provider, and
the agent would stop being runnable.

**Call the model the agent's experience.** Rejected. A model is shared by many
agents and replaced overnight, and experience is neither.

## Consequences

- Agent v2 gains one optional field and no requirement on a host.
- One guide holds the whole picture, and the specification links to it.
