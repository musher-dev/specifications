/**
 * Structural integrity checks over the authored schema modules.
 *
 * Runs before bundling, so a malformed module is reported as a module problem
 * rather than as a confusing bundler crash.
 */
import { existsSync } from 'node:fs'
import { relative } from 'node:path'
import Ajv2020 from 'ajv/dist/2020.js'
import { type FamilyBindings, readBindings } from '../lib/bindings.ts'
import {
  discoverFamilies,
  type Failures,
  type Family,
  familyPaths,
  inRepo,
  interfaceSchemaFiles,
  interfaceUrl,
  isObject,
  type Json,
  METASCHEMA,
  readJson,
  relativeToRepo,
  SCHEMA_ORIGIN,
  sourceModules,
  walkObjects,
} from '../lib/layout.ts'
import { readManifest, UNRELEASED_VERSION } from '../publication/releases.ts'

const DEFS_NAME = /^[A-Z][A-Za-z0-9]*$/
const MODULE_NAME = /^[a-z][a-z0-9-]*\.schema\.json$/
const SEEDED_AFFIX = /^Seed|Request$/

/**
 * Lint every family's authored modules into `failures`.
 *
 * A family with no authored schema is skipped without a word: core has none by
 * design, and a kind family that has not authored one yet has nothing to lint.
 * Core carrying a `schemas/` at all is the one failure such a family can raise.
 */
export function lintFamilies(
  repoRoot: string,
  failures: Failures,
): { moduleCount: number; familyCount: number } {
  const families = discoverFamilies(repoRoot)
  const seenIds = new Map<string, string>()
  const manifest = readManifest(repoRoot)
  let moduleCount = 0

  for (const family of families) {
    checkMajor(family, manifest, failures)
    moduleCount += lintInterfaces(family, seenIds, failures)
    if (family.role === 'core') {
      checkCoreHasNoSchema(family, failures)
      continue
    }
    if (!family.hasSchema) continue

    const modules = sourceModules(family)
    if (modules.length === 0) {
      console.log(`  · ${family.name}/${family.major}: no modules authored yet`)
      continue
    }

    const hasRoot = modules.some((m) => m.endsWith(`/${family.name}.schema.json`))
    if (!hasRoot) {
      failures.add(
        `${family.name}/${family.major}: no entry-point module; expected ` +
          `${familyPaths(family.name, family.major, family.repoRoot).src}/${family.name}.schema.json`,
      )
    }

    // One module per family is the supported configuration, and the bundler
    // refuses a second. Embedding one is not a copy: an embedded module keeps
    // its `$id`, which makes it a separate schema resource under 2020-12, so
    // its `$defs` must stay inside it. Hoisted to the bundle root, an internal
    // `#/$defs/Foo` would resolve against the module's own base URI and find
    // nothing, and `assertSelfContained` would not notice: that check is
    // lexical and resolves against the root's `$defs`, where `Foo` does exist.
    // The result would be a bundle that passes every gate and no validator can
    // resolve.
    //
    // Lifting this needs a bundler that embeds correctly, a fixture exercising
    // exactly that shape, and two independent validators agreeing on the
    // output. Saying so here is better than discovering it in a published
    // bundle.
    if (modules.length > 1) {
      failures.add(
        `${family.name}/${family.major}: ${modules.length} source modules, but the ` +
          'bundler builds a family from one. Embedding a second would need its $defs ' +
          'kept under its own $id. See tools/src/schema/lint.ts.',
      )
    }

    for (const path of modules) {
      moduleCount += 1
      const rel = relativeToRepo(path)
      const fileName = path.split('/').pop() ?? ''

      if (!MODULE_NAME.test(fileName)) {
        failures.add(`${rel}: filename must be <concept>.schema.json, lowercase kebab-case`)
      }

      let doc: Json
      try {
        doc = readJson(path)
      } catch (error) {
        failures.add(`${rel}: not valid JSON: ${(error as Error).message}`)
        continue
      }

      if (!isObject(doc)) {
        failures.add(`${rel}: root must be an object`)
        continue
      }

      checkDialect(doc, rel, failures)
      checkId(doc, rel, family.name, family.major, seenIds, failures)
      checkRefs(doc, rel, failures)
      checkClosedObjects(doc, rel, failures)
      checkDefsNames(doc, rel, failures)
      checkDefsPointers(doc, rel, failures)
      checkTitlePlacement(doc, rel, failures)
      checkExtensionKeywords(doc, rel, failures)
      checkPatternPortability(doc, rel, failures)
      checkNoUnfinishedText(doc, rel, failures)
      checkMetaValid(doc, rel, failures)
      checkAnnotationsValidate(doc, rel, failures)
      if (fileName === `${family.name}.schema.json`) {
        checkEnvelope(doc, rel, family, readBindings(family), failures)
      }
    }
  }

  return { moduleCount, familyCount: families.length }
}

