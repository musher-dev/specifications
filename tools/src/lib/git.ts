/**
 * The narrow slice of git this repository's tooling needs.
 *
 * Every function takes `repoRoot` explicitly rather than reaching for the
 * process's working directory. That is not ceremony: it is what lets the site
 * assembler run against a throwaway fixture repository in a test, which is the
 * only way to prove that a published version stays put across releases.
 *
 * NON-NORMATIVE, like everything under tools/.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * The environment every git call runs in.
 *
 * A developer's global config, commit signing, or hook path must not change
 * what the tooling reads, and in a test it must not change what the fixture
 * repository does. `GIT_CONFIG_GLOBAL=/dev/null` is the documented way to say
 * "ignore ~/.gitconfig" without mutating anything, and `GIT_CONFIG_SYSTEM` does
 * the same for /etc/gitconfig.
 *
 * Ignoring both also discards any `safe.directory` exception they hold, and git
 * refuses to read a repository owned by another user without one. A dev
 * container whose workspace is owned by root is exactly that case: every check
 * that reads git failed there while passing in CI. So the one repository the
 * call names is trusted in command scope, which git accepts for
 * `safe.directory`. Nothing else is trusted, and an inherited
 * `GIT_CONFIG_COUNT` is replaced rather than extended. Repository-local hook
 * variables are removed before spawning Git, so only repoRoot selects the
 * repository, index, object store and local configuration.
 */
// Git hooks export repository-local variables. An explicit cwd does not override
// these: carrying GIT_DIR into a fixture can mutate the caller's real repository.
// Include Git's repository-local variables plus discovery/template/configuration overrides
// that can redirect init, object storage, config writes, or reference lookup.
const REPOSITORY_ENVIRONMENT = new Set([
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_COMMON_DIR',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_QUARANTINE_PATH',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
  'GIT_INTERNAL_SUPER_PREFIX',
  'GIT_IMPLICIT_WORK_TREE',
  'GIT_GRAFT_FILE',
  'GIT_SHALLOW_FILE',
  'GIT_REPLACE_REF_BASE',
  'GIT_NO_REPLACE_OBJECTS',
  'GIT_CEILING_DIRECTORIES',
  'GIT_DISCOVERY_ACROSS_FILESYSTEM',
  'GIT_TEMPLATE_DIR',
  'GIT_CONFIG',
  'GIT_CONFIG_PARAMETERS',
  'GIT_CONFIG_COUNT',
])

export function gitEnvironment(
  repoRoot: string,
  inherited: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const neutral = Object.fromEntries(
    Object.entries(inherited).filter(
      ([key]) => !REPOSITORY_ENVIRONMENT.has(key) && !/^GIT_CONFIG_(KEY|VALUE)_/.test(key),
    ),
  )
  return {
    ...neutral,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_SYSTEM: '/dev/null',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'safe.directory',
    GIT_CONFIG_VALUE_0: resolve(repoRoot),
  }
}

/** Git invoked in the neutralised environment `gitEnvironment` describes. */
function run(
  repoRoot: string,
  args: string[],
  maxBuffer = 64 * 1024 * 1024,
  input?: Buffer,
): { status: number; stdout: Buffer; stderr: string } {
  const result = spawnSync('git', args, {
    cwd: repoRoot,
    env: gitEnvironment(repoRoot),
    maxBuffer,
    ...(input === undefined ? {} : { input }),
  })
  if (result.error !== undefined) {
    throw new Error(`git ${args.join(' ')} could not be run: ${result.error.message}`)
  }
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? Buffer.alloc(0),
    stderr: (result.stderr ?? Buffer.alloc(0)).toString('utf8'),
  }
}

/** Run git and return trimmed stdout, throwing on a non-zero exit. */
export function git(repoRoot: string, args: string[]): string {
  const { status, stdout, stderr } = run(repoRoot, args)
  if (status !== 0) {
    throw new Error(`git ${args.join(' ')} failed (${status}): ${stderr.trim()}`)
  }
  return stdout.toString('utf8').trim()
}

