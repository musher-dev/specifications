/**
 * What the checks let pass, and why: every exemption held in code, in one file.
 *
 * An entry here is how a check is told to accept something it would refuse, so
 * this file has a code owner (docs/adr/0015): the change that needs an
 * exemption cannot also grant it unread. The rules with no requirement ID are
 * the one other list, `tests/specifications/unnumbered-rules.yaml`, owned too.
 *
 * An exemption either can never end, and its reason says why, or it is a gap
 * and expires. `UNPINNED_UNTIL` holds the gaps. Each other list says why its
 * entries stay.
 *
 * NON-NORMATIVE, like everything under tools/.
 */

/**
 * Diagnostic codes deliberately left without a fixture, and why. Every entry is
 * a claim a reviewer can check; the list is short on purpose. Empty, and a
 * code that needs one because a fixture is yet to be written is not a reason.
 */
export const UNCOVERED: ReadonlyMap<string, string> = new Map()

/**
 * Requirements no case can pin, and why not.
 *
 * Most are rules about what an *implementation* does (network access, what it
 * prints), which a document cannot exercise. These do not expire: what the
 * reason describes is out of any case's sight, whatever shape a fixture takes.
 * A rule a new fixture shape would reach belongs in `UNPINNED_UNTIL`.
 * docs/traceability.md shows each reason where a pinned rule shows its cases.
 */