/**
 * The version release-please records agrees with the major version the title of
 * `spec.md` declares (docs/adr/0089 §2). `checkId` and `checkEnvelope` hold each
 * `$id` and the accepted `specVersion` to it, and `discoverFamilies` refuses a
 * title that declares none.
 *
 * A recorded version may be of an earlier major, which is a new major waiting for
 * its first release. One of a later major is a breaking change released from
 * prose that still declares the old one.
 *
 * A manifest that names a pack records no version of a family, so there is
 * nothing to compare: `assertFollows` holds a pack's version to every major in it.
 */
export function checkMajor(
  family: Family,
  manifest: { readonly [dir: string]: string },
  failures: Failures,
): void {
  const paths = familyPaths(family.name, family.major, family.repoRoot)
  const version = manifest[paths.manifestKey]
  if (version === undefined || version === UNRELEASED_VERSION) return
  if (Number(version.split('.')[0]) > Number(family.major.slice(1))) {
    failures.add(
      `${paths.manifestKey}: release-please records ${version}, and ${paths.spec} declares ` +
        `${family.major}. A breaking change to a specification begins a new major version, ` +
        'which its title declares first.',
    )
  }
}

/**
 * Core ships no document schema (docs/adr/0022), so it carries no `schemas/`.
 *
 * A core document schema would either enumerate every `kind`, gating each new
 * family on a core release, or leave the envelope open, which the closed-object
 * rule forbids and which would duplicate every family bundle. Each kind
 * family's root expresses the envelope instead, and `checkEnvelope` holds them
 * to it. What core does publish as JSON Schema describes what is not a
 * document, such as its registries, and lives in `interfaces/`, which
 * `lintInterfaces` checks (docs/adr/0043).
 */
export function checkCoreHasNoSchema(family: Family, failures: Failures): void {
  if (!existsSync(family.schemasDir)) return
  failures.add(
    `${familyPaths(family.name, family.major, family.repoRoot).schemas}: core ships no document schema, ADR 0022. ` +
      "The envelope is expressed by each kind family's root schema, and core's interface " +
      `schemas belong in ${familyPaths(family.name, family.major, family.repoRoot).interfaces}/.`,
  )
}

/**
 * Lint a family version's interface schemas: the JSON Schemas under
 * `interfaces/` of what is not an authored document (docs/adr/0043). Each is
 * published as it is written, never bundled, so each must already be what a
 * bundle is: 2020-12, the `$id` it is served at, every reference inside the
 * file, and every object closed. Returns how many it checked.
 */
export function lintInterfaces(
  family: Family,
  seenIds: Map<string, string>,
  failures: Failures,
): number {
  const files = interfaceSchemaFiles(family)
  const { interfaces } = familyPaths(family.name, family.major, family.repoRoot)
  for (const path of files) {
    const rel = relativeToRepo(path)
    if (!MODULE_NAME.test(path.split('/').pop() ?? '')) {
      failures.add(`${rel}: filename must be <concept>.schema.json, lowercase kebab-case`)
    }
    let doc: Json
    try {
      doc = readJson(path)
    } catch (error) {
      failures.add(`${rel}: not valid JSON: ${(error as Error).message}`)
      continue
    }
    if (!isObject(doc)) {
      failures.add(`${rel}: root must be an object`)
      continue
    }
    checkDialect(doc, rel, failures)
    checkId(doc, rel, family.name, family.major, seenIds, failures)
    // The site serves the released file at this address, which its path gives it.
    const file = relative(inRepo(family.repoRoot, interfaces), path)
    const address = interfaceUrl(family.name, family.major, file)
    if (typeof doc.$id === 'string' && doc.$id !== address)
      failures.add(`${rel}: $id must be the address it is served at, ${address}, got ${doc.$id}`)
    checkRefs(doc, rel, failures)
    checkClosedObjects(doc, rel, failures)
    checkMetaValid(doc, rel, failures)
  }
  return files.length
}

