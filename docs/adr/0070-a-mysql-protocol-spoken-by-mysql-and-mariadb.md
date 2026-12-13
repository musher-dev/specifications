# ADR 0070: A MySQL protocol, spoken by MySQL and MariaDB

- **Status:** Accepted
- **Date:** 2026-12-12
- **Relies on:** [ADR 0045](0045-connection-protocols-are-a-registry.md) §7, a new member meaning needs a decision
- **Relies on:** [ADR 0030](0030-atomic-named-connections.md) §4, protocol names identify client contracts
- **Relies on:** [ADR 0059](0059-an-embeddings-protocol-and-connections-a-node-provides.md) §2, provided connections

## Context

The `DATABASE` category holds one protocol, `POSTGRES`. A component that runs
MySQL or MariaDB cannot declare the connection it serves in
`providedConnections`, and an `EXTERNAL` component cannot stand for one,
because no protocol names the contract their clients speak
([#302](https://github.com/musher-dev/specifications/issues/302)). A blueprint
wires the host, user and password of such a database by hand, one output at a
time, and nothing that reads the protocol registry can tell the component is a
database.

MySQL and MariaDB speak one client/server protocol. MariaDB began as a fork of
MySQL and kept its wire protocol: a client connects to either with the same
handshake, the same negotiation of an authentication plugin and the same TLS
upgrade, and the capability flags of that handshake settle which extensions
the two sides use. Clients reach both with the same connection URL,
`mysql://`.

Adding a protocol that follows its category's conventions needs only a record
([ADR 0045](0045-connection-protocols-are-a-registry.md) §7). This one needs
a decision because two of its members have a meaning component §6.4 does not
yet state: the values its TLS member takes, and how its derived `url`
composes.

## Decision

### 1. `MYSQL` joins, in category `DATABASE`

`MYSQL` is the MySQL client/server protocol, as MySQL and MariaDB both speak
it. It names the contract, not a vendor: a MariaDB server and any other server
that speaks the protocol are selected under `MYSQL`
([ADR 0030](0030-atomic-named-connections.md) §4). Its members are those of
`POSTGRES`, with the same roles, presence and sensitivity, and the same value
constraints except for the values `sslMode` takes (§2):

| Member | Role | Type | Presence |
|---|---|---|---|
| `host` | parameter | string | required |
| `port` | parameter | integer | required |
| `database` | parameter | string | required |
| `username` | parameter | string | required |
| `password` | credential, sensitive | string | required |
| `sslMode` | parameter | string | required |
| `url` | derived, sensitive | string | derived |

It follows the `DATABASE` conventions, a `password` credential and no
locator. It takes no capabilities. `port` has no default, as `POSTGRES`'s has
none: 3306 is the usual port, and a connection still states it.

### 2. `sslMode` takes MySQL's `ssl-mode` values

TLS is fixed by members and never left to a client default (component §6.4).
The `MYSQL` `sslMode` is one of the values of MySQL's `ssl-mode` client
option, spelled as MySQL spells them: `DISABLED`, `PREFERRED`, `REQUIRED`,
`VERIFY_CA` and `VERIFY_IDENTITY`. Each means what MySQL's documentation says
it means. A client that has no `ssl-mode` option, as some of MariaDB's do not,
applies the same policy through its own settings, as MariaDB's shell maps each
value onto its connector's.

The values are not PostgreSQL's. The two sets differ in more than spelling:
PostgreSQL's `allow` tries a connection without TLS first, and MySQL has no
such mode. A `POSTGRES` view with a MySQL value, or a `MYSQL` view with a
PostgreSQL one, is malformed evidence, as any value outside a member's schema
is.

### 3. The derived `url` follows MySQL's URI-like connection string

Resolution composes the `MYSQL` `url` as it composes the `POSTGRES` one, with
MySQL's scheme and TLS attribute:
`mysql://`, `username`, `:`, `password`, `@`, the host and port, `/` and
`database`, then `?ssl-mode=` and `sslMode`. `username`, `password` and
`database` are percent-encoded exactly as for `POSTGRES`, every byte outside
RFC 3986's unreserved characters, and an IPv6 host is bracketed. So
`username` `app`, `password` `p@ss`, `host` `db.example`, `port` 3306,
`database` `app` and `sslMode` `VERIFY_IDENTITY` compose
`mysql://app:p%40ss@db.example:3306/app?ssl-mode=VERIFY_IDENTITY`.

This is the URI-like connection string MySQL documents for its clients and
connectors. Its `ssl-mode` attribute carries the TLS mode, so a client that
reads only the `url` still uses TLS as the members fix it.

### 4. Everything here is a relaxation

An input or a provided connection naming `MYSQL` was rejected before, with
`ERR_INVALID_VALUE` at its `protocol`. No released member, protocol or
category changes. Component and blueprint release this in a minor version, and
core releases the term records that name the protocol and its values.

## Consequences

- Component §6.4 states the `MYSQL` `sslMode` values and its `url`
  composition; blueprint §5.3 names `MYSQL` where it lists the protocols whose
  `url` resolution composes, and the `sslMode` values a view may carry. The
  member table, the schema enums and the connection-evidence schema are
  generated from the new record.
- A MySQL or MariaDB `SERVICE` can declare the connection it serves in
  `providedConnections`, and a blueprint binds it with `{ node, connection }`,
  as for any other protocol
  ([ADR 0059](0059-an-embeddings-protocol-and-connections-a-node-provides.md)).
- platform-api adds the protocol, lets an organization configure a `MYSQL`
  connection, and composes its `url`. Anything that enumerates protocols or
  `sslMode` values from the records needs no other change.

## Alternatives considered

**A `tls` boolean, as `REDIS` has.** One member, the same for both servers.
Rejected because it leaves certificate verification to the client's default,
which is what component §6.4 forbids, and because a database connection that
must verify the server's identity could not say so.

**PostgreSQL's `sslmode` values.** One value set for the whole category.
Rejected because MySQL has no equivalent of `allow`, and a mapping between the
two sets would be this specification's invention rather than either vendor's.

**A `url` without the TLS attribute,** `mysql://user:password@host:port/database`.
More client libraries parse it without complaint. Rejected because a consumer
reading only the `url` would then use its client's default TLS mode. A client
that does not accept `ssl-mode` in a URL reads the other members instead, which
carry the same connection.

**A separate `MARIADB` protocol.** Rejected because MariaDB speaks the MySQL
protocol, and a client written for one reaches the other; two protocols would
make an organization configure the same connection twice and a component pick
a vendor it does not care about.

**A default `port` of 3306.** It would make `port` optional, unlike
`POSTGRES`'s, for no gain: every connection knows its port, and the composed
`url` writes it even when it is the usual one.