/** True when the repository has no commits yet, as in a fresh `git init`. */
export function isEmptyRepository(repoRoot: string): boolean {
  return run(repoRoot, ['rev-parse', '--verify', 'HEAD']).status !== 0
}

/**
 * True when history was truncated by `--depth`.
 *
 * A shallow clone can hold zero tags and still look healthy, which would
 * publish an empty set of pinned paths and read as "nothing has been released".
 * Callers turn this into a hard failure rather than a silent 404.
 */
export function isShallow(repoRoot: string): boolean {
  return git(repoRoot, ['rev-parse', '--is-shallow-repository']) === 'true'
}

/** Every tag in the repository, in git's own ordering. */
export function listTags(repoRoot: string): string[] {
  const output = git(repoRoot, ['tag', '--list'])
  return output === '' ? [] : output.split('\n')
}

/** The commit a ref resolves to, peeling an annotated tag. */
export function tagCommit(repoRoot: string, ref: string): string {
  return git(repoRoot, ['rev-parse', `${ref}^{commit}`])
}

/**
 * Every file under `path` in the working tree that git tracks or would, sorted.
 * A file deleted and not yet staged is not there, so it is left out.
 */
export function listWorkingFiles(repoRoot: string, path: string): string[] {
  const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', path]
  const files = new Set(git(repoRoot, args).split('\0'))
  return [...files].filter((file) => file !== '' && existsSync(join(repoRoot, file))).sort()
}

/** Every file under `path` as of a ref, repo-relative, sorted by git. */
export function listTreeFiles(repoRoot: string, ref: string, path: string): string[] {
  const { status, stdout } = run(repoRoot, ['ls-tree', '-r', '--name-only', ref, '--', path])
  if (status !== 0) return []
  const output = stdout.toString('utf8').trim()
  return output === '' ? [] : output.split('\n')
}

/**
 * The names of the files directly inside `dir` as of a ref, not recursive, with
 * no subdirectories. Empty when the ref or the directory does not exist.
 *
 * `-z` so a name git would otherwise quote comes back verbatim.
 */
export function listTreeChildren(repoRoot: string, ref: string, dir: string): string[] {
  const { status, stdout } = run(repoRoot, ['ls-tree', '-z', '--full-tree', ref, '--', `${dir}/`])
  if (status !== 0) return []
  const names: string[] = []
  for (const record of stdout.toString('utf8').split('\0')) {
    // `<mode> SP <type> SP <object> TAB <path>`
    const tab = record.indexOf('\t')
    if (tab === -1) continue
    const [, type] = record.slice(0, tab).split(' ')
    const path = record.slice(tab + 1)
    if (type !== 'blob' || !path.startsWith(`${dir}/`)) continue
    names.push(path.slice(dir.length + 1))
  }
  return names
}

/**
 * A tar archive of `paths` as of a ref, as `git archive` writes it, or null when
 * git cannot produce one: a ref or path it does not carry, or an archive larger
 * than the buffer.
 */
export function archiveAtRef(
  repoRoot: string,
  ref: string,
  paths: readonly string[],
): Buffer | null {
  try {
    const { status, stdout } = run(
      repoRoot,
      ['archive', '--format=tar', ref, '--', ...paths],
      512 * 1024 * 1024,
    )
    return status === 0 ? stdout : null
  } catch {
    return null
  }
}

/** How many times a short blob read is retried before it is reported. */
const BLOB_READ_ATTEMPTS = 3

/** Big enough for every blob of a release's corpus in one batch answer. */
const BATCH_BUFFER = 512 * 1024 * 1024

/** One name `git cat-file` answered for: an object, or that it has none. */
export type BatchAnswer =
  | {
      readonly found: true
      readonly oid: string
      readonly type: string
      readonly size: number
      /** The object's contents; empty under `--batch-check`. */
      readonly bytes: Buffer
    }
  | { readonly found: false; readonly answer: string }

