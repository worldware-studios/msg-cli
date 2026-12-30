## Development Process

This is the standard process for executing development tasks captured in GitHub
issues. Follow it unless instructed otherwise. Use the information in
`project/info.md` and follow the rules in `project/rules.md`. In particular,
every phase's completion is gated by the **Definition of done** in
`project/rules.md` (tests, type-check, build, and coverage as applicable).

Commits made during this process are **intermediate**: they use the phase
prefixes below and are squashed when the PR is merged. The lasting record is the
**PR title, which must follow Conventional Commits** (see `project/rules.md`).

### Choosing a track

Scale the ceremony to the work:

- **Standard track:** follow all phases below. Use for new features, non-trivial
  changes, anything touching CLI command behavior, or anything with meaningful
  trade-offs.
- **Lightweight track:** for trivial, well-understood changes (typo fixes, small
  bug fixes, docs-only edits). Collapse the process to: phase 1 (verify issue),
  a combined implement-with-tests step (phases 3-4), phase 6 checks, and phase
  10 (PR). Skip mandatory internet research (phase 2) and separate
  optimize/refactor phases unless they prove necessary. If the change alters
  command behavior, still update `README.md` and `src/specs/` (Definition of
  done item 5 in `project/rules.md`) before phase 10.

State which track you are using at the start and let the user override it.

**Test, CI, and tooling issues** (no production code to change) follow the
same track, with two phases reinterpreted:

- **Phase 3:** "failing tests" means adding the new check or config (e.g. a
  type-check config, coverage thresholds, a CI step) so it fails for the right
  reason before the work that satisfies it.
- **Phase 6:** instead of new e2e tests, show that the new check catches a
  regression (e.g. temporarily drop a test or add a type error, confirm the
  gate fails, then restore).

### Approvals

Phases below marked **[approval]** require waiting for explicit user approval
before proceeding. Other checkpoints are for sharing progress; use judgment and
keep momentum on the lightweight track.

**Phases with no changes.** Phases 5 to 8 may continue into the next phase
without waiting for approval when all of these are true:

- The user approved entering the phase, or this rule allowed it.
- The phase's work was done and changed no files.
- The checks relevant to the phase pass, and CI is green.
- There is nothing for the user to decide: no open question, contested choice,
  or finding that affects the design or scope.

Say that the phase changed nothing and what was checked, then start the next
phase in the same turn. Stop at the next phase that changes something. This
never applies to phases 1 to 4, and the user can ask for every approval.

### 1. Review and verify the GitHub issue.
1. Review the GitHub issue indicated by number by the user.
2. Summarize the issue in 250 words or less.
3. Ask for feedback to confirm your understanding is correct. **[approval]**
4. Ensure the default branch is current: `git checkout main && git pull`.
5. Create a new branch off the default branch named `<repo>-<issue number>`
   (see branch rules in `project/rules.md`).

### 2. Research, analyze, and select the best approach.
1. Research different approaches to the issue (internet + codebase). On the
   lightweight track this may be skipped if the approach is obvious.
   When the approach depends on how a parser or serializer handles input
   (whitespace, entities, escaping, normalization), prototype a round-trip
   through the real code before proposing it, so surprises surface here rather
   than in phase 6.
2. Analyze and rank approaches by simplicity and time/space complexity.
3. Evaluate each approach against the rules in `project/rules.md`.
4. Select the highest-ranked approach that adheres to the rules.
5. Surface the selected approach to the user and explain why it is best.
6. Incorporate user feedback into the approach. **[approval]**

### 3. Scaffold code and write failing unit tests.
1. If needed, create new oclif command file(s) under `src/commands/` (use a
   subdirectory for topics, e.g. `src/commands/create/project.ts`).
2. If needed, create new helper file(s) under `src/lib/`.
3. If needed, add or update a command specification under `src/specs/`.
4. Stub out command class properties (`description`, `flags`, `args`, `run`)
   and helper function signatures, defining input and output types.
5. Create failing unit tests in the appropriate files under `src/tests/`.
   When a test asserts text produced by a tool (compiler diagnostics, CLI
   output, generated XLIFF/JSON), capture the real output from a quick
   prototype first and assert against that, rather than guessing its format.
