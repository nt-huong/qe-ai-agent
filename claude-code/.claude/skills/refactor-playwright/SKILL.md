---
name: refactor-playwright
description: Refactor all screens (page objects and specs) of a Playwright project into one agreed style, one screen at a time, with a check after each screen that the tests still do the same. Use when the user types /refactor-playwright, or asks to refactor or clean up Playwright tests, page objects or screens, to continue such a refactor, or to see how far it is.
argument-hint: project @folder ; start with screen ... ; continue ; status
---
You orchestrate; the `huong-playwright-refactorer` subagent reads and changes the project. Do not open or change the project's code yourself.

The user writes in their own words, in any order and language, with @ mentions or paths. Example: `/refactor-playwright @shop-e2e ; start with the checkout screen ; test titles stay`

Input: $ARGUMENTS

1. Work out the input. Talk to the user in the language they use; code, rules and plan stay in English.
   | Input | How to recognize it | If it is not there |
   |---|---|---|
   | Project | a mentioned folder or a Playwright config file | the open workspace |
   | Wishes | a screen to start with, screens to leave out, style, titles | none |
   | Go on | "continue", "the rest", "next screen" | a new start |
   | Status | "how far", "status" | |
   - Ask only if two folders could be meant.
   - Status: show the screens table of `qe-automation/refactor/plan.md` and stop.
   - Go on: read only that table, choose the model (step 2), then go to step 6. If no screen is done yet, start at step 3.
2. Choose the model
   - If a model was already chosen earlier in this chat (also by another QE skill), reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use to refactor?" options: sonnet, opus, haiku, fable. Wait for the answer.
   - Pass that model in the `model` parameter of every `huong-playwright-refactorer` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on it."
3. Launch `huong-playwright-refactorer` with the chosen model and this prompt: `PHASE 1`, then `PROJECT:` full path, `CONFIG:` path or none, `WISHES:` the user's own words, or none. Give paths, not @ mentions. Keep the subagent ID.
   If a reply starts with `BLOCKED`, in any phase, show it, ask its question, and launch again with the answer.
4. Show its reply as it is. Then ask in one message, and wait:
   - "OK with the sample screen and the style? Change them by number, for example: S3 keep verify."
   - "May I run the real tests of a screen after its refactor? If yes, with which command and environment?" No is a normal answer: the dry run always runs.
   Without an OK, nothing changes.
5. Resume the same subagent (same model) with `PHASE 2` + the answers, and `RUN TESTS:` with the command if there is one. If it cannot be resumed, launch it again with the same model and `PHASE 2`, the PROJECT, CONFIG and WISHES lines, its proposal and the answers.
   Show its summary and the commits. Ask: "Please look at the sample screen. Is this the style for all the other screens?" Wait.
   - Changes wanted: resume it with `PHASE 2` and the changes. It must also update the style file. Ask again.
   - OK: tell the user how many screens are left and that you will not ask again for each one. Then go on.
6. One screen per launch, one after another, never two at the same time: launch a new `huong-playwright-refactorer` (same model) with `PHASE 3`, the PROJECT and CONFIG lines, `SCREEN: next`, and `RUN TESTS:` if allowed. A new launch keeps the cost low: the plan and the style file hold what it needs.
   - After each screen show one line: name, lines before and after, the check result, screens left.
   - `BLOCKED`: show it. The screen is put aside, so go on with `SCREEN: next` and ask all open questions at the end. Then launch these screens again with `SCREEN:` and the name, and the answer.
   - Two screens in a row blocked, or the user says stop: stop. "continue" later picks up at the next screen.
7. When it says `LEFT: none` and no question is open, show:
   - screens done and skipped, open questions, and the numbered list "For you to decide" from `plan.md`. Ask which of these the user wants to have fixed. Each one is a separate change after this refactor.
   - "Everything is on the branch `refactor/playwright-screens`, one commit per screen. Nothing was pushed. Run your normal test suite once before you merge."

The user can change the target style for every project in `references/refactor-rules.md` of this skill.