export const UNPINNED: ReadonlyMap<string, string> = new Map([
  [
    'AGENT-CHARTER-001',
    'Which charter is in effect is decided by whoever reads the two, from free text; no ' +
      'validation phase or behavioural operation reads two charters together',
  ],
  [
    'AGENT-CHARTER-002',
    'Which of two limits is stricter is a judgement about free text, and whether an agent ' +
      'keeps to it shows only in what it does; no validation phase or behavioural operation ' +
      'observes either',
  ],
  [
    'AGENT-CHARTER-003',
    'What a host or a harness hands an agent is text to a model, which no validation phase or ' +
      'behavioural operation observes. That a briefing holds both charters, each in its own ' +
      'member, is pinned by tests/specifications/briefing.test.ts',
  ],
  [
    'COMPUTER-SEC-001',
    'That a template holds no credential binds its author. The schema has no field for one, and ' +
      'whether text in a name, a description or a path is a credential is a judgement no ' +
      'validation phase makes',
  ],
  [
    'MODEL-SEC-001',
    'That a model document holds no credential binds its author. The schema has no field for ' +
      'one, and whether text in a name, a summary or a use is a credential is a judgement no ' +
      'validation phase makes',
  ],
  [
    'DESK-ITEM-014',
    'Returning or closing the work of an agent that was removed or no longer staffs the desk, or ' +
      'of a closed desk, is an act of the host, decided from the identity it authenticated; the ' +
      'worklist operation applies actions by agents only and observes none of these',
  ],
  [
    'DESK-LIST-010',
    'Which agent may write a copy is decided by the host from the agent it authenticated; the ' +
      'worklist operation applies actions to one list and has no writer, number or send',
  ],
  [
    'DESK-LIST-011',
    'Becoming, replacing and ending a writer are acts between an agent and a host, and that no ' +
      'time limit ends one is the absence of an act; the worklist operation observes neither',
  ],
  [
    'DESK-LIST-015',
    'What the host changed itself, and what it tells the writer, are in no observation of the ' +
      'worklist operation',
  ],
  [
    'COMP-JOB-001',
    'When an unscheduled JOB runs (once per rollout, ordered against nothing), that its ' +
      'outcome is recorded, that it is not retried and that its failure blocks no other ' +
      "node's rollout are runtime obligations of the platform; no document phase or " +
      'behavioural operation observes a rollout',
  ],
  [
    'COMP-EP-007',
    "How the platform verifies an endpoint's certificate, that forwarded traffic and " +
      'probes share one policy and that it never falls back to a weaker one are runtime ' +
      'obligations of the proxy and the prober; no document phase or behavioural operation ' +
      'opens a connection',
  ],
  [
    'COMP-EP-011',
    'That probe credentials ride on probe requests and never on forwarded traffic is a ' +
      'runtime obligation of the proxy and the prober; no document phase or behavioural ' +
      'operation observes a request',
  ],
  [
    'COMP-JOB-004',
    'Skipping a run due while the previous one executes is a runtime obligation of the ' +
      'scheduler; no document phase or behavioural operation observes a run',
  ],
  [
    'COMP-JOB-008',
    "Counting a run's time limit from its command's start, stopping a run still executing " +
      "when it passes with the image's stop signal and at least 10 seconds before a forced " +
      'end, and recording it as failed whatever it then exits with, are runtime obligations ' +
      'of the platform; no document phase or behavioural operation observes a run. The limit ' +
      'it enforces is pinned where a document can break it (COMP-JOB-005, COMP-JOB-006)',
  ],
  [
    'BP-ACCESS-002',
    'Authenticating and authorizing a viewer before forwarding, and refusing when that ' +
      'state is unavailable, are runtime obligations of the platform edge; no document ' +
      'phase or behavioural operation observes a request',
  ],
  [
    'BP-ACCESS-003',
    'Removing inbound identity and forwarding headers, setting the identity header and ' +
      'preserving Host, Origin, Authorization and application cookies are runtime ' +
      'obligations of the proxy; no document phase or behavioural operation observes a request',
  ],
  [
    'BP-ACCESS-004',
    'That the trusted proxy CIDRs cover the observed peer and no other origin is a fact ' +
      "of the platform's network; resolution checks their grammar (BP-ACCESS-001) but no " +
      'operation observes a connection',
  ],
  [
    'BP-ACCESS-005',
    'Bounding how long an admitted connection outlives its authorization is a runtime ' +
      'obligation of the platform; no document phase or behavioural operation observes a ' +
      'connection',
  ],
  [
    'BP-ACCESS-006',
    "That one person has one subject across a deployment's identity modes and its " +
      'creator facts, and that a released email is verified, are facts of the platform ' +
      'identity service; resolution reads the facts it is given but cannot observe a person',
  ],
  [
    'BP-ACCESS-007',
    "Signing, audience and lifetime of a viewer assertion and the key set's retention are " +
      'runtime obligations of the platform edge; no document phase or behavioural operation ' +
      'observes a request or a key set',
  ],
  [
    'BP-ACCESS-008',
    'Registering redirect URIs, the authorization code flow, admission at the issuer and ' +
      'client revocation are runtime obligations of the platform OpenID Connect issuer; ' +
      'resolution checks the client registration it is given (BP-ACCESS-001) but no ' +
      'operation observes the issuer',
  ],
  [
    'BP-ACCESS-009',
    'Matching a request path against exempt paths, decoded once, and refusing to exempt one it ' +
      'could read two ways, an encoded % included, is a runtime obligation of the platform ' +
      'edge; the path grammar is pinned by component cases (COMP-EP-016), but no operation ' +
      'observes a request',
  ],
  [
    'BP-ACCESS-010',
    'Forwarding a bearer request without a viewer session, and identifying one with a ' +
      'session, is a runtime obligation of the platform edge; no document phase or ' +
      'behavioural operation observes a request',
  ],
  [
    'BP-ACCESS-011',
    'That a PRIVATE endpoint is reachable only from nodes of its own deployment, the ' +
      "platform's probing host and the consumers an export grant admits to it, at the " +
      'network level whatever DNS resolves, is a fact of the platform network; no document ' +
      'phase or behavioural operation opens a network connection',
  ],
  [
    'BP-EXPORT-006',
    "Admitting a granted consumer's traffic only to the exported endpoint, and refusing its " +
      'new connections within 4 seconds of a revoked grant or a withdrawn export, are facts ' +
      'of the platform network; no document phase or behavioural operation opens a network ' +
      'connection. What a resolution shows of a grant is pinned by BP-EXPORT-005',
  ],
  [
    'BP-EXPORT-007',
    "That a consumer keeps its import's facts until its own next rollout, and that an " +
      "exporter's rollout never changes a consumer's inputs, are runtime obligations of the " +
      'platform across two deployments; a behavioural operation resolves one deployment and ' +
      'observes no rollout',
  ],
  [
    'BP-EXPORT-008',
    'Refusing to delete an exporter whose export is imported unless forced, and withdrawing ' +
      'its exports when forced, are obligations of the platform API; no document phase or ' +
      'behavioural operation deletes a deployment. The withdrawn import a consumer then ' +
      'resolves is pinned by BP-EXPORT-005',
  ],
  [
    'BP-ACCESS-012',
    'That an exempt path takes effect only once a rollout that exempts it is active, or, ' +
      'without startAfter, once the node that exposes it is ready, and that exempt requests ' +
      'require sign-in until then, is a runtime obligation of the platform edge; no document ' +
      'phase or behavioural operation observes a request or a rollout',
  ],
  [
    'BP-ACCESS-014',
    'Issuing musher_role and musher_deployment_creator in a viewer assertion, an ID token and ' +
      'user information is a runtime obligation of the platform edge and its OpenID Connect ' +
      'issuer; no document phase or behavioural operation observes a token',
  ],
  [
    'BP-ACCESS-015',
    'Applying a rotated OIDC client secret as a rollout, and accepting the previous secret until ' +
      'it completes, are runtime obligations of the platform; no document phase or behavioural ' +
      'operation observes a rollout or the issuer',
  ],
  [
    'BP-ACCESS-017',
    'Matching a normalised request path exactly or by segment-bounded prefix, ' +
      'case-sensitively and without the query, is a runtime obligation of the platform edge; ' +
      'the exempt path forms are pinned by component cases (COMP-EP-021), but no operation ' +
      'observes a request',
  ],
  [
    'BP-ACCESS-018',
    'Checking a bearer token against the API key and its previous generation in constant time ' +
      'once the rollout is active, forwarding a match without identity headers, removing a ' +
      'matching Authorization header from every request and refusing any other request without ' +
      'a session, are runtime obligations of the platform edge; the apiKey declaration is pinned ' +
      'by blueprint cases (BP-ACCESS-016), but no operation observes a request',
  ],
  [
    'BP-HOST-001',
    'That every unmounted PUBLIC endpoint is allocated a hostname of its own is a fact of ' +
      'the platform edge; resolution reads the allocations it is given but no operation ' +
      'allocates one',
  ],
  [
    'BP-HOST-004',
    "Forwarding a request under a mount's normalised path to the mounted endpoint, path " +
      'unchanged, is a ' +
      'runtime obligation of the platform edge; the semantic phase pins what a mount may name ' +
      '(BP-HOST-003), but no operation observes a request',
  ],
  [
    'BP-HOST-005',
    "That one sign-in holds across a deployment's public hosts, and no other deployment's, and " +
      "reaches a cross-origin request only from the deployment's own origins, is " +
      'a runtime obligation of the platform edge; no document phase or behavioural operation ' +
      'observes a session',
  ],
  [
    'BP-ORDER-004',
    'Holding a node until the conditions its startAfter names hold, ending every wait when ' +
      'what it waits on succeeds, becomes ready or fails, reporting a node as waiting with ' +
      'what it waits on, and failing a rollout whose condition cannot hold are runtime ' +
      'obligations of the platform; the semantic phase pins what a document may name ' +
      '(BP-ORDER-002, BP-ORDER-003), but no operation observes a rollout',
  ],
  [
    'BP-ORDER-005',
    'When a rollout becomes active, every SERVICE and WORKER ready and every ordered or named ' +
      'job succeeded, that one whose job fails has failed and is never active, and that the ' +
      'previous rollout serves until then, are runtime observations of the platform; no ' +
      'document phase or behavioural operation observes a rollout',
  ],
  [
    'BP-PARAM-015',
    'That a deployment an organization API key creates takes the user who created the key ' +
      'as its creator, records the key, and refuses a key whose creator holds no role, is a fact ' +
      'of the platform identity service; resolution and validation ' +
      'read the creator facts they are given (BP-PARAM-011, BP-PARAM-016) but no operation ' +
      'observes a key',
  ],
  [
    'COMP-VOL-002',
    'That a non-shared volume is mounted into at most one replica at a time is a runtime ' +
      'obligation of the platform; no document phase or behavioural operation observes a mount',
  ],
  [
    'COMP-SEC-001',
    'That a workload trusts viewer identity headers only from a peer inside ' +
      'trustedProxyCIDRs is an obligation of the workload; no document phase or behavioural ' +
      'operation observes a workload',
  ],
  [
    'COMP-SEC-002',
    'That a workload verifies a viewer assertion before trusting it is an obligation of the ' +
      'workload; no document phase or behavioural operation observes a workload',
  ],
  [
    'COMP-BUILD-005',
    'That a build reads nothing of the source outside its context, symbolic links included, ' +
      'is a runtime obligation of the builder; the context grammar is pinned by component ' +
      'cases (COMP-BUILD-002), but no document phase or behavioural operation runs a build',
  ],
  [
    'COMP-BUILD-006',
    'How a build secret reaches a Dockerfile or buildpacks build, and that its value never ' +
      'reaches an image layer, provenance, the build log, the launch environment or the ' +
      'record, are runtime obligations of the builder; no document phase or behavioural ' +
      'operation runs a build',
  ],
  [
    'COMP-HEALTH-001',
    'When a replica has started and is ready, that no port but a declared endpoint is ' +
      'checked for binding, and that such a check is no stricter than the declared startup ' +
      'and readiness probes, are runtime obligations of the host agent; no document phase or ' +
      'behavioural operation observes a running process. The runtime test home is the host ' +
      "agent's integration suite (platform-api#1440); structural cases show an endpoint-less " +
      'WORKER is valid',
  ],
  [
    'COMP-ENVVAR-005',
    "That a workload starts with its image's environment overlaid by its input targets, and " +
      'that the runtime adds nothing but PATH, HOME or HOSTNAME where neither sets them, is a ' +
      'runtime obligation; a fixture carries no image, so resolution observes only the input ' +
      'targets (platform-api#1443)',
  ],
  [
    'COMP-PROBE-006',
    'How the prober runs a TCP, gRPC or exec probe, that it ends every process of an exec ' +
      'probe past its timeout and never overlaps two runs of one probe, that exec output and ' +
      'a header from a sensitive input stay sensitive, that probe headers ride on probes ' +
      'only, and that a header holding CR, LF or NUL or named as a viewer identity header is ' +
      'never sent are runtime obligations of the prober; viewer identity header names are ' +
      'the platform choice, so no document phase sees them, and no behavioural operation ' +
      'sends a request or runs a command',
  ],
  [
    'COMP-FILE-004',
    "A file's bytes, mode, owner, its placement afresh at every start as an overlay that " +
      'never writes into volume data, the owner and mode of the parent directories it ' +
      'creates, and its sensitivity are runtime obligations of the platform; no document ' +
      'phase or behavioural operation observes a container filesystem',
  ],
  [
    'COMP-DIR-004',
    "That a directory holds exactly its archive's content, extracted under the upload " +
      'archive rules, mounted read-only and afresh at every start as an overlay that never ' +
      'writes into volume data, with the owner and mode of the parent directories it ' +
      'creates, is a runtime obligation of the platform; a fixture carries no archive ' +
      'bytes, so the sources stage is pinned only on the digest (BP-RESOLVE-001)',
  ],
  [
    'COMP-COMPUTE-003',
    "That the platform never runs a workload on a profile below the component's minimum is " +
      "a platform obligation; the admission context's platform.computeProfiles carries no " +
      'compute figures and blueprint has no rule judging a node against them, so no document ' +
      'phase decides it',
  ],
  [
    'COMP-SECURITY-005',
    'Applying the admitted security settings, never running privileged, setting ' +
      'no-new-privileges and the default seccomp profile, running unconfined only where ' +
      'the runtime isolates the workload by other means, and the default capability set ' +
      'are runtime obligations of the platform; no document phase or behavioural operation ' +
      'observes a container',
  ],
  [
    'COMP-EP-017',
    'That an HTTP probe carries no viewer identity, carries Forwarded and X-Forwarded-For ' +
      'naming one non-loopback address of the probing host, that a gRPC probe carries no ' +
      'viewer identity, and that under HEADER either arrives from a peer inside ' +
      'trustedProxyCIDRs is a runtime obligation of the prober; no document phase or ' +
      'behavioural operation observes a request',
  ],
  [
    'CORE-PLACEHOLDER-004',
    "What a validator's message quotes is not compared: a case declares codes and locations, " +
      'and the text of a message is not normative (specifications/conformance.md)',
  ],
  [
    'CORE-PHASE-002',
    'That no phase before admission opens a connection is the absence of an act; a case ' +
      'declares diagnostics and a behavioural operation its observation, and neither watches ' +
      'the network',
  ],
  [
    'CORE-FORMAT-001',
    'No schema of this repository uses the `format` keyword, so no document has a value that ' +
      'one would decide',
  ],
  [
    'CORE-DIAG-002',
    'What a message or an artifact label holds is not compared: a case declares codes and ' +
      'locations, and the text of a message is not normative (specifications/conformance.md)',
  ],
  [
    'CORE-SEC-001',
    'What host type a parser would build from a tag is a choice inside the parser; a document ' +
      'that carries a tag is already refused, which CORE-YAML-009 pins, so no case reaches it',
  ],
  [
    'CORE-SEC-002',
    'How an implementation comes by its schemas, and that it verifies one it fetches, happens ' +
      'before any document is read; no document phase or behavioural operation observes it',
  ],
  [
    'COMP-EP-023',
    'That a health path answers a probe, and that a workload does not take one for a viewer, ' +
      "bind the workload's own server; no document phase or behavioural operation observes a " +
      'request',
  ],
  [
    'COMP-VAL-008',
    'How long an implementation lets a match run is a bound inside it; the pattern profile ' +
      'keeps every accepted pattern fast (COMP-VAL-007), so no document shows the bound',
  ],
  [
    'BP-CONNECTION-006',
    'Keeping credential plaintext and hashes out of artifacts, forms, responses, previews and ' +
      'diagnostics is an obligation on every surface of the platform; a behavioural operation ' +
      "observes a resolution's public inspection alone",
  ],
  [
    'BP-EXPORT-009',
    "What a diagnostic's message says of an unavailable export is not compared: a case " +
      'declares codes and locations. That the three outcomes share one code is pinned by ' +
      'BP-EXPORT-005',
  ],
  [
    'LIST-PRES-001',
    "That nothing in a listing reaches a deployment is a platform's obligation; resolution " +
      'reads no listing, and no document phase or behavioural operation observes a workload',
  ],
  [
    'LIST-AGENT-002',
    'What a consumer concludes from `category`, `tags` or components is its own behaviour; ' +
      'the document is valid either way, and no behavioural operation classifies an item',
  ],
  [
    'LIST-MEDIA-009',
    'That no phase decodes or transcodes a media file is the absence of an act; a case ' +
      'declares diagnostics, and no operation observes how the bytes were read',
  ],
  [
    'LIST-SEC-001',
    'Escaping `license` and `tags` on a page, and what a page claims about a licence, are ' +
      'what a storefront shows; the rendering operation takes a Markdown field and renders no ' +
      'other',
  ],
  [
    'AGENT-CONTEXT-001',
    'What a host hands a harness is built by the host from more than the document; no ' +
      'validation phase or behavioural operation builds an agent context. The shape it has, ' +
      'which holds no member for any of these, is in agent-context.schema.json',
  ],
  [
    'AGENT-CONTEXT-002',
    'Which release a harness accepts is said in its documentation or its settings, and what ' +
      'a host then leaves out shows only in what it sends; no validation phase or behavioural ' +
      'operation observes either',
  ],
  [
    'AGENT-SELF-003',
    'Which of two limits an agent keeps shows only in what it does; no validation phase or ' +
      'behavioural operation observes an agent at work',
  ],
  [
    'AGENT-SELF-004',
    'What an agent is handed, and in what words, is the host and the harness at work; no ' +
      'validation phase or behavioural operation observes either',
  ],
  [
    'AGENT-BRIEF-001',
    'Which facts a host knows, and what it writes in a member, are facts of the host; no ' +
      'validation phase or behavioural operation builds a briefing. That a briefing needs only ' +
      'the agent context, so a fact can be left out, is held by ' +
      'tests/specifications/briefing.test.ts',
  ],
  [
    'AGENT-BRIEF-002',
    'Which of two placements a harness acts on shows only in what it does; no validation ' +
      'phase or behavioural operation observes a harness',
  ],
  [
    'AGENT-SEC-001',
    'That a platform does not take a requested grant for an issued one is an obligation of ' +
      'its authorization; no document phase or behavioural operation observes an access ' +
      'decision',
  ],
  [
    'DESK-CHANNEL-005',
    'Who may instruct an agent in effect is an obligation of a platform, and so is waiting ' +
      'for a sponsor; no document phase or behavioural operation observes an admission',
  ],
  [
    'DESK-SEC-001',
    'That a platform does not take an access requirement for a grant is an obligation of its ' +
      'authorization; no document phase or behavioural operation observes an access decision',
  ],
  [
    'DESK-ITEM-015',
    'That a program fetches no link to judge a worklist is the absence of an act; the ' +
      'worklist operation observes the judgement and not the network. The grammar of a link is ' +
      'pinned by DESK-ITEM-001',
  ],
  [
    'DESK-ITEM-016',
    "How a program marks an item's text for an agent is text to a model, which no validation " +
      'phase or behavioural operation observes',
  ],
  [
    'DESK-ITEM-017',
    'That a name in a worklist opens nothing is an obligation of whatever grants access; the ' +
      'worklist operation decides what applies to a list and observes no grant',
  ],
  [
    'DESK-LIST-017',
    'How a program takes a refusal it does not know is behaviour on the receiving side; the ' +
      "worklist operation gives refusals, from this version's set alone, and receives none",
  ],
  [
    'DESK-LIST-018',
    'Authenticating the agent that sends happens before a send is read; the worklist ' +
      'operation applies actions to one list and has no send and no authenticated agent',
  ],
  [
    'PROJ-BUILD-001',
    'What a tool takes as the source root shows only in the image it builds; no document ' +
      'phase or behavioural operation runs a build',
  ],
  [
    'PROJ-SEC-001',
    'What a tool does on finding a config, and whether it asks first, is behaviour of the ' +
      'tool; no document phase or behavioural operation observes it',
  ],
])

