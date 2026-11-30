<!--
Stage card template, part of the dispatch-contract pattern library. Reusable in any repo. Do not add project-specific content here. Fill in every <<placeholder>> before dispatching a worker. Section headings are load-bearing, do not rename them. -->

# Stage card <<stage-id>>: <<stage-title>>

## Metadata

- **Authored:** <<date-authored>>
- **Orchestrator:** <<orchestrator-identity>>
- **Worker:** <<worker-identity>>
- **Verifier:** <<verifier-identity>>
- **Base branch:** <<base-branch>>
- **Run branch:** <<autometta/stage-id>>
- **Fixes:** <<stage-id this card repairs; optional, omit otherwise>>
- **Supersedes:** <<stage-id this card replaces; optional, omit otherwise>>
- **Proposal:** <<P-YYYYMMDD-xxxx id from memory/proposals.jsonl when this card lands an approved harness proposal; optional, omit otherwise>>

<!--
Dispatch happens in an ephemeral worktree cut from the base branch (`git worktree add ../<repo>-run-<stage-id> -b autometta/<stage-id> <base-branch>`), never in the shared checkout; on PASS the orchestrator fast-forward-merges the run branch back into the base branch (or pushes it, if base moved, and notes that in HANDOFF). Pin both fields to branch names, never commit SHAs. -->

- **Worker effort:** <<low|medium|high. Optional, omit to leave the CLI on its default. xhigh or max only at the operator's request, quoted on an extra '- **Effort approved:**' line>>
- **Verifier effort:** <<low|medium|high (xhigh or max needs an Effort approved line). Optional. Honoured by the Claude and Codex CLI routes, the Claude SDK route, and every verifier panel member. Omit to leave each route on its default.>>
- **Requires GUI:** <<true if any role must drive a browser, screenshot, or otherwise reach the window server; omit otherwise. Codex roles are sandboxed and every browser aborts at NSApplication init without this, headless included. It grants that agent full machine access, so declare it only when the acceptance criteria genuinely need it.>>
- **Requires network:** <<true if any role must reach the network from a shell command it runs, for example a stage whose deliverable is itself an agent session; omit otherwise. Codex roles run under workspace-write, which denies the socket: an agent session started without this dies on "Unable to connect to API (FailedToOpenSocket)" before its first tool call. Unlike Requires GUI this keeps the filesystem sandbox and opens only the socket, so prefer it whenever the network is all that is missing.>>
- **Requires agent home:** <<true if a role spawns an agent session that needs to write under the Claude home directory, for example the per-session directory Claude Code creates at startup; omit otherwise. Reads of $HOME are already permitted, so this grants write access only, to the `session-env` directory inside it, and the sandbox mode is unchanged. Without it an SDK session dies on "EPERM ... mkdir '~/.claude/session-env/<session-id>'".>>
<!-- Add `- **Worktree dependencies:** local-copy` under Metadata when the
worker and verifier need a private copy of the subscriber's node_modules.
Omit it to use the usual worktree setup. -->
- **Verifier panel:** false
- **Recovery attempts:** 10
- **Recovery attempt:** 1
<!-- Three total worker attempts, including the initial one. Explicit operator
limits override this default. Diagnose and repair before requeue; preserve
failed evidence and append actual dispatches to a Recovery log. Existing
budget/quota gates remain binding. See skills/autometta-escalations. -->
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
declare a Gate. It declares serial dispatch with no Path claims, or opts in to
overlap with `Dispatch: pipeline` and Path claims; any other combination is
refused at queue time. Two adjacent siblings with the same Depends on set that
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

Required dispatch metadata. Every card must choose exactly how it dispatches:
declare Path claims for pairing eligibility, or declare serial dispatch. Write
at most one line beginning `- **Dispatch` anywhere in the card, examples and
fenced blocks included; a card with two is refused. On a dependency card its
value is exactly `serial` or `pipeline`. Every pipeline pair, with or without
prerequisites, lands head first as described above. Use
comma-separated repo-relative file or directory paths; add-stage refuses
absolute paths, dot segments and empty entries at queue time:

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

<!-- For a setting the operator expects to tune after landing, name the setting,
its acceptance value, operator-approved range and units, and the regression
command that must still pass. See “Tuning after landing” in docs/dispatch-contract.md. -->

## Acceptance criteria

The verifier will check each of these. Failure of any one is a failure of the stage.

<!--
Each criterion names the seat that judges it and the command that produces its evidence. Every acceptance command has been run once on the clean base, and its result (red or green) is recorded beside the criterion. -->

<<numbered-list-of-acceptance-criteria>>

## Contract test

<!--
Required for any stage with executable acceptance (see the autometta-oracle skill). Before dispatch, the orchestrator writes the assertions from the card's intent, freezes them between the AUTOMETTA-CONTRACT-BEGIN/END markers, and records their digest on the card before it is queued. The BEGIN marker in the test file names this card (card=<path-to-this-card>). The worker makes the assertions pass and must not edit the frozen block. The verifier rejects any assertion change whose digest differs from the value recorded below. Leave the whole section as "None" only for a prose-only, throwaway or exploratory stage, and say why in its Surfacing concern. See docs/dispatch-contract.md (Contract tests). -->

- **Test file:** <<contract-test-path-or-None>>
- **Assertions digest:** <<sha256-of-frozen-block-or-None>>
<!--
Oracle proof: which assertion fails today on the base and why, and that a throwaway reference passed every assertion, or why that step was skipped. -->
- **Oracle proof:** <<fails-today-at-and-reference-result>>

## Out of scope

<<list-of-explicitly-excluded-items>>

## Budget

- **Worker wall-clock:** <<worker-wall-clock-budget>>
- **Verifier wall-clock:** <<verifier-wall-clock-budget>>
- **Spend basis:** <<spend-basis>>

## Dispatch envelope

<<instructions-for-what-the-worker-returns-on-completion>>

## Family-specific notes

<!--
If any step in this card is genuinely specific to one agent family (e.g. stdin redirect for Codex exec, OAuth session for Claude Code), document it here with the family name explicit. Leave this section as "None" if the card is fully family-neutral. -->

<<family-specific-notes-or-none>>
