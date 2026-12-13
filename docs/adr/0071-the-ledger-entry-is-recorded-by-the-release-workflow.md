# ADR 0071: The ledger entry is recorded by the release workflow

- **Status:** Accepted
- **Date:** 2026-12-13
- **Refines:** [ADR 0023](0023-published-bytes-are-immutable-release-assets.md) §2, which workflow records the pending entry
- **Refines:** [ADR 0069](0069-dependabot-titles-are-corrected-without-pull-request-target.md), which holds again

## Context

A release pull request is red until its version has an entry in
`published.json` ([ADR 0023](0023-published-bytes-are-immutable-release-assets.md)
§2 and §3). `release-ledger.yml` wrote that entry: it ran
`task release:record` on the release-please branch, then committed and pushed
as the release App.

The workflow ran on `pull_request`. On 2026-12-12 it moved to
`pull_request_target` so that it could declare the `release` environment, which
holds the App's key and admits `main` only: a `pull_request` run's ref is
`refs/pull/N/merge`, which that environment refuses, and a
`pull_request_target` run's ref is the base branch.

GitHub restricts `pull_request_target` on public repositories by default. From
that change on, every run of the workflow ended as a startup failure, no entry
was written, and no release pull request could merge.
[ADR 0069](0069-dependabot-titles-are-corrected-without-pull-request-target.md)
had retired the trigger from the title check the same day and stated that no
workflow in the repository used it; the two changes crossed.

Two facts make a pull request event unnecessary:

- Only the release App can create or push a `release-please--*` branch. The
  branch therefore changes in exactly two ways: release-please rebuilds it, in
  `release.yml`'s `release_please` job, and the ledger commit is pushed onto it.
- `release.yml` runs on every push to `main`, rebuilds every open release
  branch on the new `main` (`always-update`), and so drops each branch's ledger
  commit. That run is the one moment an entry becomes missing or stale.

## Decision

`release.yml` records the ledger. `release-ledger.yml` is deleted.

Two jobs follow `release_please`:

1. **`ledger_plan`** lists the open pull requests into `main` whose author is
   the release App, whose head is in this repository, and whose head branch
   matches `release-please--*`. It holds a read-only token and no secret.
2. **`ledger`** runs once per listed branch, in the `release` environment. It
   checks out the branch, runs `task release:record`, and only when
   `published.json` changed mints the App token, commits signed off as the App
   and pushes, with git hooks disabled. The steps, their order and the rule
   that the token is minted after the branch's tooling has run are those of
   the deleted workflow.

Both jobs run on a push to `main` after `release_please` succeeds, and on a
dispatch from `main`. A dispatch names a published tag; it re-verifies that tag
without changing it and records every open release branch again. That is the
recovery for a failed `ledger` job.

Neither job is needed by `deploy`: a failed record leaves a release pull
request red, which is where the failure belongs, and does not stop the site.

The invariant of ADR 0023 §3 is unchanged. The entry is still written on the
release branch before the tag exists, and the strict status policy still means
the merged commit is the one the entry describes.

## Alternatives considered

**Allow `pull_request_target` through an Actions policy.** One setting, no
workflow change. Rejected for the reason ADR 0069 gives: the trigger runs with
the base branch's privileges on an event anyone can raise, and the repository
would depend on a setting outside it staying as it is.

**Run on pushes to `release-please--*` branches.** The run's ref would be the
release branch, so the `release` environment would have to admit those
branches as well as `main`, a change in another repository, and the job would
run the branch's copy of the workflow instead of `main`'s. Rejected: it widens
the environment to gain nothing the release run does not already have.

**Run on `workflow_run` after Validate.** Its ref is the default branch, so the
environment admits it. Rejected: it adds a second workflow chained on a pull
request's checks, and the entry it writes is needed before those checks can
pass at all.

**Record the entry on `main` after the merge.** Rejected by ADR 0023 §3: the
tagged commit would not carry its own entry.

## Consequences

- No workflow in this repository runs on `pull_request_target`, as ADR 0069
  says.
- A release branch is recorded in the run that rebuilt it. Between the rebuild
  and the ledger push the pull request is red, as it was before.
- Every job that reads the App's key is in `release.yml`, runs on `main`, and
  declares the `release` environment.
- Each `ledger` matrix entry records a deployment to the `release`
  environment.
- A dispatch of `release.yml` now also records open release branches. It still
  requires a tag.