/** A batch answer that ended before the sizes in its own headers said it would. */
export class ShortBatchRead extends Error {
  constructor(
    readonly got: number,
    readonly expected: number,
  ) {
    super(`git cat-file returned ${got} of ${expected} bytes`)
    this.name = 'ShortBatchRead'
  }
}

/**
 * Split what `git cat-file -Z --batch` (or `--batch-check`) printed into one
 * answer per name it was asked about, in order.
 *
 * Under `-Z` an answer is `<oid> SP <type> SP <size> NUL`, followed under
 * `--batch` by exactly `<size>` bytes of contents and a NUL. A name git cannot
 * resolve answers `<name> SP missing NUL` (or `ambiguous`) alone. Every byte is
 * accounted for: output that ends early throws `ShortBatchRead`, so a pipe read
 * that stopped short can be retried, and output that frames any other way
 * throws, so a misread can never pass as an object's contents.
 */
export function parseBatch(output: Buffer, count: number, contents: boolean): BatchAnswer[] {
  const answers: BatchAnswer[] = []
  let at = 0
  for (let i = 0; i < count; i++) {
    const stop = output.indexOf(0, at)
    if (stop === -1) throw new ShortBatchRead(output.length, output.length + 1)
    const header = output.subarray(at, stop).toString('utf8')
    at = stop + 1
    const match = /^([0-9a-f]{40}|[0-9a-f]{64}) ([a-z]+) (\d+)$/.exec(header)
    if (match === null) {
      if (!/ (missing|ambiguous)$/.test(header))
        throw new Error(`git cat-file printed an unexpected header: ${JSON.stringify(header)}`)
      answers.push({ found: false, answer: header })
      continue
    }
    const [, oid = '', type = '', digits = ''] = match
    const size = Number(digits)
    if (!contents) {
      answers.push({ found: true, oid, type, size, bytes: Buffer.alloc(0) })
      continue
    }
    if (at + size + 1 > output.length) throw new ShortBatchRead(output.length, at + size + 1)
    if (output[at + size] !== 0)
      throw new Error(`git cat-file framed ${oid} wrongly: no NUL after its ${size} bytes`)
    answers.push({ found: true, oid, type, size, bytes: output.subarray(at, at + size) })
    at += size + 1
  }
  if (at !== output.length)
    throw new Error(`git cat-file printed ${output.length - at} byte(s) beyond its last answer`)
  return answers
}

/**
 * Ask `git cat-file` about every name in one spawn, NUL-delimited both ways
 * (`-Z`) so a path holding a newline or a space is read as itself. The names go
 * in on stdin, which `spawnSync` closes once written, so git flushes every
 * answer and exits; there is no `--buffer` to forget to flush.
 *
 * Null when git itself fails (no repository there), as distinct from a name it
 * cannot resolve, which is a `found: false` answer. A short answer is retried,
 * and then fails loudly.
 */
function catFile(
  repoRoot: string,
  names: readonly string[],
  mode: '--batch' | '--batch-check',
): BatchAnswer[] | null {
  if (names.length === 0) return []
  for (const name of names)
    if (name.includes('\0'))
      throw new Error(`a git object name holds a NUL: ${JSON.stringify(name)}`)
  const input = Buffer.from(names.map((name) => `${name}\0`).join(''), 'utf8')
  let short: ShortBatchRead | undefined
  for (let attempt = 0; attempt < BLOB_READ_ATTEMPTS; attempt++) {
    const { status, stdout } = run(repoRoot, ['cat-file', '-Z', mode], BATCH_BUFFER, input)
    if (status !== 0) return null
    try {
      return parseBatch(stdout, names.length, mode === '--batch')
    } catch (error) {
      if (!(error instanceof ShortBatchRead)) throw error
      short = error
    }
  }
  const what = names.length === 1 ? names[0] : `${names.length} objects`
  throw new Error(
    `git cat-file ${mode} ${what} returned ${short?.got} of ${short?.expected} bytes in each of ` +
      `${BLOB_READ_ATTEMPTS} attempts`,
  )
}

