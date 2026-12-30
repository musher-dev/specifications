// cspell:ignore worktree
/**
 * The environment git runs in: neutralised, yet still able to open the
 * repository it was pointed at when another user owns that directory.
 */
import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { FixtureRepo } from '../testing/fixture.ts'
import {
  archiveAtRef,
  git,
  gitEnvironment,
  listTreeFiles,
  logRange,
  parseBatch,
  readBlobAtRef,
  readTreeAtRef,
  ShortBatchRead,
  treeId,
} from './git.ts'

describe('gitEnvironment', () => {
  test('ignores the global and system config', () => {
    const env = gitEnvironment('.')
    expect(env.GIT_CONFIG_GLOBAL).toBe('/dev/null')
    expect(env.GIT_CONFIG_SYSTEM).toBe('/dev/null')
  })

  test('trusts exactly the repository it was given', () => {
    const env = gitEnvironment('some/repo')
    expect(env.GIT_CONFIG_COUNT).toBe('1')
    expect(env.GIT_CONFIG_KEY_0).toBe('safe.directory')
    expect(env.GIT_CONFIG_VALUE_0).toBe(resolve('some/repo'))
  })

  test('the trust reaches git, and is the only safe.directory it sees', () => {
    // Ownership cannot be faked without root, so this proves the next best
    // thing: git reads the exception from command scope, where it is honoured.
    const fx = new FixtureRepo()
    try {
      expect(git(fx.root, ['config', '--get-all', 'safe.directory'])).toBe(resolve(fx.root))
    } finally {
      fx.cleanup()
    }
  })
})

test('repository overrides are removed without mutating the caller environment', () => {
  const inherited = {
    PATH: '/usr/bin',
    GIT_SSH_COMMAND: 'ssh -F fixture-config',
    GIT_DIR: '/caller/.git',
    GIT_WORK_TREE: '/caller',
    GIT_COMMON_DIR: '/caller/.git',
    GIT_INDEX_FILE: '/caller/index',
    GIT_OBJECT_DIRECTORY: '/caller/objects',
    GIT_ALTERNATE_OBJECT_DIRECTORIES: '/caller/alternate',
    GIT_QUARANTINE_PATH: '/caller/quarantine',
    GIT_CONFIG: '/caller/config',
    GIT_CONFIG_PARAMETERS: "'core.bare=true'",
    GIT_CONFIG_COUNT: '3',
    GIT_CONFIG_KEY_2: 'core.bare',
    GIT_CONFIG_VALUE_2: 'true',
    GIT_NAMESPACE: 'caller',
    GIT_PREFIX: 'caller/',
    GIT_TEMPLATE_DIR: '/caller/template',
    GIT_SHALLOW_FILE: '/caller/shallow',
    GIT_REPLACE_REF_BASE: 'refs/caller/',
  }
  const env = gitEnvironment('/fixture', inherited)
  for (const key of Object.keys(inherited)) {
    if (key === 'PATH' || key === 'GIT_SSH_COMMAND' || key === 'GIT_CONFIG_COUNT') continue
    expect(env[key]).toBeUndefined()
  }
  expect(env.GIT_CONFIG_COUNT).toBe('1')
  expect(env.PATH).toBe(inherited.PATH)
  expect(env.GIT_SSH_COMMAND).toBe(inherited.GIT_SSH_COMMAND)
  expect(inherited.GIT_DIR).toBe('/caller/.git')
})

