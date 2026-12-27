/**
 * The two jobs the organization's `required-checks` ruleset requires hold every
 * check as a step, so nothing outside them catches a step that fails quietly or
 * a job that does not report. These hold the shape that keeps them honest.
 */
import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { parse } from 'yaml'
import {
  REPO_ROOT,
  VALIDATE_PULL_REQUEST_WORKFLOW_FILE,
  VALIDATE_WORKFLOW_FILE,
} from '../lib/layout.ts'

interface Step {
  name: string
  id?: string
  uses?: string
  if?: string
  'continue-on-error'?: unknown
}
interface Job {
  name: string
  if?: string
  needs?: string | string[]
  steps: Step[]
  'continue-on-error'?: unknown
}

const REQUIRED = [
  { file: VALIDATE_WORKFLOW_FILE, id: 'required', name: 'Validate / Required' },
  { file: VALIDATE_PULL_REQUEST_WORKFLOW_FILE, id: 'title', name: 'Validate Pull Request / Title' },
]

for (const { file, id, name } of REQUIRED) {
  describe(name, async () => {
    const workflow = parse(await Bun.file(join(REPO_ROOT, file)).text()) as {
      jobs: Record<string, Job>
    }
    const job = workflow.jobs[id] as Job

    // An expression could report another name, which leaves the required one
    // unreported; a condition on the event could skip, which reports success.
    test('reports under its literal name on every event', () => {
      expect(job.name).toBe(name)
      expect(job.if ?? '').toMatch(/^(always\(\)|\$\{\{ !cancelled\(\) \}\})$/)
    })

    // An artifact upload checks nothing, and GitHub's artifact service has
    // failed one for reasons of its own (#399). It is the one step that may
    // fail, and only where a later step reads its outcome and says so.
    test('no check may fail without failing the job', () => {
      expect(job['continue-on-error']).toBeUndefined()
      const lenient = job.steps.filter((step) => step['continue-on-error'] !== undefined)
      for (const step of lenient) {
        expect(step.uses).toStartWith('actions/upload-artifact@')
        const later = job.steps.slice(job.steps.indexOf(step) + 1)
        expect(later.some((s) => s.if?.includes(`steps.${step.id}.outcome == 'failure'`))).toBe(
          true,
        )
      }
    })

    // A step gated on `steps.<id>` skips silently when no step has that id.
    test('every step a condition names exists earlier in the job', () => {
      const seen = new Set<string>()
      for (const step of job.steps) {
        for (const [, named] of (step.if ?? '').matchAll(/steps\.([\w-]+)\./g)) {
          expect(seen).toContain(named as string)
        }
        if (step.id) seen.add(step.id)
      }
    })
  })
}

// The title job fails a retitle that skipped on Dependabot's pull request, so
// the retitle may not skip there on any event, a change of base included.
test('the retitle runs on every event of a Dependabot pull request', async () => {
  const workflow = parse(
    await Bun.file(join(REPO_ROOT, VALIDATE_PULL_REQUEST_WORKFLOW_FILE)).text(),
  ) as { jobs: Record<string, Job> }
  expect(workflow.jobs.dependabot_title?.if).toBe(
    "github.event_name == 'pull_request' && github.event.pull_request.user.login == 'dependabot[bot]'",
  )
})