6. Wire stub helpers into real call sites (e.g. export/import command paths)
   when needed so integration tests fail for the right reason — not only unit
   tests against isolated stubs.
7. Briefly explain the scaffolding and tests to the user and ask for feedback.
8. Commit the scaffolding in small, coherent commits prefixed with `scaffold:`
   (see `project/rules.md`).
9. Push the branch and open a **draft pull request** whose title follows
   Conventional Commits, so CI runs from here on. CI is expected to fail at
   this point because the new tests fail by design; it must be green from
   phase 4 onward. **[approval]**

### 4. Iteratively implement code until all unit tests pass.
1. Implement all command methods and helpers using the selected approach until
   all unit tests pass. Do not change tests unless proven wrong (see rules).
2. Keep commits small and coherent as you go, prefixed with `implement:`; push
   regularly so CI runs on each step and turns green once tests pass.
3. Report when all code is written and tests pass; confirm CI is green.
4. Review the code with the user and incorporate suggestions. **[approval]**

### 5. Review and optimize the codebase.
1. Review the code and identify any issues or improvements.
2. Explain potential issues and improvements to the user.
3. Ask the user for feedback and incorporate it into the approach.
4. Implement changes to address issues and improvements.
5. Make sure all unit tests still pass; adjust code and tests as needed.
6. Review the code with the user and incorporate suggestions.
7. Commit the changes prefixed with `optimize:` and push. **[approval]**

### 6. Validate with integration and e2e tests, if appropriate.
1. Write any necessary integration tests.
2. Write any necessary e2e tests.
3. Ensure cumulative test coverage is greater than 90%; aim for the highest
   feasible coverage.
4. Make sure all unit, integration, and e2e tests pass and CI is green.
5. Review the code with the user and incorporate suggestions.
6. Commit the changes prefixed with `validate:` and push. **[approval]**

### 7. Review, add, and update documentation.
1. Review code so commands, flags, args, and helpers are accurately documented
   (oclif descriptions and comments where intent is non-obvious).
2. Update any documentation affected by the change, including `README.md` and
   the relevant command specification(s) under `src/specs/`. Create a new
   `*.spec.md` from the templates when adding a command.
3. Generate API documentation into the `docs/` folder via `npm run docs`
   (TypeDoc over `src/commands` and `src/lib`). The generated `docs/` output is
   git-ignored — regenerate it on demand rather than committing it.
4. Review the documentation with the user and incorporate suggestions.
5. Commit the changes prefixed with `document:` and push. **[approval]**

### 8. Perform final review and refactor.
1. Perform a final review of the codebase for errors or areas for improvement.
2. If necessary, refactor to address them.
3. Confirm the Definition of done still passes (tests, type-check, build,
   coverage) and CI is green.
4. Review the refactoring with the user and incorporate suggestions.
5. Commit the changes prefixed with `refactor:` and push. **[approval]**

### 9. Review the execution process.
1. Review the process just completed and briefly summarize it for the user.
2. If problems are identified, surface them with suggestions for improvement.
3. If the user approves improvements, update `project/process.md`.
4. If rules need adjusting, verify with the user and update `project/rules.md`.
5. Commit any meta-changes prefixed with `process:` in a **separate branch and
   pull request** from the feature work, per `project/rules.md`.

### 10. Create the pull request.
1. Mark the draft pull request ready for review against the parent/default
   branch. Follow the pull request rules in `project/rules.md`.
2. Ensure the PR title follows Conventional Commits — it becomes the squashed
   commit message when the PR is merged.
3. Ensure CI is green, then request review.
4. Notify the user with a link to the pull request on GitHub.
5. Respond to CI failures and reviewer comments by pushing follow-up commits
   until the PR is approved and merge-ready.
6. Notify the user that the process is complete and ask if they need anything
   else related to this issue.

### Handling failures

If tests cannot be made to pass, the approach proves wrong mid-implementation,
or any gate cannot be met, stop and surface the problem to the user with options
rather than forcing the happy path (see `project/rules.md`).
