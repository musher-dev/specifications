# ADR 0082: The families that changed release as one set

- **Status:** Accepted
- **Date:** 2026-12-27
- **Refines:** [ADR 0023](0023-published-bytes-are-immutable-release-assets.md) §2, §4, §5, §9, the pending release
- **Refines:** [ADR 0071](0071-the-ledger-entry-is-recorded-by-the-release-workflow.md), the number of release branches

## Context

Every core release re-releases the six families that depend on it, so that no
two families sit on different core releases
([Publication](../publication.md#core-release-alignment)). Consumers rely on it:
platform-api refuses a set of families that require different core releases.

Each family has had a release pull request of its own, merged in dependency
order. That order was kept by hand until release pull requests began to merge
themselves (engineering-conventions decision 0054). Auto-merge is turned on for
every open one at once, and a push that lands while a release run is working
overtakes it. After core 2.14.0, five of the six dependents were tagged and not
published, and each was recovered by a dispatch, one at a time in order (#406).

Two more costs come from the same cause:

- **A set takes 52 to 64 minutes** from the core tag to the last dependent.
  Four sets were measured between 2026-12-22 and 2026-12-27.
- **A family with no change of its own needs one invented.** release-please
  releases a package only for a commit under its directory, so prose pull
  requests across five families were written for that purpose (#342, #355, #371,
  #382, #398).

The packages are not released on their own. The pull requests pretend they are.

## Decision

### 1. One release pull request holds the set

release-please runs with `separate-pull-requests: false`. Every family with a
releasable commit is in one pull request, on one branch, titled
`chore(release): release specifications from main`. Its merge tags every family
in the set at the same commit.

The title carries `${branch}` because release-please reads a merged title back
with the pattern, and a pattern with no placeholder never matches: it would then
tag nothing.

### 2. A family records what it was written against

Each kind family gains `dependencies.json`: for each dependency its
specification's §2 declares, a SHA-256 of that dependency's directory without
its `CHANGELOG.md`. `task docs` writes it and `task check:docs` fails when it is
stale.

A change to core therefore changes a file in every family that depends on it, in
the same commit. release-please then releases them all, and the core gate and
release-please still classify the same commit. Nobody invents a change.

The file is tooling for this repository. It is non-normative, and no release
archive carries it.

### 3. A dependency may be pending in the same set

The dependency gate has accepted only a dependency that is tagged. It also
accepts one that is pending in the same ledger, when its recorded tree is the
tree at `HEAD`. Both are then tagged at the merge commit, so what the tagged
gate checks afterwards, ancestry and no releasable commit in between, holds by
construction. Every other rule of the gate is unchanged.

`task release:record` records in dependency order. `task release:stage` builds a
dependency from the same set at the shared commit, and requires the bytes to
match that dependency's `bundleSha256`, rather than requiring it to be published
first.

### 4. A run finishes every release that is not published

`release.yml` plans every tag on `main` that the ledger records and that has no
published release, not only what the run itself tagged. A run that failed or was
cancelled is finished by the next one. A dispatch still finishes a tag at once.

Drafts are built, attested and filled in parallel. One job then publishes them,
in dependency order, and only when every draft is complete. So a set is
published whole, or waits whole.

### 5. Auto-merge is off while the pull request is rebuilt

The run turns auto-merge off on the open release pull request before
release-please rebuilds it, and on again once its ledger entry is recorded.

## Alternatives considered

**Merge the pull requests one at a time, in order.** Smaller, and it fixes the
race. It keeps seven merges, seven Validate runs and the invented changes, and
by estimate still takes over half an hour a set.

**Stop re-releasing a family that did not change.** Fewer releases. It moves the
problem to every consumer, which would have to accept families on different core
releases, and no consumer does.

**List core's directory in each package.** release-please has no such setting;
it can exclude paths from a package, not add them.

**Bump the dependents in the ledger commit.** No new file, but release-please
reads the versions it tags from the pull request's body, so the workflow would
have to rewrite that body as well as the manifest and the changelogs.

**A core family that is always the same version as the rest.** release-please's
`linked-versions` does this. It would give an unchanged listing a new number for
every component feature, and lose what a version says about its own family.

## Consequences

- **The set waits together.** The `release-hold` label holds every family in it,
  and a red check on one holds the others.
- **A dependent takes the bump of the commit that moved it.** A core feature
  gives each dependent a minor release, where it had a patch, and its changelog
  names the core change.
- **A change to component, listing or agent also re-releases the families built
  on it.** That was needed before only when two of them would otherwise have
  required different releases.
- **`Release-As:` applies to every family its commit touches.** It must not be
  used on a commit that changes a family others depend on.
- **A narrow race remains.** A push that lands between the rebuild and the merge
  can still leave a tag whose tree is not the recorded one. `release:stage`
  refuses it, so nothing wrong is published, and a patch supersedes it.
- **This departs from REL-06**, which asks for one release pull request a
  package "so a change to one does not wait for another's". Its reason does not
  hold for packages that release as a set. `.repo/conventions.toml` waives it,
  and an issue in engineering-conventions asks for the rule to allow a declared
  set.
- Entries already in the ledger, and releases already published, are unaffected.