/** An exemption that ends: the issue that closes the gap, and the last day it holds. */
export interface Gap {
  readonly reason: string
  /** The issue in this repository that tracks closing it. */
  readonly issue: number
  /** `YYYY-MM-DD`, at most 180 days ahead, as a conventions waiver is. */
  readonly expires: string
}

/**
 * Requirements no case pins yet, because no fixture has the shape. A missing
 * shape is a reason to extend the corpus (specifications/conformance.md), so each entry
 * expires, and `check:conformance` fails from the day after.
 */
export const UNPINNED_UNTIL: ReadonlyMap<string, Gap> = new Map([
  [
    'DESK-LIST-012',
    {
      reason:
        'What a copy takes from a send joins two lists; the worklist operation applies actions to ' +
        'one list and observes no second one',
      issue: 443,
      expires: '2027-06-28',
    },
  ],
  [
    'DESK-LIST-013',
    {
      reason:
        'That a send leaves a closed item as it is joins two lists; the worklist operation ' +
        'applies actions to one list and observes no second one. An action on a closed item in ' +
        'one list is pinned by DESK-ITEM-011 and DESK-ITEM-012',
      issue: 443,
      expires: '2027-06-28',
    },
  ],
  [
    'DESK-LIST-014',
    {
      reason: 'A repeated send needs a send, which the worklist operation does not have',
      issue: 443,
      expires: '2027-06-28',
    },
  ],
  [
    'DESK-LIST-016',
    {
      reason:
        'Which item yields is decided between two lists; the worklist operation applies actions to ' +
        'one list and observes no second one. That one list holds a source or a ref once is ' +
        'pinned by DESK-LIST-001',
      issue: 443,
      expires: '2027-06-28',
    },
  ],
  [
    'COMP-SRC-007',
    {
      reason:
        'Which upload archives the platform extracts, and which it rejects for an absolute or ' +
        'parent path, a duplicate entry, a device, FIFO or hard link, or a symbolic link out of ' +
        'the archive root, is a runtime obligation of the extractor; a fixture carries no ' +
        'archive bytes, so the sources stage is pinned only on the digest (BP-RESOLVE-001)',
      issue: 443,
      expires: '2027-06-28',
    },
  ],
])