const ENVELOPE_PROPERTIES = ['specVersion', 'kind', 'metadata', 'spec'] as const

/**
 * A kind family's root schema is the envelope core v2 §2 defines, and nothing
 * more: exactly `specVersion`, `kind`, `metadata` and `spec`, all required, the
 * object closed, `specVersion` admitting the family's own major and no other,
 * and `kind` a constant.
 *
 * `specVersion` is a single-value `enum` today, and `enum_to_const` in
 * tests/specifications/standards.ts explains why it must stay one: the validator maps `enum` and
 * `const` to different codes. A `const` is accepted here as the same statement,
 * so this check describes the envelope rather than re-deciding that choice.
 *
 * `kind.const` must equal the `kind` the family's §2 binds. A spec with no
 * bindings tables yet skips only that comparison; every kind family in the
 * working tree binds its parameters, so the comparison runs for each.
 */
export function checkEnvelope(
  doc: { [k: string]: Json },
  rel: string,
  family: { readonly name: string; readonly major: string },
  bindings: FamilyBindings | null,
  failures: Failures,
): void {
  const where = `${rel}: the envelope`
  const expected = [...ENVELOPE_PROPERTIES].sort()

  const properties = isObject(doc.properties) ? doc.properties : {}
  const declared = Object.keys(properties).sort()
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.add(
      `${where} must declare exactly ${ENVELOPE_PROPERTIES.join(', ')} at the root, ` +
        `got ${declared.length === 0 ? 'none' : declared.join(', ')}`,
    )
  }

  const required = Array.isArray(doc.required)
    ? doc.required.filter((r): r is string => typeof r === 'string').sort()
    : []
  if (JSON.stringify(required) !== JSON.stringify(expected)) {
    failures.add(
      `${where} must require exactly ${ENVELOPE_PROPERTIES.join(', ')}, ` +
        `got ${required.length === 0 ? 'none' : required.join(', ')}`,
    )
  }

  if (doc.additionalProperties !== false) {
    failures.add(`${where} must set "additionalProperties": false at the root`)
  }

  const specVersion = properties.specVersion
  const versions = !isObject(specVersion)
    ? null
    : Array.isArray(specVersion.enum)
      ? specVersion.enum
      : 'const' in specVersion
        ? [specVersion.const as Json]
        : null
  if (versions === null || versions.length !== 1 || versions[0] !== family.major) {
    failures.add(
      `${where}: specVersion must admit exactly "${family.major}" (the family's major) ` +
        `as a one-value enum or a const, got ${JSON.stringify(versions)}`,
    )
  }

  const kind = properties.kind
  const constant = isObject(kind) && typeof kind.const === 'string' ? kind.const : null
  if (constant === null) {
    failures.add(`${where}: kind must be a string const`)
  } else if (bindings !== null && constant !== bindings.kind) {
    failures.add(
      `${where}: kind is "${constant}", but ${family.name}/${family.major} spec.md §2 ` +
        `binds "${bindings.kind}"`,
    )
  }
}

function checkDialect(doc: { [k: string]: Json }, rel: string, failures: Failures): void {
  if (doc.$schema !== METASCHEMA) {
    failures.add(`${rel}: $schema must be "${METASCHEMA}", got ${JSON.stringify(doc.$schema)}`)
  }
}

function checkId(
  doc: { [k: string]: Json },
  rel: string,
  family: string,
  major: string,
  seenIds: Map<string, string>,
  failures: Failures,
): void {
  const id = doc.$id
  if (typeof id !== 'string') {
    failures.add(`${rel}: $id is required and must be a string`)
    return
  }
  const prefix = `${SCHEMA_ORIGIN}/${family}/${major}/`
  if (!id.startsWith(prefix)) {
    failures.add(`${rel}: $id must start with ${prefix}, got ${id}`)
  }
  if (id.endsWith('/')) {
    failures.add(`${rel}: $id must not end with a trailing slash`)
  }
  const previous = seenIds.get(id)
  if (previous !== undefined) {
    failures.add(`${rel}: $id ${id} is already used by ${previous}`)
  } else {
    seenIds.set(id, rel)
  }
}

