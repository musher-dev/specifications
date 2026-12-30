# ADR 0093: What a blueprint, an agent and a computer template each hold

- **Status:** Accepted
- **Date:** 2026-12-30
- **Refines:** [ADR 0065](0065-an-agent-is-a-document-family.md) §9, §10, the rename of blueprint, and what is deferred
- **Refines:** [ADR 0085](0085-a-computer-template-is-a-document-family.md) §7, what is deferred
- **Relies on:** [ADR 0067](0067-a-listing-says-which-parts-of-an-agent-it-provides.md) §5,
  a listing classifies and adds nothing to a blueprint

## Context

Several larger shapes were proposed together, and each would change what a family
is for:

- a *schematic* that takes over wiring components, leaving a blueprint to apply
  schematics and hold the deploy form;
- blueprints of a type, "app" or "agent", and a blueprint that names an agent;
- *computer* or *environment* as the name of the computer template.

Names and the direction of a reference are the parts that are expensive to change
later, so they are settled here. The rest can be added without breaking a
document, so it waits for a need, and this record says what that need looks like.

The evidence is Musher's own 59 published and example blueprints, read on
2026-12-30:

- 20 have one node.
- Postgres runs in at least 18, and the inputs that receive it mostly have different
  names.
- About 60 of 260 parameters bind more than one input. A parameter is a form field
  and a part of the wiring at once.
- Splitting each blueprint in two would add, by estimate, about 23% more YAML.
- Without comments and blank lines, component files hold about 24,000 lines and
  blueprints about 5,900. What is copied from item to item is mostly components.

## Decision

### 1. A blueprint keeps its wiring and its form

There is no schematic. A blueprint stays the unit of deployment, and its name
stays.

If groups of nodes come to be shared, the first thing to try is a node that
deploys another blueprint, as a Terraform module calls a module and a Helm chart
includes a chart. A separate family is justified only if that shows most of the
inner blueprint's form and exposure going unused.

### 2. An agent names a blueprint, never the reverse

Every reference between them runs from the agent to the blueprint, in `runsOn` and
in `allowances`, and each is a request. What an agent runs on is platform state. A
blueprint is deployed by many organizations, so it cannot name one's agent, and an
agent outlives what it runs on. A reference both ways would be a cycle.

### 3. A blueprint has no type

What an item is for is said by its listing: `category`, and `agentParts` for a part
of an agent. Nothing would validate or deploy an "agent" blueprint differently.

### 4. A computer template, and the computers made from it

The family keeps its name. One document makes many computers, and editing it
changes none of them, so the document and the machine need two words. An agent
document describes one agent, a desk document one desk and a model document one
model, which is why those share a word with their subject.

It is the document some agent products call an *environment*. Musher does not,
because an environment here is production or staging: the set of values a
deployment reads. Guides say so, so that a reader who looks for the other word
finds the page.

A document someone copies and fills in is a *starter*. It is an ordinary valid
document and needs no schema.

### 5. The template grows into the whole setup of a computer

Its direction is everything a computer needs before an agent starts work: Dev
Container Features or packages, files and setup steps, network rules, and the
names of the credentials it needs, never their values. It therefore stays a family
of its own, and not a part of component, which describes one workload.

### 6. What waits, and for what

| Need | Likely shape | Begins when |
|---|---|---|
| Optional parts | A node a deployment may leave out | Three listings differ by one part alone |
| Sharing a group of nodes | A node that deploys a blueprint (§1) | Someone outside Musher asks to publish a group, or five blueprints carry the same group of two or more nodes |
| Installing a team | A new family that lists agents, desks and blueprints | Two real installations each need an agent with a desk or an app |
| Agents in the catalog | A listing that presents an agent | An agent is first offered outside the organization that wrote it |
| An agent that names its computer template | A reference in `parts.computer`, which ADR 0085 §7 left for later | Someone other than Musher's staff has a template to choose |
| The rest of a computer's setup | New optional fields, one group at a time | The platform makes computers from a template and lacks the field |

Each is a compatible addition or a new family. Each needs its own record.

## Alternatives considered

**A schematic below every blueprint.** Clear on paper: wiring in one document and
experience in another. Rejected because a parameter belongs to both, a third of
blueprints have one node, and no system we compared separates the two. Terraform,
Helm, Bicep and TOSCA each reuse the unit they already have.

**An optional schematic beside blueprint.** Only those who share would pay.
Rejected for now because it makes two ways to wire the same nodes before anyone
has a group to share.

**`environment` for the computer template.** Familiar from Anthropic's and
Factory's agent products. Rejected because people who deploy apps read production
and staging, and an agent's page would show both meanings.

**`computer` for the computer template.** Rejected for the reason in §4, which is
also ADR 0085's.

## Consequences

- No released document changes meaning, and nothing here is implemented by itself.
- Repeated component files remain. A blueprint may already name a published
  component by its identifier ([blueprint
  §4.1](../../specifications/families/blueprint/spec.md#component-reference)), and trying
  that with one shared component comes before any new way to compose.
- A proposal for a schematic, a typed blueprint or a new name for the computer
  template starts from the evidence here, and says what has changed.

## Enforcement

Review holds this record: that no field of a blueprint names an agent, and that
work in §6 begins with its condition met and a record of its own.