/** The written reason a requirement has no case, its expiry included. */
export function exclusionOf(id: string): string | undefined {
  const gap = UNPINNED_UNTIL.get(id)
  if (gap === undefined) return UNPINNED.get(id)
  return `${gap.reason}. Until ${gap.expires}, tracked in #${gap.issue}`
}

/** Whether a requirement may go without a case on `today`, a `YYYY-MM-DD`. */
export function isExcluded(id: string, today: string): boolean {
  const gap = UNPINNED_UNTIL.get(id)
  return gap === undefined ? UNPINNED.has(id) : today <= gap.expires
}

/**
 * Codes the prose names on purpose without declaring them, and why.
 *
 * The same shape as `UNCOVERED` and `UNPINNED`, for the same reason. An entry
 * here is a claim a reviewer can check, and the list should stay near empty:
 * naming a code that does not exist is how a withdrawn rule survives. An entry
 * holds for as long as the prose names the code.
 */
export const HYPOTHETICAL: ReadonlyMap<string, string> = new Map([
  [
    'ERR_SCHEMA_TOO_OLD',
    'core §3 names it as a code that deliberately does not exist, to explain why a field from a newer release is reported as ERR_UNKNOWN_FIELD: a validator holding neither definition cannot tell that case from a misspelling',
  ],
])