/**
 * Every reference must resolve inside the document. A published bundle that
 * reaches over the network breaks offline validation, stalls editors on a slow
 * origin, and hands every validator an SSRF primitive.
 */
function checkRefs(doc: { [k: string]: Json }, rel: string, failures: Failures): void {
  const defs = isObject(doc.$defs) ? doc.$defs : {}
  for (const { node } of walkObjects(doc)) {
    for (const keyword of ['$ref', '$dynamicRef'] as const) {
      const ref = node[keyword]
      if (typeof ref !== 'string') continue
      if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//')) {
        failures.add(`${rel}: remote ${keyword} is forbidden: ${ref}`)
        continue
      }
      if (keyword === '$dynamicRef') continue
      if (!ref.startsWith('#/$defs/')) {
        failures.add(`${rel}: ${keyword} must point into #/$defs/: ${ref}`)
        continue
      }
      const target = decodeURIComponent(ref.slice('#/$defs/'.length))
      if (!(target in defs)) {
        failures.add(`${rel}: ${keyword} ${ref} does not resolve: no $defs/${target}`)
      }
    }
  }
}

/**
 * Every object schema must close itself. `spec.md` §2 requires unknown
 * properties to be rejected "at every level", and JSON Schema only does that
 * where `additionalProperties: false` is written down. An omission validates a
 * typo'd optional key clean and silently falls back to the default.
 *
 * Only schemas that declare `properties` are records. A schema using
 * `additionalProperties` as a map value schema (`inputs`, `endpoints`,
 * `arguments`) declares no `properties` and is deliberately open, because its
 * keys are chosen by the document author.
 */
function checkClosedObjects(doc: { [k: string]: Json }, rel: string, failures: Failures): void {
  for (const { node, pointer } of walkObjects(doc)) {
    if (node.type !== 'object' || !isObject(node.properties)) continue
    if (node.additionalProperties === false) continue
    failures.add(
      `${rel}: ${pointer || '<root>'} declares properties but not ` +
        '"additionalProperties": false; unknown properties MUST be rejected at every level',
    )
  }
}

function checkDefsNames(doc: { [k: string]: Json }, rel: string, failures: Failures): void {
  if (!isObject(doc.$defs)) return
  for (const name of Object.keys(doc.$defs)) {
    if (!DEFS_NAME.test(name)) {
      failures.add(`${rel}: $defs/${name} must be UpperCamelCase`)
    }
    // The schemas were seeded from the platform's generated wire models, which
    // named things after the pipeline that produced them. A published document
    // contract has no authoring stage and no wire direction, so neither affix
    // describes anything a reader of this repository can act on.
    if (SEEDED_AFFIX.test(name)) {
      failures.add(
        `${rel}: $defs/${name} carries an implementation affix: "Seed" marks a ` +
          'platform authoring concept and "Request" a wire direction; name the concept instead',
      )
    }
  }
}

/**
 * `$ref` is not the only thing that can point into `$defs`. Any other string
 * value spelled as a `#/$defs/` pointer is one too, and a rename that misses it
 * leaves a pointer naming a definition that no longer exists: the document still
 * compiles, and every check above still passes.
 */
function checkDefsPointers(doc: { [k: string]: Json }, rel: string, failures: Failures): void {
  const defs = isObject(doc.$defs) ? doc.$defs : {}
  for (const { node, pointer } of walkObjects(doc)) {
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' || key === '$dynamicRef') continue // checkRefs owns these
      if (typeof value !== 'string' || !value.startsWith('#/$defs/')) continue
      const target = decodeURIComponent(value.slice('#/$defs/'.length))
      if (!(target in defs)) {
        failures.add(`${rel}: ${pointer}/${key} points at a missing $defs/${target}`)
      }
    }
  }
}

/**
 * `title` is authored, human-facing, and belongs only on a module root, that is,
 * the one an IDE schema picker and SchemaStore display.
 *
 * Below the root, every title this repository inherited was generator output: a
 * camelCase property name re-capitalised (`Specversion`, `Builderimage`), or a
 * `$defs` title echoing its own key. Editors render `title` *above*
 * `description`, so a title that only restates the key displaces the sentence
 * that carries the meaning. `spec.md` stays normative over both.
 */
