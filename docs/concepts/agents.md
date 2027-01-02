# Agents

What an agent is, whose name it works in, what it is told, and what it runs on.
This page explains. The rules are in the
[agent specification](../../specifications/families/agent/spec.md).

## A running agent

**A running agent is an agent, driven by a harness, using a model, on a
computer.** Change any of the last three and it is still the same agent.

```mermaid
flowchart LR
    S([Sponsor]) -- directs and answers for --> A
    A[Agent<br/>who it is] -- is driven by --> H[Harness<br/>turns thought into action]
    H -- asks --> M[Model<br/>decides the next step]
    H -- runs on --> C[Computer<br/>where the work happens]
```

It helps to compare an agent with a person at work, as long as you know where
the comparison ends:

| Concept | For a person | Where it differs |
|---|---|---|
| Agent | The person | It can run in more than one place at once |
| Sponsor | Whoever took them on, and answers for them being here | The sponsor answers for everything the agent does, at any desk |
| Desk | The team's area of work they join: it is there before them, and after them | |
| Reports to | Their manager in that job | It is a role, and belongs to the desk |
| Charter | What the job is responsible for, and what is off limits in it | |
| Work style, limits and voice | How they work, what they would never do, and how they talk | They are written down, and give way to the desk, except the limits |
| Expertise | The field they are good at, wherever they work | |
| Position | The job they hold, with its title. It stays when they leave, and can be vacant | An agent fills one at most, and may work at a desk without one |
| Model | Aptitude and education: a better one makes fewer mistakes | It can be swapped overnight, and many agents share it |
| Memory | Experience | It can be edited or erased |
| Handbook | Where the team writes down what the next person needs | |
| Harness | The nervous system | Somebody else makes it, and it can be replaced |
| Computer | The workplace and its equipment | It may be gone after one session |
| Accounts | The staff badge | |
| Credentials | The keys | A copy works as well as the original |

## In whose name

An agent has one of two relationships with its sponsor. It is the same agent in
both, and may move from one to the other.

| Acts as | Like | Its work carries |
|---|---|---|
| `SPONSOR` | A personal assistant or a ghostwriter | The sponsor's name, and the record still shows that the agent did it |
| `ITSELF` | A colleague with their own email address | Its own name |

The agent document may ask for either with
[`actsAs`](../../specifications/families/agent/spec.md#acts-as). To act as itself, an
agent needs something of its own: a verified address or, when it runs outside
the platform, a sign-in that a member approved.

```mermaid
flowchart TD
    Q1{Does the document ask<br/>for SPONSOR?} -- yes --> SP[Acts as its sponsor]
    Q1 -- no --> Q2{Does it have a verified address<br/>or an approved sign-in?}
    Q2 -- yes --> IT[Acts as itself]
    Q2 -- no --> SP
```

Whose name the work carries is one question of three:

- **In whose name?** Whom the agent acts as.
- **On whose authority?** Each grant, one at a time.
- **Who answers for it?** The sponsor, always.

### One identity, many running copies

An agent has at most one identity, and nobody shares it. Copy an agent and the
copy is another agent. Run one agent twice and it is still one agent, with two
**instances**. An identity says who the agent is, and a credential proves it. A
credential can be replaced without changing who the agent is.

## What an agent is told

**Grounding** is everything a running agent is told about who it is and where it
stands. To see where a fact belongs, ask: *would it still be true if the agent
moved to another desk or another computer tomorrow?*

```mermaid
flowchart LR
    D[Agent document] --> I[Identity<br/>profile, work style, limits, voice, channels, surfaces]
    P[Platform] --> AS[Assignment<br/>organization, desk, position, sponsor, acts as]
    HO[Host] --> CO[Computer<br/>isolation, system, CPU, memory, disk]
    HO --> EN[Engine<br/>harness and model in use]
    I --> B[(Agent briefing)]
    AS --> B
    CO --> B
    EN --> B
    B --> HA[Harness]
```

Identity is the agent's own. The other three are passed in. All four reach the
harness as one payload, the
[agent briefing](../../specifications/families/agent/spec.md#briefing). It informs the
agent and permits nothing.

**Expertise is the agent's, and a title is the desk's.** "Site reliability
engineering" goes with an agent to its next desk. "Head of Platform" does not: it is
a [position](../../specifications/families/desk/spec.md#positions), and the desk still
has it when nobody fills it. So a new agent document says its `expertise` and leaves
out `title`, which is deprecated. The desk document lists the positions, the platform
records which agent fills each one, and the briefing tells the agent its own.

**What the agent is responsible for is the desk's too.** So are whom it reports to, the
channels work arrives in, what the work must reach, and the
[handbook](../../specifications/families/desk/spec.md#handbook), where the next holder
finds what this one learned. The agent document keeps what is true of the agent at any
desk: its work style, its limits and its voice
([agent §4.4](../../specifications/families/agent/spec.md#individual)). The agent's limits
and its desk's both apply, and the stricter one holds. In everything else the desk's word
comes first. An agent document may still carry a `charter`, a `placement`, `access` and
`allowances`, which are deprecated.

## What it runs on

A [computer](../../specifications/families/agent/spec.md#computer) is one running
machine, described as its host sees it. `isolation` names the innermost layer:

| It runs in | `isolation` |
|---|---|
| Bare metal, or a laptop used directly | `NONE` |
| A virtual machine | `VIRTUAL_MACHINE` |
| A container | `CONTAINER` |
| A dev container | `CONTAINER`, with `devContainer: true` |

Here is a briefing's `computer` for a dev container on a cloud server:

```json
{
  "isolation": "CONTAINER",
  "devContainer": true,
  "os": { "family": "LINUX", "name": "Ubuntu", "version": "24.04" },
  "cpuArchitecture": "x86_64",
  "vcpus": 8,
  "memoryMiB": 16384,
  "diskGiB": 100
}
```

## What is asked for, and what is so

An agent document asks. The platform decides, and the host reports.

| The document asks | In effect, or observed |
|---|---|
| `actsAs` | `assignment.actsAs` in the briefing |
| A desk's `accessRequirements`, or the deprecated `access` and `allowances` | What the organization granted |
| A desk channel's `admits` | Who may instruct there, once the agent's sponsor accepts a wider one |
| `parts.model`, with `preferred` | `engine.model` in the briefing |
| `parts.computer` | `computer` in the briefing |
| The deprecated `placement` | The desk the agent staffs, and its position there |

The words on this page are defined in the [glossary](../terminology.md).
