# Publication

How a change on `main` becomes a released, immutable family version served at
`https://specifications.musher.dev`. [Draft or released](#draft-or-released)
and [Release assets](#release-assets) are for anyone reading or consuming a
version. The rest describes the pipeline as it runs, for maintainers. The policy
it implements lives in
[Governance → Release process](governance.md#release-process), and the
reasoning behind it lives in
[ADR 0006](adr/0006-publication-from-tags.md) and
[ADR 0023](adr/0023-published-bytes-are-immutable-release-assets.md).

## From commit to release

Each `specifications/<family>/` directory on `main` is a release-please
package, core's included. It holds one major version, the one the title of its
`spec.md` declares. The families that changed release together as one
**set**, and each is tagged `<family>/v<MAJOR>.<MINOR>.<PATCH>`.

```mermaid
sequenceDiagram
    participant M as main
    participant W as release.yml
    participant P as Release PR
    participant G as GitHub Releases
    participant S as The site
    M->>W: push
    W->>P: 1. open or rebuild, one for the set
    W->>P: 2. record the ledger entries
    P->>M: 3. squash-merge on green
    M->>W: push
    W->>G: 3. tag each family, create drafts
    W->>W: 4. plan every unpublished tag
    par each family
        W->>G: 5 and 6. stage, attest, upload
    end
    W->>G: 7. publish immutable, dependencies first
    W->>S: 8. deploy from the verified assets
```

The numbers are the steps below, which give what each one checks.

1. **Release pull request.** Every push to `main` runs `release.yml`.
   release-please authenticates as the release GitHub App and opens or updates
   one pull request, which releases every package that has releasable commits
   ([ADR 0082](adr/0082-the-families-that-changed-release-as-one-set.md),
   [CONTRIBUTING → Commit messages](../.github/CONTRIBUTING.md#commit-messages)).
   It titles it `chore(release): release specifications from main` and signs it off
   as the App. The App token matters here, because a push made with `GITHUB_TOKEN`
   triggers no workflow, and a release pull request would then never report its
   required checks.
   Every run also rebuilds that pull request while it is open, as one commit on
   the new `main`, even when its notes are unchanged (`always-update` in
   `.github/release-please/config.json`). Any push to `main` leaves it behind, and
   no ruleset stops a branch that is behind from merging: a release merged that
   way would carry a ledger entry for an older tree. So the run turns its
   auto-merge off first, and on again after step 2. Only the App may write
   `release-please--*` branches, so nobody else could bring it up to date. The
   rebuild drops the branch's ledger commit, and step 2 records the entries again
   on the new tree. The `release-hold` label holds the whole set.
2. **Ledger entries.** Until its versions are recorded, the release pull request is
   red: `task check:published` fails on a manifest version, other than `0.0.0`,
   that is neither tagged nor in `published.json`. The same `release.yml`
   run, in its `ledger` job after release-please, runs `task release:record`
   on the release branch
   ([ADR 0071](adr/0071-the-ledger-entry-is-recorded-by-the-release-workflow.md)).
   For each manifest version that
   has no tag yet, it inserts or updates the pending entry in `published.json`,
   applying the [dependency gate](#the-dependency-gate). It then commits and pushes as the
   App, with git hooks disabled (`-c core.hooksPath=/dev/null` and
   `--no-verify`), so no hook runs while the App token is in scope. That push
   re-runs the required checks, and `task check:published` re-derives the entry
   and fails if it is stale. A release the dependency gate holds, because a
   family it needs is not in the set, is not a failure: the job records
   nothing, passes, and says in a notice which families it waits for. The
   release pull request stays red until then. If the job failed, dispatch
   `release.yml` from `main`: it records the open release branch again.
3. **Tag and draft.** The release pull request squash-merges, once its required
   checks pass on the tree step 2 recorded. release-please tags the merge commit
   once for each family in the set, and creates a **draft** GitHub Release for
   each. The tag is forced at merge because a draft would otherwise get its tag
   only when published. release-please reads the versions from the merged pull
   request's body, between its two `---` lines, so never rewrite that body by
   hand: a body it cannot parse tags nothing.
4. **Plan.** `task release:plan` lists every tag the ledger records that has no
   published release, whichever run tagged it, each after what it requires.
5. **Stage.** Each release has an `artifacts` job of its own, side by side. It
   refuses to continue unless immutable releases
   are enabled on the repository. It checks out the tag and applies the **tag
   guard**: on a push, the tag's commit must be an ancestor of the pushed commit
   (`GITHUB_SHA`), because a later push may pick up the release an earlier merge
   tagged; on a dispatch, it must be an ancestor of `origin/main`. Either way the
   tag must be on the default branch. The job installs the Bun version named in
   the tag's own `tools/.bun-version`, and runs
   `task release:stage TAG=<tag>` on the tag's own tooling, which:
   - requires the tag's ledger entry to equal the entry in the default branch's
     ledger, read at `origin/main`, or at `BASE_LEDGER_REF` when that is set;
   - requires `<tag>:<path>` to hash to the recorded `tree`;
   - requires `examples/` at the tag for a kind family;
   - runs the tagged core gate;
   - rebuilds the pinned bundle and requires its SHA-256 to equal `bundleSha256`;
   - stages the assets into `dist/release/`.
6. **Attest and upload.** Every staged file gets a SLSA provenance attestation
   and is uploaded to the draft, `SHA256SUMS` last.
7. **Publish immutable.** The `publish` job takes the releases tagged at one
   commit together. It publishes none of them unless every draft holds the files
   its family ships with the digests its `SHA256SUMS` names. It marks none as
   latest, since every family shares the repository. It then reads each release
   back and requires `immutable: true` and the assets the draft held. From here on, neither
   the tag nor the assets can change. The run's summary says how long after the
   merge the set was out.
8. **Deploy.** The last job of `release.yml` calls `deploy.yml`, which runs, in
   order, `task check:published`, `task site:fetch`, `task site:build`,
   `task site:deploy` and `task site:verify-live`. It runs on every push, after
   any release that push cut, when the run was not cancelled and the `plan`,
   `artifacts` and `publish` jobs each succeeded or were skipped. A failed `release-please`
   job does not block it: nothing partial exists when release-please fails, so
   `main` still deploys, and the failure is reported red on its own job. Both
   `release.yml` and `deploy.yml` refuse a manual dispatch from any ref other
   than `refs/heads/main`.

<a id="a-new-major"></a>**A new major follows the version before it.** It replaces
the current major in the family's directory, so its manifest key keeps the last
`2.x` version. The commit that changes the title of `spec.md` to `version 3` is
marked breaking, with `!` or a `BREAKING CHANGE:` footer, and release-please then
proposes `3.0.0`. Recording and `task check:published` refuse a version of
another major than the one the title declares, so a commit without the mark
cannot release version 3's prose as `2.x`. Do not reset the key to `0.0.0`:
release-please would then find no last release and read the family's whole
history, old `Release-As:` footers included.

**A new family starts at `0.0.0`**, the value every tool reads as "never
released", and its package in `.github/release-please/config.json` carries
`initial-version`. release-please proposes exactly that version first, whatever
bump the commit types imply (only a `Release-As:` footer overrides it). Opening
the release pull request still takes one releasable commit under the package's
directory. After the first release the manifest carries the released version, and
release-please bumps from it as usual. Each package also sets
`bump-minor-pre-major` and `bump-patch-for-minor-pre-major`, which the
engineering conventions require below `1.0.0` (REL-08); they never change the
bump of a released major.

### <a id="release-assets"></a>Release assets

| Release | Assets |
|---|---|
| Every [kind family](../specifications/README.md#kind-family) | `<family>.schema.json`, `<family>-v<X.Y.Z>.tar.gz`, `SHA256SUMS` |
| Core | `core-v<X.Y.Z>.tar.gz`, `SHA256SUMS` |

`<family>.schema.json` is the pinned bundle, carrying the exact-version `$id`.
It holds the same bytes the site serves at the pinned URL. `SHA256SUMS` lists
the other assets in `sha256sum` format, and one provenance attestation covers
every file it lists. Releases published before
[ADR 0037](adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md)
carry no `SHA256SUMS`, and each of their assets has its own attestation.

Every archive unpacks into one top-level directory, `<family>-v<MAJOR>/`, such
as `component-v2/`. A kind family archive's directory holds:

- the bundle, `spec.md`, `examples/` and `conformance/`;
- from 2.1.0, `registry/`, with the family's requirement IDs and every
  diagnostic code its documents may report, and `protocols/` for component or
  `interfaces/` for blueprint, agent and, from 2.3.0, desk
  ([ADR 0043](adr/0043-registries-are-released-data-interfaces.md));
- each transitive dependency under its family name (`core/`, `component/`),
  with specification, conformance corpus and fixture format, and examples,
  registries, interfaces and protocols where present, all read from that
  dependency's exact tag;
- each schema dependency's bundle, taken from its verified published asset,
  never rebuilt with the consuming release's tooling;
- `LICENSE` and `NOTICE`;
- `specification.json`, which names the tag, the commit and exact direct
  dependencies and the complete dependency closure, including tags, commits,
  tree identities and bundle digests;
- `release.json`, the
  [engineering conventions' release record](https://github.com/musher-dev/engineering-conventions/blob/v0.9.3/engineering-conventions/definitions/conventions/interfaces/publishing-interfaces.md#the-release-record):
  the repository, the bundle output (`<family>-release`), the version, tag and
  commit, and each interface the bundle delivers with the SHA-256 of each of
  its files: the family's schema interface (`<family>-schema`) as the bundle,
  and from 2.1.0 its registry (`<family>-registry`) as one entry per file,
  with component's protocol records (`component-protocols`) and blueprint's
  connection-evidence schema (`blueprint-connection-evidence`), agent's context,
  briefing and computer (`agent-context`, `agent-briefing`, `computer`) and desk's worklist (`desk-work`) beside it. From
  the first release after
  [ADR 0076](adr/0076-a-familys-prose-is-a-released-interface.md), its prose
  (`<family>-prose`) lists `spec.md` and each example. A
  repository that vendors the archive keeps it unchanged, and checks its copy
  against it offline.

An archive names no path under `specifications/`. Staging makes each relative link
in `spec.md` and in the fixture format a full URL: the site's page for a
specification, at the version the release was built against, and otherwise the
file on GitHub at the release's tag
([ADR 0089](adr/0089-a-version-belongs-to-what-is-published.md) §1). Releases
before that decision carry their links as this repository writes them, and their
cases cite a clause by path.

An archive cut before
[ADR 0037](adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md)
has no conventions record, and carries `specification.json`'s content as
`release.json`.

A core archive's directory holds `spec.md`, `conformance/`, `LICENSE`, `NOTICE`
and `specification.json`, naming the tag and commit. From 2.1.0 it also holds
`registry/` (requirement IDs, diagnostic codes, the ordered lists of
`vocabulary.json` and every term record as `terms.json`), `interfaces/` (the
validation result schema and, under `interfaces/registry/`, the registries'
schemas) and `release.json`, listing core's interfaces: `core-validation-result`,
`core-registry-schemas` and `core-registry`, and `core-prose` from the first
release after ADR 0076. A core archive before 2.1.0
delivers no interface and carries no conventions record. In both archives,
`conformance/` carries the fixture format,
[docs/conformance.md](conformance.md), as `conformance/README.md` beside the corpus.
Before staging, `task site:fetch` verifies dependency bundles into the cache.
The release workflow permits the current tagged draft during that fetch; staging
still refuses any missing or corrupt dependency bundle. Archives are deterministic:
fixed tar ordering, owner and mtime, and `gzip -n`.

How to check an asset's digest and provenance is in
[SECURITY.md → Verifying a release](../.github/SECURITY.md#verifying-a-release).

Every check builds bundles in memory. `task bundle` writes them to `dist/` only
for reading, vendoring and editor bindings. CI also uploads `dist/` as a build
artifact, and writes the bundle diff against the base commit to the job summary.

## <a id="draft-or-released"></a>Draft or released

A family version is **released** when all three of these hold:

- the tag `<family>/vX.Y.Z` exists;
- `published.json` has an entry for it;
- a published, immutable GitHub Release for that tag carries assets that match
  the entry.

Anything else is a draft. `spec.md` on `main` is the draft of its major's next
version, and it may change until that version is tagged.

To see what is released, read `published.json` or run
`git tag -l '<family>/*'`. The site's index pages say the same, per family.

To read the prose of a released version rather than the draft, use any of:

- the rendered page, `https://specifications.musher.dev/reference/<family>/v<X.Y.Z>/spec/`,
  built from the tag;
- `spec.md` inside the release archive;
- git: `git show <family>/v<X.Y.Z>:<path>/spec.md`, where `<path>` is the
  ledger entry's `path`. That is `specifications/<family>`, or
  `specifications/<family>/v<MAJOR>` for a release made before the major left the
  directory ([ADR 0089 §2](adr/0089-a-version-belongs-to-what-is-published.md)). It
  holds for a retired major too.

The alias `/<family>/v<N>/<family>.schema.json` serves the newest release of
that major, with its `$id` restamped to the alias URL. Before a major's first
tag, the alias is built from `main`, so it moves with every push.

## <a id="retired-majors"></a>Retired majors

A **retired major** is a major that is recorded and tagged but is not the one
`spec.md` declares on `main`. Today that is v1 of core, component, blueprint and listing, which v2
replaced ([ADR 0038 §17](adr/0038-v2-one-vocabulary-and-v1-retires.md)). Agent,
desk, project and computer-template started at v2 and never had a v1.
`RETIRED_MAJORS` in `tools/src/lib/layout.ts` lists the retired majors, and
adding one needs an accepted ADR.

- **Its released bytes keep serving.** Its tags, immutable GitHub Releases and
  ledger entries never change. The site lists releases from the ledger, so every
  pinned v1 URL, such as `/component/v1.6.1/component.schema.json`, keeps
  serving its verified release asset, and the v1 alias keeps serving the newest
  v1 release. Its reference pages are built from its tags. Nothing builds a
  retired major from `main`.
- **It is history, not a candidate.** `task check:compat` does not replay it
  against the working tree. `task check:published`, `task check:editions` and
  `task site:fetch` verify each of its releases from its tag, under the ledger's
  `path`, exactly as they verify any tagged entry. A tagged major that is neither
  declared in the working tree nor listed as retired fails `task check:compat`,
  rather than being skipped.
- **It takes no further release.** The new major takes its place in the family's
  directory and release-please package. Correcting it would need it back on
  `main`, which is a decision for a new ADR.

`catalog.json` names every major an editor may bind, retired ones included,
and points its `url` at the newest released major, which has been v2 since
`2.0.0` was tagged.

## What the site serves

`task site:build` assembles `site/`, and `task site:deploy` uploads it to the
Cloudflare Pages project behind `specifications.musher.dev`.

| Path | Source |
|---|---|
| `/<family>/v<X.Y.Z>/<family>.schema.json` | The verified release asset, byte for byte |
| `/<family>/v<X.Y.Z>/<family>.schema.json.sha256` | `sha256sum`-format sidecar, computed from the verified bytes |
| `/<family>/v<N>/<family>.schema.json` | Newest release, `$id` restamped; the working tree before the first tag |
| `/<family>/v<X.Y.Z>/<name>` | An interface schema, from that release's archive, byte for byte |
| `/<family>/v<X.Y.Z>/<name>.sha256` | `sha256sum`-format sidecar, computed from the verified bytes |
| `/<family>/v<N>/<name>` | The same schema from the newest release that carries it, byte for byte. This is its `$id` |
| `/<family>/versions.json` | Every released version of the family, with its interface schemas |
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
GitHub and against the `tree` the ledger records. A kind family's archive also
carries its dependencies' interface schemas. The site ignores those copies and
serves each schema from its own family's release. Releases are listed
from the ledger, not from the working tree, so a family version removed from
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
| `*.schema.json`, and `/<family>/v<N>*/<name>` for each interface schema | `Content-Type: application/schema+json; charset=utf-8` |
| `*.sha256` | `Content-Type: text/plain; charset=utf-8` |
| `/<family>/v<N>.*`, which is every exact version of a major | `Cache-Control: public, max-age=31536000, immutable` |
| Alias bundles, interface schemas at their `$id`, `versions.json`, `catalog.json`, `published.json` | `Cache-Control: public, max-age=300, must-revalidate` |
| Index pages, `/reference/`, `sitemap.xml`, `robots.txt`, `llms.txt` | No rule. Pages serves `Cache-Control: public, max-age=0, must-revalidate` |

Open CORS means a browser-based validator can fetch a schema directly, and an
alias is revalidated within five minutes of a release. Cloudflare Pages applies
every matching rule and comma-joins duplicate header names, so no two rules may
set the same header on one path. The build fails if two do, and it also fails at
ninety rules, below Pages' limit of one hundred. `Deprecation` and `Sunset`
headers are not generated yet
([ADR 0012](adr/0012-cloudflare-pages-publication.md), follow-up 1).

The reasoning is in [ADR 0012 §2](adr/0012-cloudflare-pages-publication.md) and
[ADR 0017 §4](adr/0017-generated-field-reference.md).

## The ledger

`published.json` at the repository root records every version ever released.

```json
{
  "version": 2,
  "releases": {
    "component/v1.0.0": {
      "bundleSha256": "<sha256 of the bytes served at the pinned URL>",
      "path": "specifications/component",
      "requires": { "core": "1.0.0" },
      "tree": "<git tree id of path at the tagged commit>"
    },
    "core/v1.0.0": { "bundleSha256": null, "path": "specifications/core", "tree": "<git tree id>" }
  }
}
```

| Field | Meaning |
|---|---|
| key | The release tag. Keys are sorted, and the file is canonical JSON. |
| `path` | The family's directory at that release. A release is read through this field, which is how it survives a later layout change. |
| `tree` | Git's tree id for `path` at the tagged commit. It covers prose, sources, examples and corpus in one value. |
| `bundleSha256` | SHA-256 of the pinned bundle, which is also the release asset. `null` exactly when the family publishes no schema, which today means core. |
| `requires` | Exact versions of the families this release was built against. Required on a kind family entry, and forbidden on core's. Each key comes from the family's normative dependencies table, and each value is the exact manifest version selected when recording. Blueprint records both core and component. The archive's `specification.json` repeats these direct pins and describes the transitive closure. |

**The ledger is append-only.** An entry is *pending* until its tag exists, and
*tagged* after that. `task release:record` inserts or updates pending entries
on a release pull request. Nobody edits the file by hand, which is a convention
rather than a check. `task check:ledger` compares the file against the pull
request's base commit and fails if any entry the base holds was edited or
removed, pending entries included.

A pending entry reaches `main` when its release pull request merges, and from
then on it is as fixed as a tagged one. release-please tags that merge commit in
the same run, so the entry normally becomes tagged at once. If no tag is
created, the entry stays pending on `main`: `task check:published` keeps
rebuilding it against `HEAD`, and fails once a later commit changes its `path`.

The checks that read the ledger:

- **`task check:published`** runs offline, against git.
  - A tagged entry is verified by three things only: `<tag>:<path>` must equal
    `tree`, the tag's own `published.json` must hold the same entry, and every
    dependency tag must be an ancestor of its consumer, with consistent
    transitive pins. Nothing
    else is re-run against tagged history. Commit classification ran while the
    entry was pending, and `task release:stage` ran it again on the tag's own
    tooling, so newer tooling never re-judges it.
  - A pending entry is rebuilt, must match `HEAD` and a fresh pinned build, and
    must pass the pending dependency gate.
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

## The dependency gate

The normative dependencies table in each family's §2 is the only place
dependencies are declared. Recording selects exact versions from those declared
major versions. Each dependency must either have a tag and an immutable ledger
entry matching its own tagged tree, or be pending in the same ledger with the
tree `HEAD` holds, which is how a set releases together. Missing dependencies, undeclared pins, wrong
major versions, cycles, and conflicting transitive releases fail. In particular,
blueprint's core pin must agree with its selected component release's core pin.

A dependency's major has released only when its manifest key reads a version
of that major. A key that reads `0.0.0`, or a version of another major, has
never released, and recording fails with "releases first".

A dependency with unreleased normative changes must release first, or in the same
set. Pending
checks and tag-owned staging classify changes; historical verification checks
pins and ancestry without reclassifying history. Archives carry the full
closure, so publishing component 1.1.0 cannot change blueprint 1.0.0's component
1.0.0 schema, specification or corpus.

The families are recorded and published in this order: core, then component,
then blueprint, listing, project and computer-template, then agent, then desk.

<a id="core-release-alignment"></a>**Every core release re-releases every
dependent family in the same release set**, so no two families sit on different
core releases. `dependencies.json` in each kind family is what makes that
happen: it holds a hash of every specification the family depends on, so a commit
that changes core changes a file in each family built on it, and release-please
releases them together. `task docs` writes it, and `task check:docs` fails when
it is stale
([CONTRIBUTING → How a commit reaches a release](../.github/CONTRIBUTING.md#how-a-commit-reaches-a-release)).

### Core-specific checks

A kind family release records the core release it was built and tested against
([core v2 §9](../specifications/core/spec.md#core-releases)). The gate keeps that
record true. The pending gate runs in `task release:record`,
`task check:published` and `task check:editions`. The tagged gate runs in
`task release:stage`, on the tag's own tooling.

**A releasable core commit** touches `specifications/core`, other than its
`README.md` alone, and either:

- has a type that release-please's changelog shows: `feat`, `fix` or `docs`, per
  `.github/release-please/config.json`;
- is breaking: `!` after the type or scope, or a `BREAKING CHANGE:` or
  `BREAKING-CHANGE:` footer;
- or carries a `Release-As:` footer.

A footer counts only in the commit message's trailer block, its last paragraph.
The same words elsewhere in the body do not count. Merge commits are ignored, and
so is a releasable commit that does not touch core.

A **pending** kind family entry fails when any of these hold:

- the family's `spec.md` is missing, or its §2 "Normative dependencies" table
  cites no core major;
- core's manifest version for that major is `0.0.0`, or a version of another
  major, meaning that core major has never been released;
- `requires.core` belongs to a different core major than the one §2 cites;
- `requires.core` is ahead of core's manifest version;
- the tag `core/v<requires.core>` does not exist;
- `git log core/v<requires.core>..HEAD -- specifications/core`, leaving out its
  `README.md`, contains a releasable commit.

A **tagged** kind family entry, staged by `task release:stage`, fails unless all
of these hold:

- `core/v<requires.core>` is an ancestor of the family tag;
- no releasable core commit lies between the two;
- the major version of `requires.core` matches the core major the family's
  `spec.md` cites at the tag.

**Warnings, not failures.** A non-releasable core commit since the recorded
core release (`chore`, `refactor`, `test` and the like) warns. So does a
`requires.core` that trails core's manifest version. release-please opens no core
release for a hidden type, so blocking on one would hold every family until
someone manufactured a releasable core commit.

**No commit override on core.** The gate reads commits from `git log`, so it
cannot see a `BEGIN_COMMIT_OVERRIDE` block. The rule that follows from that is in
[CONTRIBUTING → Squash merges and overrides](../.github/CONTRIBUTING.md#squash-merges-and-overrides).

## When a release is wrong

A release is never overwritten. Its tag cannot be moved or deleted, its assets
cannot change, and its ledger entry cannot be edited. Correct it forward:

1. **Supersede.** Fix the defect on `main` with a `fix` commit, and release the
   patch through the normal flow.
2. **Deprecate.** Mark the flawed version as
   [Governance → Deprecation and retirement](governance.md#deprecation-and-retirement)
   describes, and point at the superseding version.

There is no `withdrawn` state, so a published version keeps serving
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
- with `-f tag=component/v2.0.0`, verifies that release again when it is already
  published, without changing it.

It checks out the tag and uses the tag's tooling and Bun version, so a dispatch
from a newer `main` still builds what the tag describes. The tag guard requires
the tag to be an ancestor of `origin/main`. Re-running it is safe.

If a release pull request merges and nothing is tagged, release-please could not
read the versions from its body, and the next run opens a pull request for the
versions after them. Restore the body to release-please's form: for each family,
a `<details><summary><family>: X.Y.Z</summary>` block holding the notes from its
merged `CHANGELOG.md`. Then re-run that
push's release workflow with `gh run rerun <run-id>`, and close the pull request
it opened by mistake.

If a release pull request merges and no workflow runs at all for its merge
commit, GitHub dropped the push event, and there is no run to re-run. A
dispatch cannot help either, because it only finishes a tag that exists. The
merged pull request still carries the `autorelease: pending` label, and
release-please tags every such pull request at its own merge commit on the next
push to `main`. Merge any ready pull request, and that push's run tags and
publishes the missed set.

## Prerequisites before the first tag

These live outside the repository. Each was in place for the first releases on
2026-09-18, except the redirect in step 7, which came later. They matter again
only if the pipeline moves to another repository or host. Each must be in place
before any family, starting with core, is tagged:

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
     validates the pull request title, and release-please and the core gate read
     the merged subject, so the two must be the same string. Under the default,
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
   `refs/tags/core/**`. It is desired state in musher-dev/.github-private.
9. **Rehearse** the whole flow in a scratch repository, then release core
   before any kind family.
