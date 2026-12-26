# ADR 0079: The work at a desk is one worklist that agents exchange

- **Status:** Accepted
- **Date:** 2026-12-26
- **Refines:** [ADR 0072](0072-a-desk-is-a-document-family.md) §7, the record of work done at a desk
- **Refines:** [ADR 0043](0043-registries-are-released-data-interfaces.md) §6, the families that carry `interfaces/`
- **Relies on:** [ADR 0007](0007-naming-conventions.md) §1, §5, field names and no `null`
- **Relies on:** [ADR 0044](0044-the-validation-result-is-a-released-schema.md), a released schema that is not a document's
- **Relies on:** [ADR 0065](0065-an-agent-is-a-document-family.md) §5, the agent context

## Context

[ADR 0072](0072-a-desk-is-a-document-family.md) made a desk a document and
deferred the **record of work** done at it. A desk document describes the work
in general. Nothing says what one piece of work is, or how it moves.

That gap now costs something. An agent keeps its plan in its session, so a
restart loses it, and nobody else can see it. Musher is building the same list
in several places: in the `musher` CLI, on the platform, and in the harness its
own agents run in. Each would otherwise choose its own words, its own states and
its own answer to "may this be closed?".

A change to the fixture contract is structural, and so is this record's new kind
of interface ([governance](../governance.md#decision-process)). Both need this
decision first.

## Decision

### 1. One worklist to a desk, made of work items

A **work item** is one piece of work at a desk: one summary that links to where
the details live. A **worklist** is a desk's one ordered list of its work items.

Both are industry words. The
[Kanban Guide](https://kanbanguides.org/english/) (version 2025.5) calls the
units of value in a workflow work items. The Workflow Management Coalition's
[glossary](https://www.aiai.ed.ac.uk/project/wfmc/ARCHIVE/DOCS/glossary/glossary.html)
defines a worklist as "a list of work items associated with a given workflow
participant", and gives *In-Tray* as a synonym.

A worklist is not a queue. Nothing is handed out from it: an agent takes an
item.

### 2. It belongs here because it is an exchange contract

Core puts runtime state out of scope
([core v2 §1](../../specifications/core/v2/spec.md#scope)), and
[governance](../governance.md#scope-of-this-repository) puts storage schemas and
API payloads out of this repository. A work item is a live record, so the
question has to be answered.

It belongs here because several programs, written apart, must read and write the
same list: the CLI on an agent's machine, the platform, and any other harness.
What they exchange, and which changes they allow, is a public contract that
belongs to none of them. This record defines that and nothing else:

- It says nothing about tables, files, locks or indexes.
- It defines no API request or response. An API may carry the shape.
- Core does not change. No Musher document carries a work item, and no rule here
  validates a document.

The agent family has the same arrangement: its agent context is a payload a host
hands a harness, never a document
([ADR 0065](0065-an-agent-is-a-document-family.md) §5).

### 3. It is an interface schema of the desk family

The shape is `specifications/desk/v2/interfaces/desk-work.schema.json`, with the
`$id` `https://specifications.musher.dev/desk/v2/desk-work`. Its rules are a new
section of the desk's `spec.md`, with requirement IDs `DESK-ITEM-nnn` and
`DESK-LIST-nnn`. `DESK-WORK` stays the prefix of kinds of work.

It has no envelope: no `specVersion`, no `kind`, no `metadata`. Nobody writes one
by hand or keeps one in a repository. So it is not a family of its own.

The desk family therefore gains the `interfaces/` part. Desk releases before the
first one that carries it lack it legitimately, so the part has a floor of its
own for desk.

### 4. Four phases, and an outcome

An item's `phase` is `BACKLOG`, `READY`, `IN_PROGRESS` or `CLOSED`. A closed item
has an `outcome`: `COMPLETED`, `NOT_PLANNED`, `DUPLICATE` or `HANDED_OFF`.

Phase and outcome are two fields because they answer two questions: where the
item is, and how it ended. GitHub's issues do the same with
[`state` and `state_reason`](https://docs.github.com/en/rest/issues/issues), whose
reasons include `completed`, `not_planned` and `duplicate`. `HANDED_OFF` is ours:
somebody outside the desk has the work now.

An item is **shaped** when it becomes `READY`: it then says what will be
different, and has at least one check. Shaping is an action, not a phase.

### 5. Blocked is a flag, not a phase

A block is a fact about an open item: a reason (`INPUT`, `DEPENDENCY` or
`EXTERNAL`), a note, and since when. An item can have several. A block never
changes the item's phase or its place in the list.

As a phase, blocked would lose whether the item was ready or under way.
[ProKanban](https://www.prokanban.org/blog/whats-wrong-with-having-a-blocked-column)
calls a blocked column an anti-pattern for that reason, and says blocked items
should still count against the work in progress limit. They do here.
[WS-HumanTask](https://docs.oasis-open.org/bpel4people/ws-humantask-1.1-spec-cs-01.html)
does have a suspended state, and has to keep one sub-state for each state a task
was suspended from, so that resuming can go back to it. A flag needs none.

`INPUT` must link to where a person answers. The answer is given there.

### 6. Checks say when an item is done

A check is one sentence that is `OPEN`, `MET` or `DROPPED`. A met check says how
it was checked. A dropped one says why.

- An item needs a check to become `READY`.
- An open check refuses `COMPLETED`.
- An item that was never shaped can be `COMPLETED` with no check if it says its
  result. A one-line job should not need a made-up check.

### 7. Position alone is the order

The list has one order, and an item's place in it says what comes first. A
source's priority is information: it can put a new item at the top, and never
moves one that is there. A field that also ordered the list would be a second
order that disagrees with the first.

The list may carry a limit on work in progress. Going over it is a warning and
never a refusal.

### 8. Agents write, and people see

Agents change the worklist. People see it, and influence it in the application
the work came from, such as an issue tracker. An item names that source, and
adding the same source item twice gives one work item. This keeps the desk from
becoming a second ticket system.

Which agent may do what is the host's to decide. This specification defines no
permissions. It gives a refusal a code, so that each host says it the same way.

Nothing is deleted, and every change records who made it and when.

### 9. Refusals are codes of their own

A refused change is not a diagnostic. A diagnostic says a document is wrong, with
a validation phase and a path
([ADR 0044](0044-the-validation-result-is-a-released-schema.md)). A refusal says
an action does not apply to the list as it stands. So a refusal code has no
`ERR_` prefix, no phase and no row in a diagnostics table. The interface schema
lists the codes as a closed set of values.

### 10. The fixture contract gains a behaviour suite

`behavior.json` gains one suite, `worklist`, with two operations:

- `apply` starts from a worklist, performs steps in order, and pins each step's
  result or refusal and the worklist left behind;
- `accept` says whether one worklist is well formed.

Every transition and every refusal has a case. The cases name no language and no
tool, so the CLI runs the same ones. The suite is claimed beside a validation
scope, as `lifecycle` is, and no scope requires it.

### 11. It is not released until the CLI has proved it

Released bytes cannot narrow within a major. So the schema and its section stay
on an open pull request while the CLI builds against a copy. They merge, and are
released as a desk minor, once the CLI has shown that the shape holds in real
use. This record can be accepted before that. If use shows that a decision above
is wrong, a new record refines this one.

## Alternatives considered

**A family of its own.** A family's documents are written, reviewed and versioned
in a repository. A work item changes many times a day, and no part of the
envelope fits it.

**Leaving it to the platform's API.** The list has to work on an agent's machine,
signed out, and while the platform is down. An API-only shape leaves the CLI and
every other harness to invent one.

**A field in the desk document.** The document is authored and portable
([ADR 0072](0072-a-desk-is-a-document-family.md) §3). Work would make it change
with every step an agent takes.

**Words of our own**, such as shaping, shaped and unfinished. They say slightly
more, and everyone who knows another tracker has to learn them.

**Blocked as a phase.** Rejected in §5.

**A priority that orders the list.** Rejected in §7.

**Refusals as `ERR_` diagnostics.** Rejected in §9. Each would need a validation
phase, and none applies.

## Consequences

The change is additive. No desk document changes meaning or stops validating, and
no released byte changes. The next desk release that carries it is a minor.

The CLI, the platform and any other harness share one shape, one set of
transitions and one set of cases. A program that keeps a worklist can run the
cases to show it follows the rules.

The tools accept `interfaces/` for desk, and the reference runner learns the new
suite. The term records gain the new words, so core also releases
([ADR 0043](0043-registries-are-released-data-interfaces.md) §3).

How two copies of one worklist are brought together again after working apart is
not decided here. Nor is any lease or time limit on a taken item.