test('hook Git environment cannot redirect fixture commits, tags, index or configuration', () => {
  const original = new FixtureRepo()
  try {
    original.writeFile('tracked.txt', 'original\n')
    original.commit('original commit')
    original.tag('original-tag')
    original.writeFile('staged.txt', 'preserve this staged file\n')
    git(original.root, ['add', 'staged.txt'])
    const gitDir = join(original.root, '.git')
    const before = {
      refs: git(original.root, ['show-ref']),
      index: readFileSync(join(gitDir, 'index')),
      config: readFileSync(join(gitDir, 'config')),
      status: git(original.root, ['status', '--porcelain']),
    }
    // The polluted environment exists only in this child, never in the test
    // runner. A regression can damage only the disposable original fixture.
    const child = spawnSync(
      process.execPath,
      [
        '-e',
        `
      import { FixtureRepo } from ${JSON.stringify(pathToFileURL(resolve(import.meta.dir, '../testing/fixture.ts')).href)};
      import { git } from ${JSON.stringify(pathToFileURL(resolve(import.meta.dir, 'git.ts')).href)};
      const fixture = new FixtureRepo();
      try {
        fixture.writeFile('isolated.txt', 'fixture');
        fixture.commit('fixture commit');
        fixture.tag('fixture-tag');
        if (git(fixture.root, ['rev-parse', '--show-toplevel']) !== fixture.root) throw new Error('wrong repository');
        if (git(fixture.root, ['show', 'HEAD:isolated.txt']) !== 'fixture') throw new Error('wrong commit');
        if (git(fixture.root, ['tag', '--list']) !== 'fixture-tag') throw new Error('wrong tags');
        git(fixture.root, ['config', '--local', 'core.bare', 'true']);
        if (git(fixture.root, ['config', '--local', '--get', 'core.bare']) !== 'true') throw new Error('wrong local config');
      } finally { fixture.cleanup(); }
    `,
      ],
      {
        cwd: original.root,
        env: {
          ...process.env,
          GIT_DIR: gitDir,
          GIT_WORK_TREE: original.root,
          GIT_COMMON_DIR: gitDir,
          GIT_INDEX_FILE: join(gitDir, 'index'),
          GIT_OBJECT_DIRECTORY: join(gitDir, 'objects'),
          GIT_ALTERNATE_OBJECT_DIRECTORIES: join(gitDir, 'objects'),
          GIT_CONFIG: join(gitDir, 'config'),
          GIT_CONFIG_PARAMETERS: "'core.bare=true'",
          GIT_CONFIG_COUNT: '2',
          GIT_CONFIG_KEY_0: 'core.worktree',
          GIT_CONFIG_VALUE_0: original.root,
          GIT_CONFIG_KEY_1: 'core.bare',
          GIT_CONFIG_VALUE_1: 'true',
          GIT_NAMESPACE: 'hook-namespace',
          GIT_PREFIX: 'hook-prefix/',
        },
        encoding: 'utf8',
      },
    )
    expect(child.stderr).toBe('')
    expect(child.status).toBe(0)
    expect(git(original.root, ['show-ref'])).toBe(before.refs)
    expect(readFileSync(join(gitDir, 'index')).equals(before.index)).toBe(true)
    expect(readFileSync(join(gitDir, 'config')).equals(before.config)).toBe(true)
    expect(git(original.root, ['status', '--porcelain'])).toBe(before.status)
    expect(git(original.root, ['config', '--local', '--get', 'core.bare'])).toBe('false')
  } finally {
    original.cleanup()
  }
})

