<!--
Stage card template, part of the dispatch-contract pattern library. Reusable in any repo. Do not add project-specific content here. Fill in every <<placeholder>> before dispatching a worker. Section headings are load-bearing, do not rename them. -->

# Stage card <<stage-id>>: <<stage-title>>

## Metadata

- **Authored:** <<date-authored>>
- **Orchestrator:** <<orchestrator-identity>>
- **Worker:** <<worker-identity>>
- **Fixer:** <<optional, defaults to Worker and must use the same family>>
- **Referee:** <<optional, defaults to the frontier model in the other family from the fixer>>
- **Referee effort:** <<optional, defaults to high. xhigh or max needs Effort approved>>
- **Amendment authority:** <<optional, decide-and-flag or park. The stricter card or run setting applies>>
- **Fixer effort:** <<optional, defaults to medium. xhigh or max needs Effort approved>>
- **Verifier:** <<verifier-identity>>
- **Base branch:** <<base-branch>>
- **Run branch:** <<autometta/stage-id>>
- **Fixes:** <<stage-id this card repairs; optional, omit otherwise>>
- **Supersedes:** <<stage-id this card replaces; optional, omit otherwise>>
- **Proposal:** <<P-YYYYMMDD-xxxx id from memory/proposals.jsonl when this card lands an approved harness proposal; optional, omit otherwise>>
- **Capabilities:** <<exact comma-separated tags for live lesson matching, such as browser-evidence; optional, omit otherwise>>
<!-- Optional operator review. List one or more acceptance criterion numbers, separated by commas, in Metadata. For example:
    - **Operator criteria:** 2, 9
The verifier records OPERATOR for these criteria. The landing notice names them for the operator to check. Omit the line when the verifier judges every criterion. -->

<!--
Dispatch happens in an ephemeral worktree cut from the base branch (`git worktree add ../<repo>-run-<stage-id> -b autometta/<stage-id> <base-branch>`), never in the shared checkout; on PASS the orchestrator fast-forward-merges the run branch back into the base branch (or pushes it, if base moved, and notes that in HANDOFF). Pin both fields to branch names, never commit SHAs. -->

- **Worker effort:** <<low|medium|high. Optional, omit to leave the CLI on its default. xhigh or max only at the operator's request, quoted on an extra '- **Effort approved:**' line>>
- **Verifier effort:** <<low|medium|high (xhigh or max needs an Effort approved line). Optional. Honoured by the Claude and Codex CLI routes, the Claude SDK route, and every verifier panel member. Omit to leave each route on its default.>>
- **Requires GUI:** <<true if any role must drive a browser, screenshot, or otherwise reach the window server; omit otherwise. Codex roles are sandboxed and every browser aborts at NSApplication init without this, headless included. It grants that agent full machine access, so declare it only when the acceptance criteria genuinely need it.>>
- **Requires host access:** <<verifier if the single Codex CLI verifier needs full host access, for example to read the process table through ps. This is the only way for one stage's verifier alone to gain full host access. Requires GUI lifts the sandbox for other roles too. Omit otherwise.>>
- **Host access reason:** <<the nonblank reason full host access is needed, for example because the suite reads the process table. Required with Requires host access, omit otherwise.>>
- **Requires network:** <<true if any role must reach the network from a shell command it runs, for example a stage whose deliverable is itself an agent session; omit otherwise. Codex roles run under workspace-write, which denies the socket: an agent session started without this dies on "Unable to connect to API (FailedToOpenSocket)" before its first tool call. Unlike Requires GUI this keeps the filesystem sandbox and opens only the socket, so prefer it whenever the network is all that is missing.>>
- **Requires agent home:** <<true if a role spawns an agent session that needs to write under the Claude home directory, for example the per-session directory Claude Code creates at startup; omit otherwise. Reads of $HOME are already permitted, so this grants write access only, to the `session-env` directory inside it, and the sandbox mode is unchanged. Without it an SDK session dies on "EPERM ... mkdir '~/.claude/session-env/<session-id>'".>>
<!-- Add `- **Worktree dependencies:** local-copy` under Metadata when the
worker and verifier need a private copy of the subscriber's node_modules.
A Codex seat that runs npx, vitest, vite or tsc needs local-copy because a
linked node_modules can fail with EPERM in the sandbox.
Omit it to use the usual worktree setup. Card-test gives each declared Check
a fresh private copy when that setup would supply the subscriber's node_modules.
If an implicit copy cannot be prepared safely, the affected Checks earn a WARN.
The frozen runner uses a copy when local-copy is declared. -->
- **Verifier panel:** false
- **Recovery attempts:** 10
- **Recovery attempt:** 1
<!-- Ten total worker attempts, including the initial one. Explicit operator
limits override this default. Diagnose and repair before requeue; preserve
failed evidence and append actual dispatches to a Recovery log. Existing
budget/quota gates remain binding. See skills/autometta-escalations.
Optional fix loop lines, omitted unless a card needs to change a default:
`Fix rounds` (defaults to attempts left, so attempt 1 of 10 allows 9 rounds), `Loop
allowance` (three times the leading figure in Spend basis when absent) and
`Amendment authority` (decide-and-flag when absent; park records a proposed
amendment for the operator instead of applying it). -->
<!--
Optional dispatch gate. Omit the Gate line for an ungated stage. These are the
only accepted forms; a prerequisite always uses its full stage id:

    - **Gate:** stage-completed: 58-the-controller-decides-the-scripts-are-its-verbs
    - **Gate:** queue-empty

