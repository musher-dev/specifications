# Agent specification

An agent document describes one agent: a durable actor that works for an
organization, either as an extension of its sponsor or as itself. It says who
the agent is, what it is responsible for, where it sits in the organization,
where it is reached, which accounts, grants and credential slots it should have,
what it is built from and what it runs on. It carries no credential value, no person's identifier and no
state the platform provisions, grants or observes.

An agent document is an [item document](../../core/spec.md#item-directory),
`agent.yaml`, at the root of the item that holds it and its media.

## Versions

| Major | Specification | Examples | Released? |
|---|---|---|---|
| `v2` | [`spec.md`](spec.md) | [`examples/`](examples/) | Released from [`2.0.0`](https://github.com/musher-dev/specifications/releases/tag/agent%2Fv2.0.0). Every release is in [`published.json`](../../../published.json) ([how to tell](../../../docs/publication.md#draft-or-released)) |

The family starts at v2 and has no v1: documents declare `specVersion: v2`, as
every other family's do
([ADR 0065](../../../docs/adr/0065-an-agent-is-a-document-family.md) §8).

## Start here

1. [Concepts](../../../docs/concepts/agents.md), the whole picture on one page, and the
   [core specification](../../core/README.md), which this one applies
2. [§1.1 Terms](spec.md#terms) and
   [§1.2 What the document leaves to the platform](spec.md#platform-state)
3. [§2 Document envelope](spec.md#envelope), for what this family fixes and
   the families it applies
4. [§4 Profile](spec.md#profile), [§4.1 Charter](spec.md#charter),
   [§4.2 Placement](spec.md#placement) and [§4.3 Acts as](spec.md#acts-as)
5. [§6 Access](spec.md#access) and
   [§6.1 Credential slots](spec.md#credentials)
6. [§10 The agent context](spec.md#agent-context), the payload a host hands
   a harness, [§10.1 The agent briefing](spec.md#briefing), which adds where
   the agent stands, and [§15 Security considerations](spec.md#security)

An implementation implements every section of this specification and of each
specification it builds on, together with the external specifications they
cite. This one cites [BCP 47](https://www.rfc-editor.org/info/bcp47) for
`locale`, the IANA time zone database for `timezone`,
[RFC 7643](https://www.rfc-editor.org/rfc/rfc7643) for the profile's names,
[RFC 9396](https://www.rfc-editor.org/rfc/rfc9396) for the shape of a grant and
[RFC 9553](https://www.rfc-editor.org/rfc/rfc9553) for channel addressing. The
list above is where to begin, not what to implement.

## Builds on

Core v2, listing v2 (the overview Markdown profile and the media path rules)
and component v2 (the environment-variable grammar and the connection protocol
registry). The authoritative list is the "Normative dependencies" table in
[§2](spec.md#envelope).

## Requirement IDs

| Prefix | Covers | Section |
|---|---|---|
| `AGENT-PROFILE` | The display name, the expertise, and the shapes of `locale` and `timezone` | [§4](spec.md#profile) |
| `AGENT-CHARTER` | How an agent's charter and its desk's combine, and that both are handed over | [§4.1](spec.md#charter) |
| `AGENT-PLACE` | The channels the placement names | [§4.2](spec.md#placement) |
| `AGENT-ACTS` | Whom an agent asks to act as | [§4.3](spec.md#acts-as) |
| `AGENT-SELF` | Its work style, limits and voice, and how they combine with its desk | [§4.4](spec.md#individual) |
| `AGENT-ACCOUNT` | The accounts channels and credential slots name | [§5](spec.md#accounts) |
| `AGENT-ACCESS` | What a grant must state, and the credential slot it names | [§6](spec.md#access) |
| `AGENT-CRED` | Credential slot names, and that a slot holds no value | [§6.1](spec.md#credentials) |
| `AGENT-CHAN` | What an inbound or outbound channel carries, and principals | [§7](spec.md#channels) |
| `AGENT-PART` | Parts and the model part | [§8](spec.md#parts) |
| `AGENT-RUN` | What a hosted or an elsewhere agent names | [§9](spec.md#runs-on) |
| `AGENT-ALLOW` | The catalog listings an agent asks to deploy | [§9.1](spec.md#allowances) |
| `AGENT-CONTEXT` | What a host never adds to the agent context | [§10](spec.md#agent-context) |
| `AGENT-BRIEF` | What a host leaves out of a briefing, and which placement counts | [§10.1](spec.md#briefing) |
| `AGENT-SEC` | A grant is not authorization | [§15](spec.md#security) |

Every ID, the clause stating it, and the cases pinning it:
[agent/v2 in docs/traceability.md](../../../docs/traceability.md#agentv2).

## Schema

| | URL |
|---|---|
| Major-version alias | `https://specifications.musher.dev/agent/v2/agent.schema.json` |
| Exact release | `https://specifications.musher.dev/releases/v<X.Y.Z>/agent/agent.schema.json` |

Which one to use, and how to bind it, is in
[Using the schemas](../../../docs/using-schemas.md). The schema is authored in
[`schemas/`](schemas/) and built with `task bundle`. The agent
context, the agent briefing and the computer each have a schema in
[`interfaces/`](interfaces/).