describe('readBlobAtRef', () => {
  test('returns every byte of a blob larger than a pipe buffer', () => {
    const fixture = new FixtureRepo()
    try {
      // 200 KiB, several times any pipe or read-chunk size, with a line number
      // on every line so a short read cannot equal the original by accident.
      const lines = Array.from({ length: 4096 }, (_, i) => `line ${i} ${'x'.repeat(40)}`)
      const contents = `${lines.join('\n')}\n`
      fixture.writeFile('large.md', contents)
      fixture.commit('large blob')
      expect(readBlobAtRef(fixture.root, 'HEAD', 'large.md')?.toString('utf8')).toBe(contents)
    } finally {
      fixture.cleanup()
    }
  })

  test('returns null for a path the ref does not carry', () => {
    const fixture = new FixtureRepo()
    try {
      fixture.writeFile('present.md', 'here\n')
      fixture.commit('one file')
      expect(readBlobAtRef(fixture.root, 'HEAD', 'absent.md')).toBeNull()
    } finally {
      fixture.cleanup()
    }
  })

  test('returns null for a path that is a directory at the ref', () => {
    // requireAtRef in lib/layout.ts reads a path as a blob first and lists it as
    // a tree only when that answers null, so a directory must never read as bytes.
    const fixture = new FixtureRepo()
    try {
      fixture.writeFile('dir/inner.md', 'inside\n')
      fixture.commit('a directory')
      expect(readBlobAtRef(fixture.root, 'HEAD', 'dir')).toBeNull()
      expect(readBlobAtRef(fixture.root, 'HEAD', 'dir/inner.md')?.toString('utf8')).toBe('inside\n')
    } finally {
      fixture.cleanup()
    }
  })

  test('returns null for a ref the repository does not carry', () => {
    const fixture = new FixtureRepo()
    try {
      fixture.writeFile('present.md', 'here\n')
      fixture.commit('one file')
      expect(readBlobAtRef(fixture.root, 'never-created', 'present.md')).toBeNull()
    } finally {
      fixture.cleanup()
    }
  })

  /**
   * A git on PATH that runs the real one and drops the last bytes of every read
   * of an object's contents: `cat-file blob` and `cat-file --batch`, never a
   * size query. With `once`, only the first such read is short.
   */
  function withShortReads<T>(once: boolean, body: () => T): T {
    const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim()
    // The real git runs on the PATH it was found on, so a wrapper that looks
    // for the next git on PATH (as a dev container's may) never finds this one.
    const path = process.env.PATH
    const dir = mkdtempSync(join(tmpdir(), 'musher-short-git-'))
    const marker = join(dir, 'truncated')
    writeFileSync(
      join(dir, 'git'),
      [
        '#!/bin/sh',
        'short=no',
        'for arg in "$@"; do',
        '  case "$arg" in blob|--batch) short=yes ;; esac',
        'done',
        `if [ "$short" = yes ] && { [ ${once ? 1 : 0} = 0 ] || [ ! -e '${marker}' ]; }; then`,
        `  : > '${marker}'`,
        `  PATH='${path}' '${real}' "$@" | head -c -2`,
        '  exit 0',
        'fi',
        `PATH='${path}' exec '${real}' "$@"`,
        '',
      ].join('\n'),
    )
    chmodSync(join(dir, 'git'), 0o755)
    process.env.PATH = `${dir}:${path ?? ''}`
    try {
      return body()
    } finally {
      process.env.PATH = path
      rmSync(dir, { recursive: true, force: true })
    }
  }

  test('never returns a read shorter than the size git records for the blob', () => {
    const fixture = new FixtureRepo()
    try {
      fixture.writeFile('short.md', 'every byte of this matters\n')
      fixture.commit('one file')
      expect(() =>
        withShortReads(false, () => readBlobAtRef(fixture.root, 'HEAD', 'short.md')),
      ).toThrow(/bytes/)
    } finally {
      fixture.cleanup()
    }
  })

  test('retries a short read, and returns the blob once a read is whole', () => {
    const fixture = new FixtureRepo()
    try {
      fixture.writeFile('short.md', 'every byte of this matters\n')
      fixture.commit('one file')
      const bytes = withShortReads(true, () => readBlobAtRef(fixture.root, 'HEAD', 'short.md'))
      expect(bytes?.toString('utf8')).toBe('every byte of this matters\n')
    } finally {
      fixture.cleanup()
    }
  })
})

describe('archiveAtRef', () => {
  test('archives the paths as of the ref, and is null for a ref git cannot resolve', () => {
    const fixture = new FixtureRepo()
    try {
      fixture.writeFile('kept/a.md', 'archived\n')
      fixture.writeFile('other/b.md', 'left out\n')
      fixture.commit('two directories')
      fixture.writeFile('kept/a.md', 'a later edit\n')
      const archive = archiveAtRef(fixture.root, 'HEAD', ['kept'])
      if (archive === null) throw new Error('git archive produced nothing')
      const listing = spawnSync('tar', ['-t'], { input: archive })
      expect(listing.stdout.toString('utf8').trim().split('\n')).toEqual(['kept/', 'kept/a.md'])
      const content = spawnSync('tar', ['-xO', 'kept/a.md'], { input: archive })
      expect(content.stdout.toString('utf8')).toBe('archived\n')
      expect(archiveAtRef(fixture.root, 'never-created', ['kept'])).toBeNull()
    } finally {
      fixture.cleanup()
    }
  })
})