function checkTitlePlacement(doc: { [k: string]: Json }, rel: string, failures: Failures): void {
  for (const { node, pointer } of walkObjects(doc)) {
    if (pointer === '' || typeof node.title !== 'string') continue
    failures.add(
      `${rel}: ${pointer} declares a "title", but only a module root may carry one; ` +
        'below it, describe the field in "description"',
    )
  }
}

function checkMetaValid(doc: { [k: string]: Json }, rel: string, failures: Failures): void {
  const ajv = strictAjv()
  try {
    ajv.compile(doc)
  } catch (error) {
    failures.add(`${rel}: not a valid JSON Schema 2020-12 document: ${(error as Error).message}`)
  }
}

/**
 * Every keyword this repository uses that JSON Schema 2020-12 does not define.
 *
 * All of them are annotations: they carry no assertion, and removing one would
 * not change what validates. They are listed here rather than waved through by
 * `strict: false`, because the point of strict mode is to catch a *misspelled*
 * keyword (`additionalPropertes`, `minimun`), which 2020-12 ignores silently
 * and which would leave a rule this repository believes it is enforcing doing
 * nothing at all. A document format that rejects unknown instance fields at
 * every level should hold its own schemas to the same standard.
 */
const EXTENSION_KEYWORDS = [
  'x-musher-grammar',
  // Names the key of a map-valued object, for documentation renderers. The
  // keys are chosen by the document author, so no schema can name them. It
  // sits on the `$def` that is the map's value type, or (where that value is
  // an inline scalar with no definition to carry it) on the map itself.
  'x-additionalPropertiesName',
] as const

export function strictAjv(): Ajv2020 {
  const ajv = new Ajv2020({
    strict: true,
    // `strictTypes` is Ajv's style opinion, not a correctness rule: it wants a
    // redundant `type` beside every `pattern` or `required`, including inside
    // an `if`/`then` whose containing schema has already fixed the type. Adding
    // those would edit the schemas to satisfy a linter rather than to say
    // anything new, and each edit is a chance to change what validates. What
    // strict mode is switched on for is `strictSchema` (the unknown-keyword
    // check that catches `additionalPropertes` or `minimun` silently doing
    // nothing), and that stays on.
    strictTypes: false,
    allErrors: true,
    // In 2020-12 `format` is an annotation unless the format-assertion
    // vocabulary is explicitly declared, and no Musher schema declares it. No
    // format library is registered, so any `format` keyword is collected as an
    // annotation and asserts nothing, which is the dialect's default
    // behaviour, not a shortcut. Declaring the vocabulary would be a breaking
    // change and needs an ADR.
    validateFormats: false,
  })
  for (const keyword of EXTENSION_KEYWORDS) {
    ajv.addKeyword({ keyword, metaSchema: {} })
  }
  return ajv
}

/**
 * Every `pattern` must compile everywhere, and in linear time.
 *
 * A published pattern is evaluated by validators this repository does not
 * control, in languages whose regex engines do not agree. Go and Rust use RE2,
 * which has no lookaround and no backreferences and refuses to compile one;
 * JavaScript and Python have both, and both can be made to backtrack
 * exponentially. A pattern using either is therefore two different rules (it
 * rejects a document on one implementation and fails to compile on another),
 * and it is the ReDoS surface SECURITY.md names.
 *
 * Several `$comment`s already assert a pattern is "lookahead-free, so it
 * compiles under RE2 as well as ECMA-262". This is that assertion enforced
 * rather than repeated.
 */