/**
 * A file's bytes as of a ref, or null when the ref does not carry that path as
 * a file: a ref or path git cannot resolve, or a directory.
 *
 * Returned as a Buffer and never decoded here. The published checksum has to be
 * of the bytes git stored, so anything that re-encodes on the way through would
 * make the hash describe a different artifact than the one it names.
 *
 * One `git cat-file --batch`, whose header records the blob's size. A pipe read
 * that ends early (seen once in CI: ADR-04 reported an accepted ADR as edited at
 * the line spanning byte 16,384, and a re-read found it intact) must never pass
 * as the blob's content, so `parseBatch` holds the read to that size, and a
 * short read is retried and then fails loudly.
 */
export function readBlobAtRef(repoRoot: string, ref: string, path: string): Buffer | null {
  const [answer] = catFile(repoRoot, [`${ref}:${path}`], '--batch') ?? []
  return answer?.found === true && answer.type === 'blob' ? answer.bytes : null
}

/**
 * Every file under `path` as of a ref, with its bytes: what `listTreeFiles`
 * lists, keyed the same way and in the same order. Empty when the ref or the
 * path does not exist; a path that is a file maps to itself.
 *
 * Three spawns however many files: the ref is resolved to a commit once, so
 * every read is of the same tree; one `ls-tree -r -z` gives each file's object
 * id; and one `cat-file --batch` reads each distinct object once. Each object's
 * id is recomputed from the bytes read, so a framing fault fails here rather
 * than handing back the wrong file's contents. Nothing is cached between calls.
 */
export function readTreeAtRef(repoRoot: string, ref: string, path: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>()
  const resolved = run(repoRoot, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])
  if (resolved.status !== 0) return files
  const commit = resolved.stdout.toString('utf8').trim()
  const listing = run(repoRoot, ['ls-tree', '-r', '-z', commit, '--', path], BATCH_BUFFER)
  if (listing.status !== 0)
    throw new Error(
      `git ls-tree -r ${commit} -- ${path} failed (${listing.status}): ${listing.stderr.trim()}`,
    )
  const idsByPath = new Map<string, string>()
  for (const record of listing.stdout.toString('utf8').split('\0')) {
    if (record === '') continue
    // `<mode> SP <type> SP <object> TAB <path>`
    const tab = record.indexOf('\t')
    const [, type, oid = ''] = record.slice(0, tab).split(' ')
    const file = record.slice(tab + 1)
    if (type !== 'blob')
      throw new Error(`${ref}: ${file} is a ${type}, not a file, and cannot be read from the tree`)
    idsByPath.set(file, oid)
  }
  const distinct = [...new Set(idsByPath.values())]
  const answers = catFile(repoRoot, distinct, '--batch')
  if (answers === null) throw new Error(`git cat-file --batch failed reading ${ref}:${path}`)
  const algorithm = objectHash(commit)
  const blobs = new Map<string, Buffer>()
  distinct.forEach((oid, i) => {
    const answer = answers[i]
    if (answer?.found !== true || answer.type !== 'blob' || answer.oid !== oid)
      throw new Error(`${ref}: git cat-file did not answer blob ${oid} as asked`)
    const computed = createHash(algorithm)
      .update(`blob ${answer.bytes.length}\0`)
      .update(answer.bytes)
      .digest('hex')
    if (computed !== oid)
      throw new Error(`${ref}: the bytes read for blob ${oid} hash to ${computed}`)
    blobs.set(oid, answer.bytes)
  })
  for (const [file, oid] of idsByPath) files.set(file, blobs.get(oid) as Buffer)
  return files
}

/**
 * The hash a repository names its objects with, from the length of one id:
 * 40 hex digits for SHA-1, 64 for SHA-256. Anything else is refused rather than
 * guessed, because every blob read is verified against it.
 */
function objectHash(oid: string): 'sha1' | 'sha256' {
  if (/^[0-9a-f]{40}$/.test(oid)) return 'sha1'
  if (/^[0-9a-f]{64}$/.test(oid)) return 'sha256'
  throw new Error(`${oid} is not a SHA-1 or SHA-256 object id`)
}