describe('readTreeAtRef', () => {
  test('reads every file under a path with its bytes, as listTreeFiles lists them', () => {
    const fixture = new FixtureRepo()
    try {
      fixture.writeFile('corpus/a.md', 'same\n')
      fixture.writeFile('corpus/deep/b.md', 'same\n')
      fixture.writeFile('odd/a name\nwith a newline.md', 'odd\n')
      fixture.writeFile('corpus-sibling/c.md', 'not under corpus\n')
      fixture.commit('a corpus')
      fixture.writeFile('corpus/a.md', 'a later edit\n')
      fixture.commit('an edit')
      const files = readTreeAtRef(fixture.root, 'HEAD~1', 'corpus')
      expect([...files.keys()]).toEqual(listTreeFiles(fixture.root, 'HEAD~1', 'corpus'))
      expect(
        Object.fromEntries([...files].map(([path, bytes]) => [path, bytes.toString()])),
      ).toEqual({
        'corpus/a.md': 'same\n',
        'corpus/deep/b.md': 'same\n',
      })
      // -z, so a name git would quote comes back verbatim.
      expect([...readTreeAtRef(fixture.root, 'HEAD', 'odd').keys()]).toEqual([
        'odd/a name\nwith a newline.md',
      ])
    } finally {
      fixture.cleanup()
    }
  })

  test('maps a file to itself, and is empty for a ref or path git cannot resolve', () => {
    const fixture = new FixtureRepo()
    try {
      fixture.writeFile('one.md', 'one\n')
      fixture.commit('one file')
      expect([...readTreeAtRef(fixture.root, 'HEAD', 'one.md').keys()]).toEqual(['one.md'])
      expect(readTreeAtRef(fixture.root, 'HEAD', 'absent').size).toBe(0)
      expect(readTreeAtRef(fixture.root, 'never-created', 'one.md').size).toBe(0)
    } finally {
      fixture.cleanup()
    }
  })
})

describe('treeId', () => {
  test('names a directory, is null for a file or an absent path, and throws for a missing ref', () => {
    const fixture = new FixtureRepo()
    try {
      fixture.writeFile('dir/a.md', 'a\n')
      fixture.commit('a directory')
      expect(treeId(fixture.root, 'HEAD', 'dir')).toBe(git(fixture.root, ['rev-parse', 'HEAD:dir']))
      expect(treeId(fixture.root, 'HEAD', 'dir/a.md')).toBeNull()
      expect(treeId(fixture.root, 'HEAD', 'absent')).toBeNull()
      expect(() => treeId(fixture.root, 'never-created', 'dir')).toThrow('never-created')
    } finally {
      fixture.cleanup()
    }
  })
})

describe('parseBatch', () => {
  const oid = 'a'.repeat(40)
  const answer = (contents: string): Buffer =>
    Buffer.from(`${oid} blob ${Buffer.byteLength(contents)}\0${contents}\0`)

  test('splits one answer per name, and reads a missing name as absent', () => {
    const output = Buffer.concat([answer('one\n'), Buffer.from('HEAD:x missing\0'), answer('')])
    const parsed = parseBatch(output, 3, true)
    expect(parsed.map((a) => (a.found ? a.bytes.toString() : a.answer))).toEqual([
      'one\n',
      'HEAD:x missing',
      '',
    ])
  })

  test('refuses output that ends early, or carries more than was asked for', () => {
    const whole = answer('every byte\n')
    for (let cut = 1; cut < whole.length; cut++)
      expect(() => parseBatch(whole.subarray(0, whole.length - cut), 1, true)).toThrow(
        ShortBatchRead,
      )
    expect(() => parseBatch(Buffer.concat([whole, Buffer.from('x')]), 1, true)).toThrow(
      'beyond its last answer',
    )
    expect(() => parseBatch(Buffer.from(`${oid} blob 2\0abc\0`), 1, true)).toThrow('framed')
  })
})

describe('logRange', () => {
  test('lists a commit that touches the path, unless it touches only what is left out', () => {
    const fx = new FixtureRepo()
    try {
      fx.writeFile('family/spec.md', 'a\n')
      fx.commit('feat: a')
      fx.tag('start')
      fx.writeFile('family/README.md', 'b\n')
      fx.commit('docs: the README alone')
      fx.writeFile('family/README.md', 'c\n')
      fx.writeFile('family/spec.md', 'c\n')
      fx.commit('fix: both')
      fx.writeFile('elsewhere.md', 'd\n')
      fx.commit('fix: neither')

      const subjects = (without?: string[]) =>
        logRange(fx.root, 'start', 'HEAD', ['family'], without).map(({ subject }) => subject)
      expect(subjects()).toEqual(['fix: both', 'docs: the README alone'])
      expect(subjects(['family/README.md'])).toEqual(['fix: both'])
    } finally {
      fx.cleanup()
    }
  })
})
