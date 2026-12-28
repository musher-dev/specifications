# ADR 0083: An agent has one identity, and may ask whom it acts as

- **Status:** Accepted
- **Date:** 2026-12-28
- **Supersedes:** [ADR 0075](0075-an-agent-acts-for-its-sponsor-until-it-has-an-identity.md) §2, the document gains no field
- **Refines:** [ADR 0065](0065-an-agent-is-a-document-family.md) §1, what an agent is
- **Refines:** [ADR 0080](0080-an-agent-that-runs-elsewhere-acts-as-itself-once-a-member-approves-its-sign-in.md) §1
- **Relies on:** [ADR 0068](0068-an-agent-document-requests-and-the-platform-grants.md) §2, requests

## Context

The specification says two things about whose name an agent works under. Its
definition says "under its own name". Its terms say an agent acts for its
sponsor until it has an identity. Most agents start as the second, so the
definition is wrong about them.

An author also has no way to say which is meant. Some agents are an extension
of a person, as a personal assistant is. Others are colleagues with an address
of their own. Today the difference appears only when somebody verifies an
address, so an agent meant to stay an assistant changes whom it acts as the day
it is given a mailbox.

A third question came up beside these: whether an agent that acts as itself
exists in one place at a time, as a person does.

## Decision

### 1. What an agent is

An agent is a durable actor that works for an organization, either as an
extension of its sponsor or as itself. The rest of ADR 0065 §1 stands: it is
valid with no harness, deployment or credential, and it survives a change of
any of them.

| Acts as | What it means | Whose name the work carries |
|---|---|---|
| `SPONSOR` | It extends its sponsor, as a personal assistant does | The sponsor's, and the record still shows that the agent did it |
| `ITSELF` | It represents itself, and its sponsor directs it | Its own |

### 2. Three questions, answered separately

- **In whose name?** Whom the agent acts as.
- **On whose authority?** Each grant, whichever name the work carries.
- **Who is accountable?** The sponsor, always. Acting as itself never moves
  accountability to the agent.

### 3. The document may ask

`spec.actsAs` is optional and is `SPONSOR` or `ITSELF`. It is a request, as
access and allowances are. The platform decides what is in effect:

| The document asks for | In effect |
|---|---|
| Nothing | What ADR 0080 §1 decides from the facts, as today |
| `SPONSOR` | `SPONSOR`, even when the agent has a verified address |
| `ITSELF`, and the agent has something of its own | `ITSELF` |
| `ITSELF`, and it has nothing of its own | `SPONSOR`, and the platform says what is missing |

"Something of its own" is what ADR 0080 §1 already names: a verified address a
person named as the agent's or, for an agent that runs elsewhere, a member's
standing approval of its sign-in as itself. Writing `ITSELF` in a document
therefore claims nothing, which was ADR 0075 §2's reason for having no field.

### 4. One agent, one identity, any number of instances

An agent has at most one identity, and an identity belongs to one agent. A copy
of an agent is a new agent and needs an identity of its own.

An **instance** is one running copy of an agent. An agent may have none, one or
several at once, and they are all the same agent. Three words stay apart:

- **identity** says who it is;
- a **credential** proves it, and may be replaced without changing who it is;
- an **instance** is a copy that is running now.

Whether an agent may run in more than one place at a time is a policy of
whoever runs it. It is not part of what an agent is.

## Alternatives considered

**An agent exists in one place.** Rejected as a definition. A coordinator with
workers, a replacement that starts before the old one stops, and an agent signed
in from two machines would each become two agents or an invalid one.

**A "fingerprint" for an agent.** Rejected. The word names a digest of a key,
and a key is a credential. It rotates while the agent stays the same.

**Two kinds of agent.** Rejected, as in ADR 0075 §1. An agent that is given an
identity is the same agent.

**Let the document decide.** Rejected. An author could then claim an identity by
writing it.

## Consequences

- Agent v2 gains one optional field. Every valid document stays valid and keeps
  its meaning.
- A platform that derives acts-as from facts alone has to read the request too:
  until it does, a document that asks for `SPONSOR` is not honoured.
- The terms agent, identity and acts as are reworded, and instance is added.
