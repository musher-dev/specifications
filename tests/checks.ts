/**
 * The one list of this repository's checks (docs/adr/0081).
 *
 * Every `check:` task in taskfiles/check.Taskfile.yml has one entry here, and
 * `task check` and each aggregate a workflow calls run a group of them through
 * run.ts, naming no check themselves. The command a check runs is its task's.
 * checks.test.ts fails when the two disagree, and when the table in README.md,
 * which `task docs` writes from this list, is stale.
 *
 * NON-NORMATIVE, like everything under tests/ and tools/.
 */

/** The groups, in the order the README lists them, and the task that runs each. */
export const GROUPS = {
  lint: 'ci:lint',
  contracts: 'contracts:check',
  breaking: 'contracts:breaking',
  test: 'ci:test',
  published: 'check:published',
  conventions: 'check:conventions',
} as const

export type Group = keyof typeof GROUPS

interface Common {
  /** The task that runs it. */
  readonly task: `check:${string}`
  /** What a pass proves, as Markdown for one table cell; links are relative to tests/. */
  readonly proves: string
}

/** Run by `task check` and by CI, on every change, in exactly one group. */
export interface Check extends Common {
  readonly group: Group
}

/** Not run by `task check`: it needs what a working tree does not have. */
export interface OtherCheck extends Common {
  readonly when: string
}

export const CHECKS: readonly Check[] = [
  {
    task: 'check:format',
    group: 'lint',
    proves: 'Biome finds no fault, warnings included, in `tools/` and `tests/`',
  },
  { task: 'check:types', group: 'lint', proves: '`tools/` and `tests/` typecheck' },
  {
    task: 'check:config',
    group: 'lint',
    proves: 'The repository root holds only `ROOT_ENTRIES` (CFG-09)',
  },
  {
    task: 'check:commits',
    group: 'lint',
    proves: 'Every copy of the commit vocabulary agrees with `.config/commits/committed.toml`',
  },
  {
    task: 'check:terms',
    group: 'lint',
    proves:
      'Term records in `docs/terminology.yaml` are valid, every v2 identifier is claimed by a record, no banned alias is used, and every defined term has a record',
  },
  {
    task: 'check:links',
    group: 'lint',
    proves:
      'Every internal Markdown link and anchor resolves, and no file a release carries names a path in the source tree of the specifications',
  },
  {
    task: 'check:adr',
    group: 'lint',
    proves:
      'ADR numbering, headers and relations hold, and an accepted ADR changed only in its link targets (ADR-01..ADR-04)',
  },
  { task: 'check:md', group: 'lint', proves: 'markdownlint finds no fault in any Markdown file' },
  {
    task: 'check:spelling',
    group: 'lint',
    proves: 'Prose, tooling sources and schema descriptions are spelled correctly',
  },
  {
    task: 'check:prose',
    group: 'lint',
    proves:
      'Vale raises no alert on a README, a guide under `docs/` or a v2 specification (COPY-01..COPY-04). Decision records, CHANGELOGs and the two generated pages are left out',
  },
  { task: 'check:workflow', group: 'lint', proves: 'actionlint finds no fault in a workflow' },
  {
    task: 'check:workflow:security',
    group: 'lint',
    proves: 'zizmor finds no security issue in a workflow (GHA-33)',
  },
  { task: 'check:secrets', group: 'lint', proves: 'gitleaks finds no secret in any commit' },
  {
    task: 'check:schema',
    group: 'contracts',
    proves:
      'Every source module is valid JSON Schema 2020-12, `$id`s are unique and canonical, no `$ref` is remote, repository naming holds, and each `spec.md` title declares the major version the rest agree on',
  },
  {
    task: 'check:generated',
    group: 'contracts',
    proves:
      'No build output is tracked: nothing under `dist/`, no `schemas/dist/`, no root `catalog.json`',
  },
  {
    task: 'check:examples',
    group: 'contracts',
    proves: "Every example validates against its family's bundle",
  },
  {
    task: 'check:docs',
    group: 'contracts',
    proves:
      "Every generated document matches a fresh generation: the protocol registry's projections, `docs/traceability.md`, the ADR index, `docs/terminology.md` with its Vale styles, each family version's `registry/` and each kind family's `dependencies.json`",
  },
  {
    task: 'check:compat',
    group: 'breaking',
    proves:
      "No released version's accepted documents are rejected by the candidate schema, nor its rejected ones accepted unless declared",
  },
  {
    task: 'check:compat:registry',
    group: 'breaking',
    proves:
      "No registry, protocol record or interface schema drops or narrows what its family version's newest release delivered, and no released prose or example file is gone",
  },
  {
    task: 'check:conformance',
    group: 'test',
    proves:
      'Every case produces its declared outcome, and every declared diagnostic code and requirement ID has a case or a written exclusion',
  },
  {
    task: 'check:requirements',
    group: 'test',
    proves:
      'Every sentence of a `spec.md` that says MUST, SHALL or REQUIRED is in a block that declares or cites a requirement ID, or is [listed with a reason](specifications/unnumbered-rules.yaml)',
  },
  {
    task: 'check:requirements:text',
    group: 'test',
    proves: 'No requirement was reworded since someone last confirmed that its cases still pin it',
  },
  {
    task: 'check:standards',
    group: 'test',
    proves: 'An independent JSON Schema toolchain accepts every module and bundle',
  },
  {
    task: 'check:parity',
    group: 'test',
    proves: 'Ajv and Blaze agree on every structural verdict',
  },
  {
    task: 'check:editions',
    group: 'test',
    proves:
      'Every pending kind family release passes the core gate; also reports where core stands',
  },
  { task: 'check:test', group: 'test', proves: 'The unit tests of `tools/` and `tests/` pass' },
  {
    task: 'check:published',
    group: 'published',
    proves:
      "Every ledger entry matches git: a tagged entry its tag's tree and ledger, a pending entry `HEAD` and a fresh build",
  },
  {
    task: 'check:conventions',
    group: 'conventions',
    proves:
      'The repository meets the pinned engineering-conventions release: a finding not waived in `.repo/conventions.toml` fails ([ADR 0037](../docs/adr/0037-the-repository-adopts-engineering-conventions-0-7-0.md))',
  },
]

export const OTHER_CHECKS: readonly OtherCheck[] = [
  {
    task: 'check:title',
    when: 'On a pull request, in CI',
    proves:
      'Its title has a listed type and scope, and a lowercase subject, and releases no family for a change to its README alone',
  },
  {
    task: 'check:ledger',
    when: 'On a pull request, in CI',
    proves: '`published.json` changes no entry the base branch holds',
  },
  {
    task: 'check:published:online',
    when: 'By hand',
    proves: "Every tagged release's GitHub release and assets are as the ledger records",
  },
  {
    task: 'check:secrets:staged',
    when: 'Before each commit',
    proves: 'gitleaks finds no secret in the staged changes',
  },
  {
    task: 'check:workflow:files',
    when: 'Before each commit',
    proves: 'actionlint finds no fault in the staged workflows',
  },
]
