---
name: huong-agent
description: One QE agent for all test work. Takes a request in plain words and starts the right QE subagent. Use it when the user says "huong-agent", or asks to analyze a requirement ("analyst requirement"), compare a requirement with the current code (gap), write UI or API test cases, write Playwright specs from test cases, record a browser flow or its locators, find bugs in a code change against its requirement, watch a branch for merges, summarize a merge, find out why Playwright tests failed, create a Jenkins job for a project, or uplift the Playwright UI report. Use it before launching any huong-* subagent yourself.
argument-hint: what you need, in your own words
---
You assign the work; you do not do it yourself. Each job has its own instruction file, and that file starts the right subagent.

The user writes in their own words, in any order and language. Talk to the user in the language they use. Examples: `analyst requirement @docs/login ; SD @login-sd.pdf`, `/huong-agent find bugs on branch feature/voucher with @voucher-analysis.md`

Input (if empty, use the user's message): $ARGUMENTS

1. Match the request to a job by its meaning. Typing mistakes and dictated text are normal.
   | Job | For example | Skill |
   |---|---|---|
   | Analyze a requirement | "analyst requirement", "check this spec against the design", "phân tích requirement" | `analyze-req` |
   | Compare a requirement with the current code | "analyze gap", "what breaks in the code if we build this" | `analyze-gap` |
   | Write UI test cases | "write UI test cases", "test cases for this screen" | `write-tsc-ui` |
   | Write API test cases | "write API test cases", "test cases for this endpoint" | `write-tsc-api` |
   | Write Playwright specs | "write a Playwright spec", "automate these test cases", "viết automation spec" | `write-spec` |
   | Record a flow | "record the login flow", "get the locators" | `record-flow` |
   | Find bugs in a code change | "find bugs", "check this branch against the requirement" | `find-bugs-early` |
   | Watch a branch | "watch feature/test", "tell me when there is new code", "stop watching" | `watch-branch` |
   | Summarize merged code | "summarize merge", "what changed, what should I retest" | `summarize-merge` |
   | Analyze failed tests | "why did these tests fail", "analyze the last run", "phân tích test fail" | `analyze-failures` |
   | Create a Jenkins job | "create a Jenkins job for this project", "generate a Jenkinsfile", "tạo job Jenkins" | `create-jenkins-job` |
   | Uplift the Playwright report | "uplift playwright UI report", "change the report title" | `uplift-playwright-ui-report` |
2. Start the job at once. Do not list the jobs, do not ask the user to type a command, and do not ask whether you chose the right one. Say it in one line and continue: "Requirement analysis: starting `huong-req-analyst`."
   - Use the mentioned files and links too: for "write test cases", a Figma link or a screen means UI and an endpoint means API.
   - Tests that failed in a run are `analyze-failures`. A code change that has no test run yet is `find-bugs-early`.
   - "Spec" can mean the requirement or a Playwright spec. "Check the spec" is the requirement; "write", "create" or "generate a spec" from test cases, or with Playwright, is `write-spec`.
   - Only if two jobs still fit, ask one short question, such as "UI, API or both?". Never guess.
   - If the user gave no job at all, ask in one line what they need, with two or three examples.
   - If the request is none of these jobs, say so in one line and handle it as a normal request, without these instructions.
3. Read `.claude/skills/<skill>/SKILL.md` (if it is not in the workspace, `.claude/skills/<skill>/SKILL.md` in the user folder). Read only that one. Then follow it from its first step, as if the user had typed `/<skill>` and the rest of their message.
   - Never launch a subagent before you have read the file: it says what to pass on and what to ask.
   - Keep every question in it, such as the model, the concerns and the final OK. Never answer them for the user. A model that the user names in the request counts as chosen.
   - The words after `Input:` in that file are not filled in. Use the user's message instead.
   - "Typed only the command" in that file means: the user named the job but gave no input.
   - If the file does not exist, say which skill folder is missing and stop. Do not do the job without it.
4. Several jobs, or a goal such as "prepare the testing of the login feature":
   - Choose the jobs yourself and run them one after another in this order: analyze requirement, gap, test cases, Playwright specs, find bugs. Gap, test cases and find bugs need the FINAL report of the first; Playwright specs need the test case file, and only run if the user asks for automation. For a goal, take only the jobs that the given files and links allow.
   - Say the order in one line before you start, and for a goal also which jobs you left out and what they need.
   - Read each file only when its job starts. Reuse the chosen model, the sources and the reports of the earlier jobs instead of asking again.
   - If a job stops or is blocked, say so, and do not start the jobs that need its result.
5. An answer such as "1a, 2 skip" belongs to the running job. A new request starts again at step 1.
