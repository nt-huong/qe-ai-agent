---
name: analyze-failures
description: Find out why Playwright tests failed. Sorts every failed test of a run into real bug, script problem, flaky, test data or environment, with proof, and drafts the bug reports. Use when the user types /analyze-failures, or asks why tests failed.
argument-hint: (optional) @results folder or .zip ; which tests ; requirement @file
disable-model-invocation: true
---
You orchestrate. A script collects the facts, and the `huong-failure-analyst` subagent sorts them. Do not open the facts, the recordings or the specs yourself, and never change a test.

The user writes in their own words, in any order and language. Talk to the user in the language they use; the report stays in English. Examples: `/analyze-failures`, `/analyze-failures @test-results.zip ; only the voucher tests ; requirement @voucher-analysis.md`

Input: $ARGUMENTS

1. Work out the input. Nothing is required.
   | Input | How to recognize it | If it is not there |
   |---|---|---|
   | Results | a `test-results` or `playwright-report` folder, a `.zip` of one, or a `.json` report, such as an artifact from Jenkins or Harness | the last run in the project |
   | Project | a mentioned folder with a Playwright config | the folder with the Playwright config in the workspace. If there are several, ask. |
   | Which tests | Test IDs or words such as "only the voucher tests" | all failed tests |
   | Requirement, test cases | an `-analysis.md` report, a `-testcases.md` file or another document | none, and do not ask |
   | Wishes | anything else | none |
2. Choose the model
   - If a model was already chosen earlier in this chat (also by another QE skill), reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use to analyze the failures?" options: sonnet, opus, haiku, fable. Wait for the answer. Ask it together with any question from step 1.
   - Pass that model in the `model` parameter of every `huong-failure-analyst` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on it."
3. Collect the facts. Leave out the options you do not need; `--results` can be used more than once, `--only` takes words with commas between them:
   ```
   node .claude/skills/analyze-failures/scripts/collect_failures.mjs --root "<project>" --out "<workspace root>/qe-reports" --results "<path>" --only "<words>"
   ```
   - If the script is in the user folder, use its full path in quotes, never `~`: on Windows `"C:\Users\<name>\.claude\skills\analyze-failures\scripts\collect_failures.mjs"` (get the folder from `$env:USERPROFILE`), on macOS/Linux `"$HOME/.claude/skills/analyze-failures/scripts/collect_failures.mjs"`.
   - `NO FAILURES`: say so and stop.
   - `ERROR: NO RESULTS`: ask for the folder of the run. For a run on a server, the user downloads the `test-results` or `playwright-report` folder of that run first. On any other `ERROR`, show it and stop.
   - `NO RECORDING`: these tests have only an error text or a screenshot. If it is all of them, stop and offer the two choices below. If it is some, continue and say it at the end.
     a. Set `trace: 'retain-on-failure'` under `use` in the Playwright config, then run the failed tests again (step 6). Show the line from `TRACE SETTING` and the new one, and change only this, only after the user's OK. If that value is already set, a command line option or a company setting replaces it: say so.
     b. Continue with what there is.
   - Show a `NOTE` to the user.
4. Tell the user in one line, then continue without waiting: "Run of <RUN>: <the FAILED line>."
   Launch `huong-failure-analyst` with the chosen model and this prompt: `PHASE 1`, `FACTS:` and `REPORT:` with full paths from the output, `PROJECT:`, `REQUIREMENT:`, `TEST CASES:` and `WISHES:`, or none. Give paths, not @ mentions.
5. Show the groups and the concerns as they are, and ask the user to answer by number ("skip" is fine). If there is a `Run again:` list, ask in the same message for the OK, with the exact command from step 6: "OK to run these <n> tests again? They act on the real test environment." With no concerns and nothing to run again, continue with step 7. Otherwise wait.
6. Run again, only with that OK, only those tests, and once:
   - Start from the command the team uses (look at `scripts` in `package.json`), with the same config, project and environment as the failed run. If you cannot tell which environment that was, ask. Never open `.env` files.
   - Add the tests from `TESTS:` as `file:line`, or `-g "<Test ID>"` if a test has no file, and these options:
     ```
     npx playwright test <tests> --output "<workspace root>/qe-reports/rerun-results" --trace on --retries 0 --reporter=line
     ```
     `--output` keeps the results of the first run, and `--reporter=line` keeps its reports.
   - Failed tests are a normal result here. Then run the script from step 3 again with the same options and `--rerun "<workspace root>/qe-reports/rerun-results"`.
7. Launch the subagent again with the same model and `PHASE 2`, all lines from step 4 with the report path it returned, the concerns and the answers, and `RUN AGAIN: the facts are new` if step 6 was done.
8. Show the final summary as it is and link the report. Do not open or repeat the report unless asked. Tell the user once:
   - The bugs are drafts: nothing was logged and no test was changed.
   - Passwords and emails are hidden in the texts, but a screenshot shows what the page showed. Look at it before you attach it to a bug.
