# ADR 0064: A workload may mount a directory pinned by digest

- **Status:** Accepted
- **Date:** 2026-11-30
- **Extends:** [ADR 0040](0040-source-and-build-recipe.md) §2, an archive named by the digest of its bytes
- **Extends:** [ADR 0040](0040-source-and-build-recipe.md) §6, the `sources` stage pins content
- **Relies on:** [ADR 0050](0050-entrypoint-config-files-and-mixed-case-environment-names.md) §2, files

## Context

A workload's content comes from its source. An `image` runs as it was built,
and a `git` or `upload` source runs only once a build recipe has turned it into
an image ([ADR 0040](0040-source-and-build-recipe.md)). Content that needs no
build, such as static web pages a stock web server serves or a script a stock
interpreter runs, still has to go through one: built into an image, or uploaded
and built with a recipe. Each change to it is another build. `files`
([ADR 0050](0050-entrypoint-config-files-and-mixed-case-environment-names.md)
§2) places named content into the container, but at most 32 entries of one
string each, from a literal or an input: configuration, not a tree.

The platform is adding hosted source trees that an agent or a member edits path
by path and seals into snapshots, each identified by the SHA-256 of a
deterministic tar archive: the meaning `upload.digest` already has. A document
needs a way to run such a snapshot in an image that already exists, with no
build, and that way must not name anything only one platform holds, so that the
document stays portable.

## Decision

### 1. `workload.directories`

`workload.directories` is optional on a `SERVICE`, `WORKER` or `JOB`, beside
any source. It maps a name, in core's DNS-label grammar, to a tree the platform
mounts read-only into the container:

```yaml
workload:
  source: { image: caddy:2.10.2-alpine }
  directories:
    pages:
      path: /srv/app
      archive: { digest: "sha256:…" }
  command: [caddy, file-server, --root, /srv/app, --listen, ":8080"]
```

`COMP-DIR-001`, structural: at most 8 directories; `path` REQUIRED, beginning
with `/`, at most 512 characters; `archive` REQUIRED, and `archive.digest`
REQUIRED, `^sha256:[0-9a-f]{64}$`. A missing field is `ERR_MISSING_FIELD` at
the object that lacks it; any other breach is `ERR_INVALID_VALUE` at the field,
or at `directories` for a ninth entry.

The archive is the one an upload source names (`COMP-SRC-005`): a POSIX tar, in
the ustar or pax format, optionally gzip-compressed, and the digest is of its
bytes, compressed or not. A digest is a pin. The document names the content it
runs, never a platform's name for where that content is kept. `archive` is an
object so that a later minor can describe the archive further without a new
field beside it.

A directory is not a source. `source` still says where the image comes from,
and `COMP-SRC-001` and `COMP-BUILD-001` do not change: a directory needs no
`build`, and a `git` or `upload` source beside one still needs its own.

### 2. Paths

`COMP-DIR-002`, semantic: `path` is canonical, as a volume's `mountPath` is,
and is not `/`. It does not equal, contain or lie under a volume's
`mountPath`, a file's `path` or another directory's `path`. A breach is
`ERR_INVALID_MOUNT`, the code `COMP-VOL-001` and `COMP-FILE-003` already use,
at the later of the two paths in the order volumes, directories, files, each in
document order. `COMP-FILE-003`'s order sentence names directories accordingly.

A file may sit under a volume's mount, but nothing sits inside a directory and
a directory never sits inside a volume. What the workload reads under a
directory's path is therefore exactly its archive, which is what the digest
promises. Permitting an overlap later is a relaxation, so a minor release can
add it once its precedence is defined.

`COMP-DIR-003`, structural: `path` avoids the paths `COMP-FILE-005` reserves,
`/proc`, `/sys`, `/dev` and below them, and `/etc/hosts`, `/etc/hostname` and
`/etc/resolv.conf`, for the reason given there. `ERR_INVALID_VALUE` at `path`.

### 3. What the platform does

`COMP-DIR-004`, platform obligation: the platform mounts at `path` the content
of the archive whose bytes have that digest, extracted with the archive root at
`path` under `COMP-SRC-007`'s rules for an upload. It mounts it read-only,
before the process starts, at every start, as an overlay that hides what the
image holds there, and never writes it into a volume's data. A missing parent
directory is created owned by `root` with mode `0755`, as for a file. A
workload whose archive the platform does not hold, or that extraction rejects,
does not start.

Nothing is installed when the workload starts. What it runs needs only its
image and its directories, so a dependency is in the image or vendored into the
archive.

### 4. The `sources` stage holds each directory's archive

Blueprint `BP-RESOLVE-001`'s `sources` stage requires the platform to hold,
for every directory of every running node, an archive whose SHA-256 is its
`archive.digest` and that extracts under `COMP-SRC-007`, exactly as it does for
an upload. An archive not yet held leaves resolution INCOMPLETE; one whose
bytes have another digest, or that extraction rejects, is
`ERR_INVALID_RESOLUTION_CONTEXT` at `/spec/nodes/<node>/componentRef`, with a
related location at the component's `/spec/workload/directories/<name>`.

The resolution record gains no field. It pins each node's component artifact
digest, and the component pins each directory's digest, so a record that pins
the component pins its directories. A replay of the record reads them from the
component.

The fixture format's `sources` context gains `directories`, a map from a
directory's name to the verified digest of the archive the platform holds. A
name the component does not declare, or a digest that disagrees, is
`ERR_INVALID_RESOLUTION_CONTEXT` at stage `sources`.

### 5. What this adds nothing for

Stopping an idle deployment and admitting someone from outside the
organization to see one are platform settings of a deployment. They add no
field, because a document does not choose principals
([ADR 0034](0034-access-and-viewer-identity-are-part-of-exposure.md) §4).

## Alternatives considered

**A fourth source kind.** A `source.directory` would leave the workload with
no image: a directory is content to mount, not something to run. It would also
change `COMP-SRC-001`'s exactly-one rule, and rule out a built image that
serves a mounted tree.

**Naming the platform's snapshot.** An identifier that only Musher resolves
makes the document deployable on Musher alone. The digest says the same thing
about the content and resolves anywhere the archive is held.

**Writing the tree into a volume.** A volume is persistent and writable. A tree
written into it at every start would overwrite what the workload saved there,
and would outlive its removal from the document, the reason `COMP-FILE-004`
gives for files.

**An archive as `files` content.** A file's content is one string of at most
65536 characters, and a file is one path. A tree is neither.

**A writable directory.** A writable copy would no longer be the content the
digest names. A later minor can add an optional field for it.

## Consequences

Core, component and blueprint release a minor version. Core carries the new
term record in its terms registry, component the field and `COMP-DIR-001` to
`COMP-DIR-004`, and blueprint the `sources` stage's new obligation. Listing releases a patch
recorded against the new core release, as every core release requires. No
document
that validated before stops validating. A validator of an earlier release
rejects a document that uses `directories` with `ERR_UNKNOWN_FIELD`, so a
consumer adopts this release before accepting one.

The platform pins each directory's digest, holds and verifies its archive,
extracts it under the upload rules, and mounts it read-only. A digest change
replaces the container, as a change to `files` does.