/**
 * Released cases a later release deliberately stopped rejecting, and why.
 *
 * `check:compat` replays a release's rejections as well as its acceptances, because
 * a rejection pins observable meaning too. That is the right default and it is
 * stricter than the guarantee it enforces: core v2 §3 forbids validation
 * becoming *stricter* within a major, and says nothing against a relaxation. So
 * a release that deliberately stops rejecting a document has to say so here,
 * keyed `<tag>:<case id>`, or `<tag> <family>:<case id>` where the tag is a
 * pack's, in a diff a reviewer sees.
 *
 * An entry moves one historical verdict from `fail` to `pass` and nothing else.
 * The released document is still replayed, byte for byte, through today's
 * pipeline; only the verdict it is measured against moves. An entry whose
 * historical case did not reject is refused, because a `pass` to `fail` waiver
 * would hide the one thing this gate exists to catch. An entry whose case still
 * rejects is refused as well, by `runCase` reporting a pass that failed, so a
 * relaxation cannot outlive the release that needed it.
 *
 * An entry stays for as long as its release is replayed, because a released
 * case never changes. Every entry it held for a v1 release went with v1's retirement, because a
 * retired major is never replayed.
 */
export const RELAXED: ReadonlyMap<string, string> = new Map<string, string>([
  [
    'agent/v2.0.0:structural-005-profile-without-title',
    'agent 2.1.0 makes profile.title optional: an agent that works for one person need not have a job title (docs/adr/0068).',
  ],
  [
    'desk/v2.0.0:structural-015-access-requirement-without-needs',
    'an access requirement may name no permission, and say what it needs in plain words (ADR 0078 §3)',
  ],
  [
    'desk/v2.0.1:structural-015-access-requirement-without-needs',
    'an access requirement may name no permission, and say what it needs in plain words (ADR 0078 §3)',
  ],
  [
    'desk/v2.0.2:structural-015-access-requirement-without-needs',
    'an access requirement may name no permission, and say what it needs in plain words (ADR 0078 §3)',
  ],
  [
    'desk/v2.1.0:structural-015-access-requirement-without-needs',
    'an access requirement may name no permission, and say what it needs in plain words (ADR 0078 §3)',
  ],
])
