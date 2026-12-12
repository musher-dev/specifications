# ADR 0069: Dependabot's title is corrected without `pull_request_target`

- **Status:** Accepted
- **Date:** 2026-12-12
- **Refines:** [ADR 0016](0016-dependency-update-policy.md) §3, the retitle runs in a job the title check needs
- **Refines:** [ADR 0041](0041-the-repository-adopts-engineering-conventions-0-9-1.md) §2, the action keeps no copy
- **Refines:** [ADR 0041](0041-the-repository-adopts-engineering-conventions-0-9-1.md) §3, the action is required
- **Closes:** [ADR 0015](0015-selective-code-owner-review.md) follow-up 2

## Context

`.github/workflows/repository-pull-request-title.yml` ran on
`pull_request_target`. Its first step lowercased the subject Dependabot
capitalises (`build(deps): Bump …`), which needs a token that can write to the
pull request, and [ADR 0016 §3](0016-dependency-update-policy.md) put that step
in the same job as `amannn/action-semantic-pull-request`, so that the action
judged the corrected title. A `pull_request` run that Dependabot triggers gets a
read-only `GITHUB_TOKEN`; `pull_request_target` was the way round that.

Since 2026-12-10 every run of that workflow has ended in `startup_failure`.
GitHub now restricts `pull_request_target` on public repositories by default,
and allows it only where an Actions policy says so. The workflow was not a
required check, so nothing was blocked, but every pull request showed a red run.

The restriction suits this repository. The trigger gave every pull request, a
fork's included, a run holding a write token, to fix one bot's titles. The
workflow kept that token from being misused, with no checkout and values
passed through `env:`, but those properties were held by review, not by the
trigger.

Two facts make the trigger unnecessary. GitHub documents that a workflow's
`permissions:` key may raise the read-only token of a Dependabot-triggered run
("Troubleshooting Dependabot on GitHub Actions", "Changing `GITHUB_TOKEN`
permissions"). And a job that `needs:` another runs after it, in the same run.

## Decision

### 1. The retitle is a job of Validate Pull Request

`dependabot_title`, in `.github/workflows/validate-pull-request.yml`, runs on
`pull_request`, and only on a pull request Dependabot opened. It alone holds
`pull-requests: write`; the workflow's own permissions stay `contents: read`.
It keeps the properties ADR 0016 §3 states: it checks out nothing and runs
nothing from the head, values from the pull request reach the shell through
`env:`, it reads the title from the API, and it changes case only, after a
conventional-shaped prefix.

`repository-pull-request-title.yml` is deleted. No Actions policy is changed to
allow `pull_request_target`.

### 2. The title check runs after it and reads the title from the API

`Title / Conventional Commit` needs `dependabot_title`, and runs whether that
job succeeded, failed or was skipped. A retitle made with `GITHUB_TOKEN` starts
no new run, and the event payload still holds the title the run started with,
so the job reads the title from the API. committed, `task check:title` and the
action all judge that title.

ADR 0016 §3 said the retitle had to be in the same job as the check. What it
needed was the check running after the correction, within the run; `needs:`
gives that between jobs. A normaliser in a workflow of its own is still
rejected, for the reason ADR 0016 gives.

### 3. The action moves into the required workflow and reads the vocabulary

COMMIT-04 in engineering-conventions asks for `amannn/action-semantic-pull-request`
with `requireScope: true` in a pull request workflow, and `task check:conventions`
fails without it. So the action does not go with the deleted workflow. It moves
into `Title / Conventional Commit`, with the same `requireScope` and
`subjectPattern`. With a checkout beside it, its types and scopes are read from
`.config/commits/committed.toml` when it runs, as COMMIT-04's own example does,
not copied inline.

ADR 0041 §2 counted the action's inline lists among the copies
`task check:commits` holds to that file. That copy is gone, and the check holds
the two that remain: the prefixes in `.github/dependabot.yml` and the lists
CONTRIBUTING prints. ADR 0041 §3 put the action in a workflow no ruleset
requires. It now runs under `Validate Pull Request / Required`, which closes the
ADR 0015 follow-up that would make it a required check once its
`pull_request_target` trigger had been reviewed.

### 4. The aggregate allows the retitle's skip, and only that one

GHA-14 requires `Validate Pull Request / Required` to need every other job, so
it needs `dependabot_title`. That job skips on every pull request Dependabot did
not open, and the aggregate fails on a skip outside a merge group. It now
allows exactly that skip: `dependabot_title` skipped on a pull request whose
author is not `dependabot[bot]`. Any other skip still fails, as does a failed
retitle, even when the title check after it passes.

## Alternatives considered

**Allow `pull_request_target` through an Actions policy.** One setting, and the
workflow runs again unchanged. It was rejected because it restores a write
token on every pull request, a fork's included, for work a job-scoped token on
Dependabot's pull requests does, and because the setting lives outside the
repository, where no review sees it change.

**Delete the action with the workflow.** `task check:title` already requires the
scope and the lowercase subject in the same job, so the action repeats it. It
was rejected because COMMIT-04 asks for the action and
`task check:conventions` fails without it. A waiver needs a public tracking
issue, and the duplication is better settled in engineering-conventions than
waived here.

**Leave the retitle out of the aggregate's `needs`.** The title check already
proves the outcome. It was rejected because GHA-14 fails an aggregate that does
not need every job, and because a failed retitle would then show only as a
capital the title check rejects, not as the job that broke.

## Consequences

- No workflow in this repository runs on `pull_request_target`. The one write
  token in Validate Pull Request belongs to a job that runs only on
  Dependabot's pull requests.
- A Dependabot pull request still goes green in one run.
- Every pull request's title is read from the API, so a re-run judges the
  current title rather than the one in its event payload.
- `task check:commits` holds two copies of the vocabulary, not three.
