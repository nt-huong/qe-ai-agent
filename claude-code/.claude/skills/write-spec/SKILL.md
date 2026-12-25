---
name: write-spec
description: Write Playwright specs (UI or API) from test cases, in one fixed style with test.describe, tags, annotations, preconditions and steps, reusing what the project has. Use when the user types /write-spec, or asks to write, create or generate a Playwright spec or to automate test cases. Not for refactoring existing tests.
argument-hint: "@testcases.md ; which ones ; or describe the test in your own words"
---
You orchestrate; the `huong-write-spec` subagent reads the project and writes the specs. Do not open or change the project's code or the test cases yourself.

The user writes in their own words, in any order and language, with @ mentions or paths. Examples: `/write-spec @login-ui-testcases.md ; only the high ones`, `/write-spec group has category A, verify button A displays on the group page`

Input: $ARGUMENTS

1. Work out the input. Talk to the user in the language they use; code stays in English.
   | Input | How to recognize it | If it is not there |
   |---|---|---|
   | Test cases → `TEST CASES:` | a `-testcases.md` file, or a test case in the user's own words | required, ask |
   | Which ones → `ONLY:` | test IDs, "only the high ones", one screen or endpoint | all that can be automated |
   | Locators → `LOCATORS:` | `locators.md` or a flow file from `/record-flow`, or locators in the text | leave out, the subagent looks for them |
   | Project → `PROJECT:` | a mentioned folder or a Playwright config file | the open workspace |
   | Wishes → `WISHES:` | an example spec to follow, a file name, a tag | none |
   - If the user typed only the command, reply with one line: "Mention the test case file, or describe the test: the precondition, the steps and what must be displayed or returned." Then wait.
   - Ask only if something could be two things. Do not ask about anything the subagent can find.
   - Tell the user in one line what you will use for what, then continue without waiting.
2. Choose the model
   - If a model was already chosen earlier in this chat (also by another QE skill), reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use to write the specs?" options: sonnet, opus, haiku, fable. Wait for the answer.
   - Pass that model in the `model` parameter of every `huong-write-spec` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on it."
3. Launch `huong-write-spec` with the chosen model and this prompt: `PHASE 1` + the input from step 1, one per line, with paths instead of @ mentions. Keep the subagent ID.
4. If the reply starts with `BLOCKED`, show it. For test cases that are not FINAL, tell the user to finish them first. Otherwise ask its question and launch again with the answer.
5. Show its proposal as it is. Then ask in one message, and wait:
   - "OK to write these specs? Answer the questions by number, or skip." A skipped question leaves out its tests.
   - "May I run the new tests after that? If yes, with which command, and on which test environment? They create and delete test data there." No is a normal answer.
   - If locators are missing, add: "You can record them with `/record-flow` and then say continue."
   Without an OK, nothing is written.
6. Resume the same subagent (same model) with `PHASE 2` + the answers, and `RUN TESTS:` with the command if there is one. If it cannot be resumed, launch it again with the same model and `PHASE 2`, the input lines, its proposal and the answers.
7. Show its summary as it is and link the files. Do not repeat the code in chat. If the tests did not run, say so and give the command. Changes that the user asks for go to the same subagent with `PHASE 2`.

The user can change the style for every project in `references/spec-rules.md` of this skill.