The first waits for the named stage to read completed. The second waits until
no other stage is pending or in_progress. An unmet gate does not prevent the
card being queued and does not change its pending status.

For an explicit landed-code prerequisite graph, use `Depends on` instead of a
Gate. List full stage IDs in queue order. A dependency card cannot also
declare a Gate. Use `Dispatch: serial` without claims, `Dispatch: pipeline`
with claims for ready siblings, or `Dispatch: stacked` with optional claims.
Two adjacent siblings with the same Depends on set that
both opt in may overlap once their prerequisites have landed and while the base
still sits at the first sibling's dispatch tip. The first then lands first: the
second is held while the first is unresolved or awaiting integration, never
lands with a file the first changed, and is released if the first fails.
Siblings that edit the same file stay serial:

    - **Depends on:** 21-backend, 22-frontend
    - **Dispatch:** serial

    - **Depends on:** 20-schema
    - **Dispatch:** pipeline
    - **Path claims:** docs/frontend.md

Stacked dispatch requires `Depends on`. When the adjacent head is the sole
unlanded prerequisite, the dependant can start from its snapshot during head
verification. The dependant is verified only after replay onto the landed
base. A failed head holds the dependant and preserves its work. See Stacked
start in docs/tick-loop.md for rules S1 to S8 and the state and stall fields.

    - **Depends on:** 21-backend
    - **Dispatch:** stacked

Cards without `Depends on` declare Path claims or serial dispatch.
Write at most one line beginning `- **Dispatch` anywhere in the card, including
examples and fenced blocks. On a dependency card its value is exactly `serial`,
`pipeline` or `stacked`. Write Path claims as comma-separated repo-relative
files or directories. Admission refuses absolute paths, dot segments and empty
entries:

    - **Path claims:** scripts/report.sh, docs/report.md
    - **Dispatch:** serial

For a card expected to hand back to the orchestrator for preparation or restack
of a successor after landing, add this optional line under Metadata:

    - **Landing action:** queue-successor

Omit the line for ordinary landings and planned automatic progression.
-->
- **Pairing rationale:** <<why-this-worker-verifier-pair>>
<!--
A card is not queued until Open decisions reads `none`. Every design question the card has not settled is listed here as a numbered open question; each answer is written into the card section it belongs to (Objective, Constraints, Acceptance criteria), never left in chat. `scripts/card-lint.sh --strict` enforces this. `scripts/add-stage.sh` does not read the line. -->
- **Open decisions:** <<none-or-numbered-open-questions>>
<!-- To declare a known gap, add `- **Seat gap:** check N: CAUSE` under
Metadata, once per affected Checks row. Number the rows from 1 in card order
and give the cause. Card-test records a sandbox mismatch as GAP when the
green Check passes on the host, exits 1 in the sandbox and gives complete
evidence matching that row's declared cause. Unrelated failures remain FAIL.
On either seat, exit 127 can independently earn GAP when card-test proves the
declared Check's top-level executable is absent. Review each GAP and record
its disposition before queueing. -->

## Surfacing concern

<!--
Why this card exists and the evidence for it: a commit, a file:line, an incident. -->

<<why-this-card-exists-and-the-evidence>>

## Objective

<<objective>>

## Inputs (read these in your own context)

<!--
Paths are relative to repo root, not absolute. Do not embed /Users/... or any other home-dir path here; cards must remain portable across clones and machines. The worker is expected to cd to repo root before reading. -->

<<list-of-input-file-paths>>

Do not read anything else unless you need to; keep your context lean.

## Deliverables

All files listed here must be created or modified. Paths are relative to repo root.

