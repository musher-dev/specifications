# Publication

How a change on `main` becomes a released, immutable pack served at
`https://specifications.musher.dev`. [Draft or released](#draft-or-released)
and [Release assets](#release-assets) are for anyone reading or consuming a
version. The rest describes the pipeline as it runs, for maintainers. The policy
it implements lives in
[Governance → Release process](governance.md#release-process), and the
reasoning behind it lives in
[ADR 0006](adr/0006-publication-from-tags.md),
[ADR 0023](adr/0023-published-bytes-are-immutable-release-assets.md) and
[ADR 0091](adr/0091-the-specifications-release-as-one-pack.md).

## From commit to release

Core and every family are released together, as one **pack**. A pack has one
version, one tag, `v<MAJOR>.<MINOR>.<PATCH>`, one GitHub Release, one archive and
one changelog. `specifications/` is the one release-please package. Each directory
in it holds one major version, the one the title of its `spec.md` declares.

<a id="family-tags"></a>**The family tags have ended.** Before the first pack, each
family and core had releases of its own, tagged `<family>/v<X.Y.Z>`. Those releases
and their addresses stay as they are, and no such tag is created again. A tool that
looks for the newest `<family>/v*` tag finds the last one ever made, so it has to
look for `v<X.Y.Z>`. The changelogs of those releases are the notes on their GitHub
Releases, and the `CHANGELOG.md` beside each `spec.md` at their tags.

```mermaid
sequenceDiagram
    participant M as main
    participant W as release.yml
    participant P as Release PR
    participant G as GitHub Releases
    participant S as The site
    M->>W: push
    W->>P: 1. open or rebuild
    W->>P: 2. record the ledger entry
    P->>M: 3. squash-merge on green
    M->>W: push
    W->>G: 3. tag the pack, create a draft
    W->>W: 4. plan every unpublished tag
    W->>G: 5 and 6. stage, attest, upload
    W->>G: 7. publish immutable
    W->>S: 8. deploy from the verified assets
```

The numbers are the steps below, which give what each one checks.

1. **Release pull request.** Every push to `main` runs `release.yml`.
   release-please authenticates as the release GitHub App and, once a releasable
   commit has changed a file under `specifications/`, opens or updates one pull
   request
   ([CONTRIBUTING → Commit messages](../.github/CONTRIBUTING.md#commit-messages)).
   It titles it `chore(release): release <X.Y.Z>` and signs it off as the App.
   The App token matters here, because a push made with `GITHUB_TOKEN` triggers no
   workflow, and a release pull request would then never report its required checks.
   Every run also rebuilds that pull request while it is open, as one commit on
   the new `main`, even when its notes are unchanged (`always-update` in
   `.github/release-please/config.json`). Any push to `main` leaves it behind, and
   no ruleset stops a branch that is behind from merging: a pack merged that way
   would carry a ledger entry for an older tree. So the run turns its
   auto-merge off first, and on again after step 2. Only the App may write
   `release-please--*` branches, so nobody else could bring it up to date. The
   rebuild drops the branch's ledger commit, and step 2 records the entry again on
   the new tree. The `release-hold` label keeps auto-merge off, so a person merges
   that release. It stops no merge by hand. release-please puts it on each release
   pull request it opens while `extra-label` in the same file names it.
2. **Ledger entry.** Until its version is recorded, the release pull request is
   red: `task check:published` fails on a manifest version, other than `0.0.0`,
   that is neither tagged nor in `published.json`. The same `release.yml`
   run, in its `ledger` job after release-please, runs `task release:record`
   on the release branch
   ([ADR 0071](adr/0071-the-ledger-entry-is-recorded-by-the-release-workflow.md)).
   It inserts or updates the pending pack in `published.json`, then commits and
   pushes as the App, with git hooks disabled (`-c core.hooksPath=/dev/null` and
   `--no-verify`), so no hook runs while the App token is in scope. That push
   re-runs the required checks, and `task check:published` re-derives the entry
   and fails if it is stale. If the job failed, dispatch `release.yml` from `main`:
   it records the open release branch again.
3. **Tag and draft.** The release pull request squash-merges, once its required
   checks pass on the tree step 2 recorded. release-please tags the merge commit,
   and creates a **draft** GitHub Release for it. The tag is forced at merge because
   a draft would otherwise get its tag only when published. release-please reads the
   version from the merged pull request's title, and the notes from its body, between
   the two `---` lines. Never edit either by hand: a title with no version, or a body
   it cannot parse, tags nothing.
4. **Plan.** `task release:plan` lists every tag the ledger records that has no
   published release, whichever run tagged it.
5. **Stage.** The `artifacts` job refuses to continue unless immutable
   releases are enabled on the repository. It checks out the tag and applies the
   **tag guard**: on a push, the tag's commit must be an ancestor of the pushed commit
   (`GITHUB_SHA`), because a later push may pick up the release an earlier merge
   tagged; on a dispatch, it must be an ancestor of `origin/main`. Either way the
   tag must be on the default branch. The job installs the Bun version named in
   the tag's own `tools/.bun-version`, and runs
   `task release:stage TAG=<tag>` on the tag's own tooling, which:
   - requires the tag's ledger entry to equal the entry in the default branch's
     ledger, read at `origin/main`, or at `BASE_LEDGER_REF` when that is set;
   - reads core and every family again at the tag, and requires each one's tree,
     major, `applies` and `changedIn` to be the recorded ones;
   - rebuilds each family's pinned bundle and requires its SHA-256 to equal
     `bundleSha256`;
   - stages the assets into `dist/release/`.
6. **Attest and upload.** Every staged file gets a SLSA provenance attestation
   and is uploaded to the draft, `SHA256SUMS` last.
7. **Publish immutable.** The `publish` job publishes nothing unless the draft holds
   the files a pack ships, with the digests its `SHA256SUMS` names. It marks a pack as
   the latest release, and never a family's older one. It then reads the release
   back and requires `immutable: true` and the assets the draft held. From here on,
   neither the tag nor the assets can change. The run's summary says how long after
   the merge the pack was out.
8. **Deploy.** The last job of `release.yml` calls `deploy.yml`, which runs, in
   order, `task check:published`, `task site:fetch`, `task site:build`,
   `task site:deploy` and `task site:verify-live`. It runs on every push, after
   any pack that push released, when the run was not cancelled and the `plan`,
   `artifacts` and `publish` jobs each succeeded or were skipped. A failed `release-please`
   job does not block it: nothing partial exists when release-please fails, so
   `main` still deploys, and the failure is reported red on its own job. Both
   `release.yml` and `deploy.yml` refuse a manual dispatch from any ref other
   than `refs/heads/main`.

<a id="a-new-major"></a>**A new major follows the version before it.** It replaces
the current major in the family's directory. The commit that changes the title of
`spec.md` to `version 3` is marked breaking, with `!` or a `BREAKING CHANGE:` footer,
and release-please then proposes a new major of the pack. The two rise together, and
recording and `task check:published` refuse one without the other. They need not be
the same number: a pack `3.0.0` may hold agent v3 beside component v2, and nothing
may read a family's major from a pack's version. A new major of core comes with a new
major of every family, in the same pack.

**A new family is in the first pack after it merges**, and needs no configuration of
its own in release-please. Its first `feat` commit makes that pack a minor one.

`specifications` reads `0.0.0` in `.github/release-please/manifest.json` until the
first pack, and every tool reads that value as "never released". release-please then
proposes `initial-version` from `.github/release-please/config.json`, whatever bump
the commits imply, with the notes of every commit since `bootstrap-sha`. From the
second pack on it bumps from the version in the manifest, and reads neither.
The conventions require `bump-minor-pre-major` and `bump-patch-for-minor-pre-major`
beside a `0.0.0` (REL-08). They never change the bump of a released major.

### <a id="release-assets"></a>Release assets

| Release | Assets |
|---|---|
| A pack, `v<X.Y.Z>` | `specifications-pack-v<X.Y.Z>.tar.gz`, one `<family>.schema.json` for each [family](../specifications/README.md#families), `SHA256SUMS` |
| A family before the first pack, `<family>/v<X.Y.Z>` | `<family>.schema.json`, `<family>-v<X.Y.Z>.tar.gz`, `SHA256SUMS` |
| Core before the first pack, `core/v<X.Y.Z>` | `core-v<X.Y.Z>.tar.gz`, `SHA256SUMS` |

`<family>.schema.json` is the pinned bundle, carrying the exact-version `$id`.
It holds the same bytes the site serves at the pinned URL. `SHA256SUMS` lists
the other assets in `sha256sum` format, and one provenance attestation covers
every file it lists.

A pack's archive holds this at its root:

```
release.json          the conventions' release record
specification.json    what is in the pack, and what changed
conformance.md        the fixture format every corpus follows
core/                 spec.md, conformance/, registry/, interfaces/
families/<family>/    spec.md, <family>.schema.json, examples/, conformance/, registry/,
                      and interfaces/ or protocols/ where it has them
LICENSE, NOTICE
```

Nothing is in it twice: what a family applies is beside it.

- `specification.json` names the tag and the commit, and holds the pack's
  [ledger entry](#the-ledger).
- `release.json` is the
  [engineering conventions' release record](https://github.com/musher-dev/engineering-conventions/blob/v0.9.3/engineering-conventions/definitions/conventions/interfaces/publishing-interfaces.md#the-release-record):
  the repository, the output, `pack`, the version, tag and commit, and each interface
  the pack delivers with the SHA-256 of each of its files. `.repo/outputs.toml`
  declares them: a family's schema, prose and registry (`<family>-schema`,
  `<family>-prose`, `<family>-registry`), core's prose and registries, component's
  protocol records and each interface schema. A repository that vendors files from
  the archive keeps this record unchanged, and checks its copy against it offline.

Staging makes each relative link in a `spec.md` and in the fixture format a full URL:
the site's page for a specification, in the same pack, and otherwise the file on
GitHub at the pack's tag
([ADR 0089](adr/0089-a-version-belongs-to-what-is-published.md) §1). Archives are
deterministic: fixed tar ordering, owner and mtime, and `gzip -n`.

An archive from before the first pack unpacks into one directory,
`<family>-v<MAJOR>/`, and carries a copy of each specification the family applies,
taken from that specification's own release. The oldest ones differ in three ways:
those from before
[ADR 0037](adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md) have no
`SHA256SUMS`, one attestation for each asset, and `specification.json`'s content as
`release.json`; those from before 2.1.0 have no `registry/`
([ADR 0043](adr/0043-registries-are-released-data-interfaces.md)); and those from
before ADR 0089 carry their links as this repository wrote them.

How to check an asset's digest and provenance is in
[SECURITY.md → Verifying a release](../.github/SECURITY.md#verifying-a-release).

Every check builds bundles in memory. `task bundle` writes them to `dist/` only
for reading, vendoring and editor bindings. CI also uploads `dist/` as a build
artifact, and writes the bundle diff against the base commit to the job summary.

## <a id="draft-or-released"></a>Draft or released

A pack is **released** when all three of these hold:

- the tag `v<X.Y.Z>` exists;
- `published.json` has an entry for it;
- a published, immutable GitHub Release for that tag carries assets that match
  the entry.

The same holds for a release from before the first pack, under its own tag,
`<family>/v<X.Y.Z>`. Anything else is a draft. `spec.md` on `main` is the draft of
the next pack, and it may change until that pack is tagged.

To see what is released, read `published.json` or the site's index pages, which
list every release of each family. `changedIn` in a pack's entry says which pack last
changed a family's own files.

To read the prose of a released version rather than the draft, use any of:

- the rendered page,
  `https://specifications.musher.dev/reference/releases/v<X.Y.Z>/<name>/spec/`, where
  `<name>` is `core` or a family;
- `spec.md` inside the release archive;
- git: `git show v<X.Y.Z>:<path>/spec.md`, where `<path>` is the one the ledger
  gives.

For a release from before the first pack, the page is
`/reference/<name>/v<X.Y.Z>/spec/` and the tag is `<name>/v<X.Y.Z>`. Take its
`<path>` from the ledger too, because a family's directory has moved twice
([ADR 0089 §2](adr/0089-a-version-belongs-to-what-is-published.md),
[ADR 0091 §5](adr/0091-the-specifications-release-as-one-pack.md)).

The alias `/<family>/v<N>/<family>.schema.json` serves the newest release of
that major, a pack or older, with its `$id` restamped to the alias URL. Before a
major's first release, the alias is built from `main`, so it moves with every push.

## <a id="retired-majors"></a>Retired majors

A **retired major** is a major that is recorded and tagged but is not the one
`spec.md` declares on `main`. Today that is v1 of core, component, blueprint and listing, which v2
replaced ([ADR 0038 §17](adr/0038-v2-one-vocabulary-and-v1-retires.md)). Agent,
desk, project, computer-template and model started at v2 and never had a v1.
`RETIRED_MAJORS` in `tools/src/lib/layout.ts` lists the retired majors, and
adding one needs an accepted ADR.

- **Its released bytes keep serving.** Its tags, immutable GitHub Releases and
  ledger entries never change. The site lists releases from the ledger, so every
  pinned v1 URL, such as `/component/v1.6.1/component.schema.json`, keeps
  serving its verified release asset, and the v1 alias keeps serving the newest
  v1 release. Its reference pages are built from its tags. Nothing builds a
  retired major from `main`.
- **It is history, not a candidate.** `task check:compat` does not replay it
  against the working tree. `task check:published` and
  `task site:fetch` verify each of its releases from its tag, under the ledger's
  `path`, exactly as they verify any tagged entry. A tagged major that is neither
  declared in the working tree nor listed as retired fails `task check:compat`,
  rather than being skipped.
- **It takes no further release.** The new major takes its place in the family's
  directory. Correcting it would need it back on
  `main`, which is a decision for a new ADR.

`catalog.json` names every major an editor may bind, retired ones included,
and points its `url` at the newest released major, which has been v2 since
`2.0.0` was tagged.

## What the site serves

`task site:build` assembles `site/`, and `task site:deploy` uploads it to the
Cloudflare Pages project behind `specifications.musher.dev`.

| Path | Source |
|---|---|
| `/releases/v<X.Y.Z>/<family>/<family>.schema.json` | One pack's schema for the family: the verified release asset, byte for byte |
| `/releases/v<X.Y.Z>/<name>/<file>` | An interface schema of `<name>`, core or a family, from that pack's archive, byte for byte |
| `/<family>/v<X.Y.Z>/<family>.schema.json`, `/<name>/v<X.Y.Z>/<file>` | The same two, for each release from before the first pack |
| Each exact address above, with `.sha256` after it | `sha256sum`-format sidecar, computed from the verified bytes |
| `/<family>/v<N>/<family>.schema.json` | The newest release in which the family is at major `N`, `$id` restamped; the working tree before there is one |
| `/<name>/v<N>/<file>` | An interface schema from the newest release that carries it, byte for byte. This is its `$id` |
| `/<family>/versions.json` | Every release of the family, or of core, each with its full address, and its interface schemas |
| `/catalog.json` | Editor discovery catalog, naming each family's alias URL and each interface schema's `$id` |
| `/published.json` | The ledger |
| `/index.html`, `/<family>/index.html`, `/404.html` | Generated index pages |
| `/sitemap.xml` | Every generated page but `/404.html`, absolute, with no `lastmod` |
| `/robots.txt` | Allows every path and names the sitemap |
| `/llms.txt` | Each family's specification, field reference and alias schema, in the [llms.txt](https://llmstxt.org/) format |
| `/reference/…` | Generated field reference and rendered prose, per served version |

Pinned bytes come only from what `task site:fetch` verified into
`.cache/releases/`, and a missing entry fails the build. The ledger has no hash of
an archive, so an interface schema is verified against the archive's digest on
GitHub and against the `tree` the ledger records. An archive from before the first
pack also carries copies of the interface schemas of what its family applies. The site
ignores those copies, and serves each schema from its own family's release. Releases
are listed from the ledger, not from the working tree, so a family version removed from
`main` keeps serving what it published. A released version's reference page is
built from its verified bundle, with prose and examples read at its tag under
the ledger's `path`.

**The draft window.** release-please tags a merge commit before the release job
publishes its release, so for a few minutes a tagged entry has no published
release. CI's `Site / Build` sets `ALLOW_PENDING_RELEASES=1`: there, such an entry
is a warning, and its release is left out of the site CI builds. The deploy sets
no such variable, and fails on it.

**Core publishes no document schema**, so on the site it has index and reference
pages and its interface schemas, but no bundle. The `versions.json` it has names
only interface schemas.

**The site does not serve the registries**, which are each family's `registry/` and
component's `protocols/`. They ship in the release archives, and a consumer reads
them from there
([ADR 0043](adr/0043-registries-are-released-data-interfaces.md) §9).

Everything under `/reference/` and every index page is informative, and is
regenerated on every deploy. No release archive carries the HTML.

## <a id="cache-policy"></a>Cache policy

`site.ts` generates `_headers` from the same enumeration that writes the tree,
so a path's cache policy cannot drift from the path itself.

| Path | Header |
|---|---|
| Every path | `Access-Control-Allow-Origin: *`, `X-Content-Type-Options: nosniff` |
| `*.schema.json`, and `/<name>/v<N>*/<file>` and `/releases/*/<name>/<file>` for each interface schema | `Content-Type: application/schema+json; charset=utf-8` |
| `*.sha256` | `Content-Type: text/plain; charset=utf-8` |
| `/releases/*`, which is every pack, and `/<family>/v<N>.*`, every earlier release of a major | `Cache-Control: public, max-age=31536000, immutable` |
| Alias bundles, interface schemas at their `$id`, `versions.json`, `catalog.json`, `published.json` | `Cache-Control: public, max-age=300, must-revalidate` |
| Index pages, `/reference/`, `sitemap.xml`, `robots.txt`, `llms.txt` | No rule. Pages serves `Cache-Control: public, max-age=0, must-revalidate` |

Open CORS means a browser-based validator can fetch a schema directly, and an
alias is revalidated within five minutes of a release. Cloudflare Pages applies
every matching rule and comma-joins duplicate header names, so no two rules may
set the same header on one path. The build fails if two do, and it also fails at
ninety rules, below Pages' limit of one hundred.

The reasoning is in [ADR 0012 §2](adr/0012-cloudflare-pages-publication.md) and
[ADR 0017 §4](adr/0017-generated-field-reference.md).

## The ledger

`published.json` at the repository root records every version ever released. A pack
is in `packs`, and says for core and for each family what is in it and what changed.
Each release from before the first pack is in `releases`, which gets no new entry.

```json
{
  "version": 3,
  "packs": {
    "v<X.Y.Z>": {
      "component": {
        "applies": { "core": "v2" },
        "bundleSha256": "<sha256 of the bytes served at the pinned URL>",
        "changedIn": "<X.Y.Z>",
        "major": "v2",
        "path": "specifications/families/component",
        "tree": "<git tree id of path at the tagged commit>"
      }
    }
  },
  "releases": {
    "component/v1.0.0": {
      "bundleSha256": "<sha256>",
      "path": "specifications/component",
      "requires": { "core": "1.0.0" },
      "tree": "<git tree id>"
    }
  }
}
```

| Field | Meaning |
|---|---|
| key | The release tag. Keys are sorted, and the file is canonical JSON. |
| `path` | The directory at that release. A release is read through this field, which is how it survives a later layout change. |
| `tree` | Git's tree id for `path` at the tagged commit. It covers prose, sources, examples and corpus in one value. |
| `bundleSha256` | SHA-256 of the pinned bundle, which is also the release asset. `null` for core, which has no document schema. |
| `major` | In a pack: the major the title of `spec.md` declares. |
| `applies` | In a pack: the specifications this one applies, each with its major, from the table in its §2. No exact version is pinned, because all of them are in the one pack. |
| `changedIn` | In a pack: the version of the last pack that changed a released file in this directory. In the first pack it is that pack for all of them. It does not follow what the family applies, so a reader who asks whether a family means the same as before takes the newest `changedIn` among the family and what it applies ([ADR 0091 §3](adr/0091-the-specifications-release-as-one-pack.md)). |
| `requires` | In `releases`: the exact versions of the families that release was built against. Core has none. |

The file is version 3 from the first pack on. At the tags before it the file is
version 2 and has no `packs`.

**The ledger is append-only.** An entry is *pending* until its tag exists, and
*tagged* after that. `task release:record` inserts or updates the pending pack
on the release pull request. Nobody edits the file by hand, which is a convention
rather than a check. `task check:ledger` compares the file against the pull
request's base commit and fails if any entry the base holds was edited or
removed, pending entries included.

A pending entry reaches `main` when its release pull request merges, and from
then on it is as fixed as a tagged one. release-please tags that merge commit in
the same run, so the entry normally becomes tagged at once. If no tag is
created, the entry stays pending on `main`: `task check:published` keeps
rebuilding it against `HEAD`, and fails once a later commit changes a directory it
names.

The checks that read the ledger:

- **`task check:published`** runs offline, against git.
  - A tagged pack is read again from its tag: each specification's path, tree and
    major, what it applies, and `changedIn` against the pack before. The tag's own
    `published.json` must hold the same entry.
  - A pending pack is read from `HEAD` in the same way, and its bundles are rebuilt.
  - A pack's version must be above every version before it, and its major must rise
    exactly when that of a specification in it does.
  - An entry in `releases` is held to its tag's tree and to the tag's own
    `published.json`, and what it `requires` must be its tag's ancestor. One with no
    tag fails, because no family's release is pending any more.
  - A manifest version other than `0.0.0` that is neither tagged nor recorded
    fails.
  - A tag with no entry fails.
  - A shallow clone holding entries but no tags fails, rather than reporting
    nothing to check.
- **`task check:ledger`** is the append-only check above. It runs in CI's
  `Site / Build`, on pull requests only.
- **`task check:published:online`** runs the online half of `task site:fetch`
  without writing the cache. For each tagged entry, the GitHub Release must be
  published and immutable, carry its conventional assets, and have a bundle
  `digest` equal to `sha256:<bundleSha256>`, and the downloaded bytes must hash
  to that value. Where the release carries interface schemas, its archive must
  hash to its own `digest` and hold them as `tree` does. A published release with
  no ledger entry also fails.
- **`task site:verify-live`** fetches every pinned URL and alias from the origin
  after a deploy, and compares hashes. That includes the `$id` of every interface
  schema a release has published, so one that does not resolve fails the deploy.

A tagged release is never rebuilt by newer tooling. Its tree is checked in git,
and its bytes are checked on GitHub.

<a id="the-dependency-gate"></a>

## What pins the specifications to each other

A pack waits for no other release. Core and every family are in one commit, so the
pack is what pins them to each other
([ADR 0091 §9](adr/0091-the-specifications-release-as-one-pack.md)).

Before the first pack, each family was released by itself, and its entry records the
exact versions it was built against in `requires`. `task check:published` holds that
record to git. The gates that decided those releases are in the tooling of their own
tags, which a recovery uses to stage one again.

<a id="core-release-alignment"></a>**One pack holds one core.** Two families of the
same pack always apply the same core. Before the first pack, a consumer that held two
families had to check that they were built against the same core release, which
`requires.core` names.

## When a release is wrong

A release is never overwritten. Its tag cannot be moved or deleted, its assets
cannot change, and its ledger entry cannot be edited. Correct it forward: fix the
defect on `main` with a `fix` commit whose subject names it, and release the
patch through the normal flow. The pack's changelog then says what was wrong
and which version corrects it.

Nothing marks the flawed version itself, and there is no `withdrawn` state, so
it keeps serving
([ADR 0023](adr/0023-published-bytes-are-immutable-release-assets.md),
follow-up 1).

## Recovery

If `release.yml` fails after the tag exists but before the release is
published, the version is tagged but not released. Every deploy then fails at
`task site:fetch`, because deploying without the release would drop a pinned
path. The next push to `main` finishes it. To finish it at once, re-run the failed
jobs, or dispatch the release workflow from `main`:

```sh
gh workflow run release.yml --repo musher-dev/specifications --ref main
```

A dispatched run skips release-please, finishes every release that is not
published, and does only what is undone:

- recreates a missing draft;
- replaces any draft asset whose bytes differ;
- with `-f tag=<tag>`, verifies that release again when it is already published,
  without changing it.

It checks out the tag and uses the tag's tooling and Bun version, so a dispatch
from a newer `main` still builds what the tag describes. The tag guard requires
the tag to be an ancestor of `origin/main`. Re-running it is safe.

If a release pull request merges and nothing is tagged, release-please could not
read the version from its title, or the notes from its body, and says so in its log.
Restore both to release-please's form: the title `chore(release): release <X.Y.Z>`,
and a body with the notes from the merged `specifications/CHANGELOG.md` between two
`---` lines. Then re-run that push's release workflow with `gh run rerun <run-id>`.
If a later run opened a pull request for the version after it, close that one.

If a release pull request merges and no workflow runs at all for its merge
commit, GitHub dropped the push event, and there is no run to re-run. A
dispatch cannot help either, because it only finishes a tag that exists. The
merged pull request still carries the `autorelease: pending` label, and
release-please tags every such pull request at its own merge commit on the next
push to `main`. Merge any ready pull request, and that push's run tags and
publishes the missed pack.

## Prerequisites before the first tag

These live outside the repository. Each was in place for the first releases on
2026-09-18, except the redirect in step 7, which came later. They matter again
only if the pipeline moves to another repository or host. Each must be in place
before anything is tagged:

1. **Enable immutable releases** on the repository. The release job refuses to
   run without them, because enabling them later protects no release already
   published.
2. **Disable GitHub Pages** on the repository. The origin is Cloudflare Pages,
   and a stale Pages site must not answer for the same content.
3. **Keep the squash-merge settings.** `main` accepts squash merges only, and
   two repository settings decide what the squash commit says. Both are
   desired state in musher-dev/.github-private. Check both
   with
   `gh api repos/musher-dev/specifications --jq '{squash_merge_commit_title, squash_merge_commit_message}'`.
   - `squash_merge_commit_title` must be `PR_TITLE`. `task check:title`
     validates the pull request title, and release-please reads the merged subject,
     so the two must be the same string. Under the default,
     a single-commit pull request lands that commit's subject instead.
   - `squash_merge_commit_message` must be `COMMIT_MESSAGES`. The squash body
     is then the branch's own commit messages, the text the `commit-msg` hook
     and `Commits / Sign-off` read, and its trailer block is the end of the branch's last
     commit. That is where a `BREAKING CHANGE:` or `Release-As:` footer has to
     sit to count. `PR_BODY` would land the pull request description, which no
     check reads, and `BLANK` would drop every footer.
4. **Create the release GitHub App.** Grant it Contents read and write, Pull
   requests read and write, and Administration read, which the release job uses
   to confirm immutable releases are enabled before it publishes. GitHub adds
   Metadata read to every App. Install it on this repository, then record its
   client ID, shown on the App's settings page, as the repository variable
   `RELEASE_APP_CLIENT_ID`, and its private key as the repository secret
   `RELEASE_APP_PRIVATE_KEY`. The numeric App ID is not what the token action
   reads. This App is `musher-release`. musher-dev/infra owns it, installs it on
   this repository alone, and delivers and rotates both values
   ([infra#588](https://github.com/musher-dev/infra/issues/588)).
5. **Set the release sign-off.** The `signoff` in
   `.github/release-please/config.json` names the App's bot user:

   ```
   musher-release[bot] <330958847+musher-release[bot]@users.noreply.github.com>
   ```

   The number is the bot user id, which
   `gh api 'users/musher-release[bot]' --jq .id` prints. Before release-please runs, the
   release job compares the value on the default branch with the App's commit
   author, and it refuses to continue until they match, because every release
   pull request would otherwise fail `Commits / Sign-off`.
6. **Serve `specifications.musher.dev` from Cloudflare Pages.** Attach the
   custom domain to the Pages project `task site:deploy` names. Store a token
   scoped to that one project as `CLOUDFLARE_API_TOKEN`, and the account as
   `CLOUDFLARE_ACCOUNT_ID`.
7. **Redirect the old host.** `schemas.musher.dev` is retired, and answers with a
   `301` to the same path on `specifications.musher.dev`. No published `$id`
   names the old host, so nothing here depends on the redirect lasting.
8. **Confirm the organization's `release-tags` ruleset** covers
   `refs/tags/v*`, and the older `refs/tags/<family>/**`. It is desired state in
   musher-dev/.github-private.
9. **Rehearse** the whole flow in a scratch repository.