/** True when `tag` names a tag in this repository. */
export function tagExists(repoRoot: string, tag: string): boolean {
  const { status, stderr } = run(repoRoot, ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`])
  if (status === 0) return true
  if (status === 1) return false
  throw new Error(`git rev-parse refs/tags/${tag} failed (${status}): ${stderr.trim()}`)
}

/** Throw unless `ref` resolves to a commit. The guard before reading anything at it. */
export function assertCommit(repoRoot: string, ref: string): string {
  return git(repoRoot, ['rev-parse', '--verify', `${ref}^{commit}`])
}

/**
 * Whether commit `a` is an ancestor of (or equal to) commit `b`.
 *
 * `merge-base --is-ancestor` answers 0 or 1; anything else (a ref that does
 * not resolve, a corrupt object) is an error, not a "no".
 */
export function isAncestor(repoRoot: string, a: string, b: string): boolean {
  const { status, stderr } = run(repoRoot, ['merge-base', '--is-ancestor', a, b])
  if (status === 0) return true
  if (status === 1) return false
  throw new Error(`git merge-base --is-ancestor ${a} ${b} failed (${status}): ${stderr.trim()}`)
}

/**
 * Git's tree id for a directory as of a ref, or null when the ref does not carry
 * that path as a directory.
 *
 * The ref must exist: a missing ref throws rather than reading as "no tree",
 * because the caller would otherwise report a moved directory for what is a
 * tag that was never fetched.
 *
 * One `cat-file --batch-check` answers both: whether the ref peels to a commit,
 * and what the path names at it.
 */
export function treeId(repoRoot: string, ref: string, path: string): string | null {
  const spec = `${ref}:${path}`
  const answers = catFile(repoRoot, [`${ref}^{commit}`, spec], '--batch-check')
  if (answers === null) throw new Error(`git cat-file --batch-check ${spec} could not be run here`)
  const [commit, tree] = answers
  if (commit?.found !== true || commit.type !== 'commit')
    throw new Error(`git rev-parse --verify ${ref}^{commit} failed: ${ref} is not a commit here`)
  return tree?.found === true && tree.type === 'tree' ? tree.oid : null
}

/** Whether the working tree or the index differs from HEAD anywhere under `path`. */
export function isDirty(repoRoot: string, path: string): boolean {
  return git(repoRoot, ['status', '--porcelain', '--untracked-files=all', '--', path]) !== ''
}

export interface LogEntry {
  readonly sha: string
  readonly subject: string
  readonly body: string
}

/**
 * The non-merge commits reachable from `to` and not from `from` that touch
 * `path`, newest first. A commit that touches only `without` is left out.
 *
 * Merge commits are left out on purpose: a merge carries no change of its own
 * that a conventional-commit reader would classify, and release-please skips
 * them too.
 */
export function logRange(
  repoRoot: string,
  from: string,
  to: string,
  paths: readonly string[],
  without: readonly string[] = [],
): LogEntry[] {
  assertCommit(repoRoot, from)
  assertCommit(repoRoot, to)
  const { status, stdout, stderr } = run(repoRoot, [
    'log',
    '--no-merges',
    '--format=%H%x00%s%x00%b%x1e',
    `${from}..${to}`,
    '--',
    ...paths,
    ...without.map((excluded) => `:(exclude)${excluded}`),
  ])
  if (status !== 0) {
    throw new Error(
      `git log ${from}..${to} -- ${paths.join(' ')} failed (${status}): ${stderr.trim()}`,
    )
  }
  const entries: LogEntry[] = []
  for (const record of stdout.toString('utf8').split('\x1e')) {
    const trimmed = record.replace(/^\n+/, '')
    if (trimmed === '') continue
    const [sha = '', subject = '', body = ''] = trimmed.split('\0')
    entries.push({ sha, subject, body: body.trimEnd() })
  }
  return entries
}