<<numbered-list-of-deliverables-with-paths-and-descriptions>>

## Constraints

<<list-of-hard-constraints>>

- Use plain `rm` with an explicit path inside the checkout, never inside
  `sh -c`, `bash -c` or an inline script. Claude Code prompts for a removal
  it cannot inspect and no rule can allow it.

<!-- For a setting the operator expects to tune after landing, name the setting,
its acceptance value, operator-approved range and units, and the regression
command that must still pass. See “Tuning after landing” in docs/dispatch-contract.md. -->

<!-- Replace the examples below with literal commands and the expected exits
on the committed HEAD pinned by card-test. Keep explanations with the criteria.
A red check must run and fail for the intended reason. If a check changes
colour after a prerequisite, use `- red/green after 21-backend: COMMAND` and
include that full stage ID in Depends on. The first colour applies while the
prerequisite is unlanded. The second applies once it is completed, is no
longer awaiting integration and its recorded landing commit (the rebased tip
when present) is on the replay HEAD. Uncertain evidence earns a WARN and
skips that command. After prerequisites land, replay again and confirm the
stage's intended red still fails for the intended reason. Replay colours
describe the baseline. The acceptance criteria below judge the candidate.
A run worktree shares the subscriber's `state/`, and verifier evidence under
`state/uat/` can contain test files from earlier stages. A Check that runs a
suite by discovery names the maintained test directory or relies on a committed
setting that does, such as `testpaths` in `pytest.ini`. -->

## Checks

- red: bash scripts/example-contract-smoke.sh
- green: bash scripts/example-regression-smoke.sh

## Acceptance criteria

The verifier checks each criterion except those declared in `Operator criteria`. Failure of any criterion assigned to the verifier is a failure of the stage.

<!--
Each criterion names the seat that judges it and the command that produces its evidence. Ask for receipts, such as an output file with its digest, only from commands that produce a deliverable. Every acceptance command has been run once on the clean base, and its result (red or green) is recorded beside the criterion.
A scope criterion measures the working tree against the run worktree's `HEAD`, new files included.
Use `git diff --name-only HEAD` with `git status --short --untracked-files=all`.
For a criterion naming exact paths, exclude the harness's own `state` link with
`git diff --name-only HEAD -- . ':(exclude)state'` and
`git status --short --untracked-files=all -- . ':(exclude)state'`.
These commands exclude everything under `state/`, so name any deliverables there separately.
A criterion proving a new file names its exact path and compares its content
with the base using a hash or byte comparison. Stacked replay stages files, so
use index staging only when staging itself is a deliverable. Record the status
before and after replay. -->

<<numbered-list-of-acceptance-criteria>>

## Contract test

<!--
Required for any stage with executable acceptance (see the autometta-oracle skill). Before dispatch, the orchestrator writes the assertions from the card's intent, freezes them between the AUTOMETTA-CONTRACT-BEGIN/END markers, and records their digest on the card before it is queued. The BEGIN marker in the test file names this card (card=<path-to-this-card>). The worker makes the assertions pass and must not edit the frozen block. The verifier rejects any assertion change whose digest differs from the value recorded below. Leave the whole section as "None" only for a prose-only, throwaway or exploratory stage, and say why in its Surfacing concern. See docs/dispatch-contract.md (Contract tests). -->

- **Test file:** <<contract-test-path-or-None>>
- **Assertions digest:** <<sha256-of-frozen-block-or-None>>
<!--
Oracle proof records the assertion that fails on the base and why. Name the positive control for every frozen case. -->
- **Oracle proof:** <<base-assertion-and-observed-failure>>

## Out of scope

<<list-of-explicitly-excluded-items>>

## Budget

- **Worker wall-clock:** <<worker-wall-clock-budget>>
- **Verifier wall-clock:** <<verifier-wall-clock-budget>>
<!--
Spend basis must begin with a token figure the fix loop can parse, followed by
the reasoning. Use digits with a trailing `M` and an optional decimal point,
such as `4M` or `1.5M`. A prose opening such as `About 4M` or `One attempt is`
stops the fix loop opening. Only one line may begin `- **Spend basis:**`. -->
- **Spend basis:** <<token figure first, such as 4M, then the reasoning>>

## Dispatch envelope

<<instructions-for-what-the-worker-returns-on-completion>>

## Family-specific notes

<!--
If any step in this card is genuinely specific to one agent family (e.g. stdin redirect for Codex exec, OAuth session for Claude Code), document it here with the family name explicit. Leave this section as "None" if the card is fully family-neutral. -->

<<family-specific-notes-or-none>>