const LOOKAROUND = /\((\?=|\?!|\?<=|\?<!)/
const BACKREFERENCE = /\\[1-9]/

function checkPatternPortability(
  doc: { [k: string]: Json },
  rel: string,
  failures: Failures,
): void {
  for (const { node, pointer } of walkObjects(doc)) {
    for (const keyword of ['pattern', 'patternProperties'] as const) {
      const value = node[keyword]
      const patterns =
        keyword === 'pattern'
          ? typeof value === 'string'
            ? [value]
            : []
          : isObject(value)
            ? Object.keys(value)
            : []

      for (const pattern of patterns) {
        const where = `${rel}: ${pointer || '<root>'}/${keyword}`
        if (LOOKAROUND.test(pattern)) {
          failures.add(
            `${where} uses lookaround: ${pattern}. RE2 (Go, Rust) will not compile it, ` +
              'so the rule would differ between implementations.',
          )
        }
        if (BACKREFERENCE.test(pattern)) {
          failures.add(
            `${where} uses a backreference: ${pattern}. RE2 will not compile it, and ` +
              'backtracking engines can be made to run exponentially on one.',
          )
        }
        try {
          new RegExp(pattern, 'u')
        } catch (error) {
          failures.add(`${where} is not a valid regular expression: ${(error as Error).message}`)
        }
      }
    }
  }
}

/**
 * A released schema may not carry unfinished text.
 *
 * `description` is what an editor shows an author at the moment they are
 * writing the field. A `TODO` there is this repository telling every user of
 * every implementation that it has not decided yet, on a URL it has promised
 * never to change.
 */
const UNFINISHED = /\b(TODO|TBD|FIXME|XXX)\b/

function checkNoUnfinishedText(doc: { [k: string]: Json }, rel: string, failures: Failures): void {
  for (const { node, pointer } of walkObjects(doc)) {
    for (const keyword of ['title', 'description', '$comment'] as const) {
      const value = node[keyword]
      if (typeof value !== 'string' || !UNFINISHED.test(value)) continue
      failures.add(
        `${rel}: ${pointer || '<root>'}/${keyword} carries unfinished text; ` +
          'a released schema states the rule or omits the field.',
      )
    }
  }
}

/**
 * Every `default` and `examples` entry must satisfy the schema it sits in.
 *
 * Neither keyword asserts anything: a validator collects them as annotations
 * and never checks them, so a `default` that its own schema would reject is
 * invisible forever. It is also the most misleading kind of wrong, because an
 * editor offers it as a completion and generated documentation prints it as
 * the value you get if you say nothing.
 *
 * Checked by compiling the module and asking Ajv for the subschema at each
 * pointer, which is what makes a `$ref` into `$defs` resolve the same way it
 * will for a consumer.
 */
function checkAnnotationsValidate(
  doc: { [k: string]: Json },
  rel: string,
  failures: Failures,
): void {
  const id = typeof doc.$id === 'string' ? doc.$id : undefined
  if (id === undefined) return

  const ajv = strictAjv()
  try {
    ajv.compile(doc)
  } catch {
    // checkMetaValid already reported this; nothing further to say.
    return
  }

  for (const { node, pointer } of walkObjects(doc)) {
    const hasDefault = 'default' in node
    const examples = Array.isArray(node.examples) ? node.examples : []
    if (!hasDefault && examples.length === 0) continue

    let validate: ReturnType<typeof ajv.getSchema>
    try {
      validate = ajv.getSchema(`${id}#${pointer}`)
    } catch {
      continue
    }
    if (validate === undefined) continue

    if (hasDefault && !validate(node.default)) {
      failures.add(
        `${rel}: ${pointer || '<root>'}/default is ${JSON.stringify(node.default)}, which ` +
          `its own schema rejects: ${ajv.errorsText(validate.errors)}`,
      )
    }
    for (const [index, example] of examples.entries()) {
      if (validate(example)) continue
      failures.add(
        `${rel}: ${pointer || '<root>'}/examples/${index} is ${JSON.stringify(example)}, ` +
          `which its own schema rejects: ${ajv.errorsText(validate.errors)}`,
      )
    }
  }
}

/**
 * Nothing outside the allowlist may invent a keyword.
 *
 * Ajv's strict mode catches an unknown keyword where it can infer one is
 * intended, but it cannot distinguish "a Musher extension" from "a typo that
 * happens to look like one". Naming the permitted set makes adding an extension
 * a deliberate, reviewable act rather than a side effect.
 */
function checkExtensionKeywords(doc: { [k: string]: Json }, rel: string, failures: Failures): void {
  for (const { node, pointer } of walkObjects(doc)) {
    for (const key of Object.keys(node)) {
      if (!key.startsWith('x-')) continue
      if ((EXTENSION_KEYWORDS as readonly string[]).includes(key)) continue
      failures.add(
        `${rel}: ${pointer || '<root>'} declares "${key}", which is not an allowed ` +
          `extension. Permitted: ${EXTENSION_KEYWORDS.join(', ')}.`,
      )
    }
  }
}
