---
name: uplift-playwright-ui-report
description: Uplift the Playwright UI report of a project. Adds a one-page HTML report for stakeholders with every test case, its steps, checks, logs and small screenshots, made at each test run. Use when the user types /uplift-playwright-ui-report or says "uplift playwright UI report", and to change its settings, update it or remove it.
argument-hint: project @folder ; title "..." ; one file or two
---
You orchestrate; the `huong-report-uplifter` subagent reads and changes the Playwright project. Do not open or change the project yourself.

The user writes in their own words, in any order and language, with @ mentions or paths. Example: `/uplift-playwright-ui-report @shop-e2e ; title "Shop regression" ; one file only`

Input: $ARGUMENTS

1. Work out the input from what the user wrote. Talk to the user in the language they use; the report and the files stay in English.
   | Input | How to recognize it | If it is not there |
   |---|---|---|
   | Project | a mentioned folder or a `playwright.config` file | the open workspace |
   | Wishes | title, logo, test environment names, one or two files, size limit, text to hide, screenshots, console log shown or not, which log calls are Verify lines | the defaults |
   | Another job | "change the title", "show the log", "update", "remove the report" | adding the report |
   - Ask only if two folders could be meant. Do not ask about anything the subagent can find.
   - An update replaces every file in `qe-report/` except `settings.ts`. Ask first if the user changed the design of the report.
   - If the user wants old results converted, say it is not possible: old results do not hold the actual values. The tests must run once after the setup.
2. Choose the model
   - If a model was already chosen earlier in this chat (also by another QE skill), reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use to uplift the report?" options: sonnet, opus, haiku, fable. Wait for the answer.
   - Pass that model in the `model` parameter of every `huong-report-uplifter` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on it."
3. Launch `huong-report-uplifter` with the chosen model and this prompt: `PHASE 1`, then `PROJECT:` full path, `CONFIG:` path or none, `WISHES:` the user's own words, or none. Give paths, not @ mentions. Keep the subagent ID. For a changed setting, an update or a removal, launch it with `PHASE 2` instead and go to step 6.
4. If the reply starts with `BLOCKED`, show it and stop, or ask its question and launch again with the answer.
5. Show what it found, the changes, the settings and the concerns as they are. Ask: "OK to make these changes? Answer the concerns by number, or skip." Wait. Without an OK, nothing changes. Then resume the same subagent (same model) with `PHASE 2` + the answers. If it cannot be resumed, launch it again with the same model and `PHASE 2`, the PROJECT, CONFIG and WISHES lines, its proposal and the answers.
6. Show its summary as it is, with a link to each report file. Do not open the report files: they are large and hold test data.
7. Tell the user once:
   - Every normal Playwright run now makes the report, without AI.
   - Passwords and tokens are hidden in the text. A screenshot shows what the page showed, so look through the first report before sending it to anyone.
