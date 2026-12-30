# QE agents for Cursor and Claude Code

AI agents that help a quality engineer from requirement to test: analyze a requirement, compare it with the code, write test cases, find bugs in a change, record Playwright locators, write Playwright specs, find out why tests failed, and create Jenkins jobs. You talk to one agent, `huong-agent`, in your own words. It starts the right specialist for you.

**New here?** Follow steps 1 to 4. The first run uses a sample, so you do not need your own documents yet.

1. [What you can ask](#1-what-you-can-ask)
2. [Install](#2-install)
3. [Try it on the sample](#3-try-it-on-the-sample)
4. [Use it on your own feature](#4-use-it-on-your-own-feature)
5. [Change it for your team](#5-change-it-for-your-team)
6. [Privacy and limits](#6-privacy-and-limits)
7. [Problems and fixes](#7-problems-and-fixes)
8. [Details of each job](#8-details-of-each-job)

## 1. What you can ask
| Say, for example | What it needs from you | What you get |
|---|---|---|
| "analyst requirement" | The requirement. Better with the solution design (SD) and the Figma link. | Conflicts, gaps, open questions, acceptance criteria and test scenarios: `<feature>-analysis.md` |
| "analyze gap with the code" | The analysis report and the code folder | What will conflict or break in the current code: `<feature>-gap.md` |
| "write UI test cases" | The analysis report, requirement, SD and Figma link | Test cases as `.md`, `.html` and Excel |
| "write API test cases" | The analysis report, requirement and SD | Test cases as `.md`, `.html` and Excel |
| "write a Playwright spec from these test cases" | The test cases, or the test in your own words, and your Playwright project | UI or API specs in your project, with preconditions, steps and checks |
| "find bugs on branch feature/login" | The analysis report, the code folder and the branch | Bugs with severity, steps to reproduce, and expected and actual result: `<feature>-bugs.md` |
| "record the login flow" | The address of a test environment | Playwright locators and test steps in `qe-automation/` |
| "watch branch feature/test" (macOS only) | The code folder and the branch | A box on your Mac when new code is merged |
| "summarize merge" | A branch that you already watch | What changed and what to retest: a `-summary.md` file |
| "why did these tests fail" | A Playwright run in your project, or its downloaded results | Each failed test as real bug, script problem, flaky, test data or environment, with proof and bug drafts: `<run>-failures.md` |
| "create a Jenkins job for this project" | The Git link of the app or service, your automation project, and the first time your network settings | A `Jenkinsfile` and a setup guide in `jenkins/` |
| "uplift playwright UI report" | Your Playwright project | A one-page HTML report for stakeholders at each test run, in `playwright-ui-report/` |

Reports are saved in the folder `qe-reports/` of your project, unless the table says otherwise. You can write in any language; the files are in English.

## 2. Install
**You need** Cursor or Claude Code. Some jobs need more:

| Job | Also needs |
|---|---|
| Test cases as `.html` and Excel | Python 3 (`python --version`) |
| Write Playwright specs | An existing Playwright project, version 1.42 or later |
| Record a flow | Node.js 20 or later (`node --version`), and Edge or Chrome |
| Find bugs | Git 2.30 or later (`git --version`) |
| Watch branch, summarize merge | macOS and Git |
| Analyze failed tests | Node.js 18 or later, and an existing Playwright project |
| Create a Jenkins job | Node.js 18 or later, and an existing automation project |
| Uplift the Playwright report | Node.js 18.17 or later, and an existing Playwright project |

**Get the files.** On the GitHub page of this repository, choose **Code > Download ZIP** and unpack it, or clone it. If GitHub shows "404", you have no access yet: ask the owner of the repository.

**Copy one folder into the root of your project**, the folder that you open in Cursor or Claude Code. Take only the one for your tool:

| Your tool | Copy this folder | To |
|---|---|---|
| Cursor | `.cursor` | `<your project>/.cursor` |
| Claude Code | `claude-code/.claude` | `<your project>/.claude` |

If your project already has that folder, the files are added to it. From a terminal in the unpacked folder, for Cursor:
```
# Windows
robocopy .cursor "C:\path\to\your-project\.cursor" /E

# macOS or Linux
mkdir -p /path/to/your-project/.cursor && cp -R .cursor/. /path/to/your-project/.cursor/
```
For Claude Code, use `claude-code/.claude` and `.claude` instead. In Finder, press Cmd+Shift+. to see folders that start with a dot.

To use the agents in all your projects, copy the content to `.cursor` or `.claude` in your user folder instead.

**Check it.** Restart Cursor or Claude Code, open your project and type `/huong` in the chat. `huong-agent` must be in the list.

**Connect your sources**, only if you use them:
- **Figma:** add the Figma MCP server and sign in. In Cursor: Settings > MCP. In Claude Code: `claude mcp add`, then check with `/mcp`.
- **Confluence, Jira and other private links:** add the MCP server of that tool in the same way. Files in your project need no setup.

## 3. Try it on the sample
The sample is a made-up "reset password" feature. Its requirement and solution design differ on purpose.

1. Copy the folder `examples/try-it` into your project.
2. Type this in the chat. Type each `@` name yourself and pick the file from the list:
   ```
   /huong-agent analyst requirement @password-reset-requirement.md ; SD @password-reset-sd.md
   ```
3. It says in one line that it starts `huong-req-analyst`, and asks **which model** to use. Pick one. It keeps that model for the rest of the chat.
4. After a while it shows its **concerns** as a numbered list. It should at least ask about these differences:
   - The link is valid for 24 hours in the requirement and 60 minutes in the solution design.
   - The password has at least 10 characters in one and 8 in the other.
   - The requirement does not say what happens for an email address without an account.
5. Answer by number, for example `1a, 2: 10 characters, 3 skip`.
6. Open `qe-reports/`. The analysis report has the status `FINAL`.

Now type `/huong-agent write API test cases` in the same chat. It uses the report you just made and the same two files.

## 4. Use it on your own feature
Each job uses the report of the first one, so start with the requirement:

| When | Type, for example |
|---|---|
| The requirement is ready | `/huong-agent analyst requirement @docs/login ; SD @login-sd.pdf ; figma <link>` |
| Before development starts | `/huong-agent analyze gap @login-analysis.md with the code in @web and @api` |
| You prepare the tests | `/huong-agent write UI test cases from @login-analysis.md ; requirement @docs/login ; SD @login-sd.pdf ; figma <link>` |
| Developers have pushed the change | `/huong-agent find bugs on branch feature/login in @web with @login-analysis.md` |
| You automate | `/huong-agent record the login flow at https://test.example.com/login` |
| Tests failed | `/huong-agent why did these tests fail? requirement @login-analysis.md` |
| The tests must run on Jenkins | `/huong-agent create a Jenkins job: app https://git.example.com/shop/cart.git ; scripts @shop-e2e` |
| You share the test results | `/huong-agent uplift playwright UI report in @shop-e2e` |

You can also give a goal, and it chooses the jobs and their order:
```
/huong-agent prepare the testing of the login feature: @docs/login ; SD @login-sd.pdf ; figma <link>
```

Good to know:
- **Order and wording are free.** Mention files and folders with `@`, or paste links. Add a wish such as "only the password reset part".
- **It starts directly.** It asks only when something is missing, or when your words fit two jobs, such as "write test cases" without UI or API.
- **`/huong-agent` is optional.** Plain text such as "analyst requirement @docs/login" works when the tool recognizes the request. Type `/huong-agent` in front to be sure.
- **It never guesses.** Unclear points come back to you as concerns. The analysis report stays `DRAFT` until you answer, and the jobs that use it accept only a `FINAL` report.
- **Each job also has its own command**, such as `/analyze-req`. See [the details](#8-details-of-each-job).
- **Check the result.** Read the reports as input for your own testing, not as proof that nothing else is wrong.

## 5. Change it for your team
Everything is plain text. Change the files in your own project; the paths below start in `.cursor/skills/` (or `.claude/skills/`).

| You want to change | Edit |
|---|---|
| What the requirement analysis checks, and the severity rules | `analyze-req/references/checklist.md` |
| The sections of the analysis report | `analyze-req/references/report-template.md` |
| Which UI or API cases are written | `write-tsc-ui/references/ui-rules.md`, `write-tsc-api/references/api-rules.md` |
| How test cases are worded, their IDs and priorities | `write-tsc-shared/testcase-template.md`. Keep the column names and their order, because the export scripts read them. |
| The style of new Playwright specs | `spec-rules.md`, `ui-template.md` and `api-template.md` in `write-spec/references/` |
| What the gap analysis looks for, and its report | `gap-checklist.md` and `gap-template.md` in `analyze-gap/references/` |
| What the bug finder looks for, and its report | `bug-checklist.md` and `bug-template.md` in `find-bugs-early/references/` |
| The merge summary | `summarize-merge/references/summary-template.md` |
| How failed tests are sorted, and the report | `sorting-rules.md` and `failure-template.md` in `analyze-failures/references/` |
| The Jenkins pipeline | `create-jenkins-job/scripts/jenkins_job.mjs`. The values for one job are in `jenkins/` of your project. |
| The title, logo and contents of the Playwright report | `qe-report/settings.ts` in your Playwright project, after the setup |
| The words that start a job | The table in `huong-agent/SKILL.md` |

**Add your own agent:**
1. Create the subagent in `.cursor/agents/<name>.md`: what it does, its rules and what it returns. Copy an existing one as a start.
2. Create `.cursor/skills/<command>/SKILL.md`: the input it needs, what to ask the user, and how to start the subagent.
3. In `huong-agent/SKILL.md`, add one row to the table and add the job to the `description`.

**The name:** `huong-` is only a prefix. You can keep it; nothing depends on who uses the agents. To rename an agent, change its file name, its `name:` line and every place that mentions it.

## 6. Privacy and limits
- Your documents, code and Figma data are read by the AI model you pick, through your own Cursor or Claude Code account. Follow your company's rules for that. Nothing is sent to the owner of this repository.
- The spec writer changes your Playwright project only after your OK, and never commits. It runs the new tests only if you allow it, because they create and delete data on the test environment.
- `qe-reports/` holds content from your requirements. Add it to your `.gitignore` if it must not be shared.
- The recorder can save a login in `qe-automation/.auth/`. Never share that folder. Record only on a test environment, because every click is real.
- The analysis, gap, bug and merge jobs do not run or change your code. "Uplift playwright UI report" changes your Playwright project, and "why did these tests fail" can change its `trace` setting, both only after you say OK.
- Playwright recordings (`test-results`) can hold passwords in plain text. The failure analysis hides them in what the AI reads, but the recordings and screenshots stay as they are: never share them.
- The Jenkins files hold addresses of your company network. Commit them only to a private repository, and keep passwords and tokens in Jenkins.
- Bugs are found by reading the code, not by running it. Follow the steps to reproduce before you log one.

## 7. Problems and fixes
| Problem | Fix |
|---|---|
| `/huong-agent` is not in the list | Check that `.cursor/skills/huong-agent/SKILL.md` is in the root of the folder you opened, then restart. For Claude Code the path starts with `.claude/`. |
| Plain text gives a normal answer and no agent starts | Type `/huong-agent` in front of your request. |
| Commands are in the list twice | Your project has both `.cursor` and `.claude`, and Cursor reads both. Keep the one for your tool. Also check your user folder. |
| "report is not FINAL" | Answer the concerns of the requirement analysis first. Type "skip" for the ones you cannot answer. |
| It stops at the Figma link | Connect the Figma MCP server (see [Install](#2-install)), or leave out the link where Figma is optional. |
| No `.html` or Excel file | Install Python 3. The `.md` file is complete; the two commands to export it are in [Write test cases](#write-test-cases-from-the-report). |
| "skill folder is missing" | Copy the whole `.cursor` or `.claude` folder again. |
| "NO RECORDING" when you analyze failed tests | Let it set `trace: 'retain-on-failure'` and run the failed tests again. See [Find out why tests failed](#find-out-why-tests-failed). |
| The subagent does not use the model you picked | See [Model choice](#model-choice-what-cursor-can-and-cannot-enforce). |

**Update:** copy the new version over the old one. This overwrites the files you changed in step 5, so keep a copy of them. If you use `/watch-branch`, ask it to watch the same branch again.

**Remove:** if a branch is watched, type `/huong-agent stop watching` first. If you added the Playwright report, ask it to remove the report. Then delete the `huong-*` files in `agents/` and the skill folders you copied. If you recorded a flow, also delete `.huong-recorder` in your user folder.

## 8. Details of each job
This part describes the Cursor version. For Claude Code, see [claude-code/README.md](claude-code/README.md).

- [Analyze a requirement](#analyze-a-requirement)
- [Compare the change with the current code](#compare-the-change-with-the-current-code)
- [Find bugs in a code change early](#find-bugs-in-a-code-change-early)
- [Know when the test branch gets new code](#know-when-the-test-branch-gets-new-code)
- [Write test cases from the report](#write-test-cases-from-the-report)
- [Record a flow and its locators](#record-a-flow-and-its-locators)
- [Write Playwright specs from the test cases](#write-playwright-specs-from-the-test-cases)
- [Find out why tests failed](#find-out-why-tests-failed)
- [Create a Jenkins job for a project](#create-a-jenkins-job-for-a-project)
- [Uplift the Playwright UI report](#uplift-the-playwright-ui-report)
- [Model choice](#model-choice-what-cursor-can-and-cannot-enforce)

`huong-agent` is a skill that runs in the main chat, not a subagent, because a subagent cannot reliably ask you questions. It opens only the one skill that the job needs. Only its description (about 600 characters) is added to your other chats, so that it recognizes your requests.

## Analyze a requirement
```
/analyze-req requirement @docs/login ; SD @login-sd.pdf ; figma https://www.figma.com/design/ABC/App?node-id=12-345
/analyze-req check PROJ-123 against the solution design https://confluence/.../SD-Login, only the password reset part
```
Write it in your own words, in any order and language. This works the same for every command here:
- Mention files and folders with `@`, or paste links. The agent works out which one is the requirement, solution design, Figma, report or code, and asks if it is not clear.
- Type only the command to be told what to mention. If something required is missing, it asks for everything in one message.
- Before it starts, it tells you in one line what it uses for what, for example: "Requirement: `docs/login`. SD: `login-sd.pdf`. Figma: not given."
- The older `req=... sd=...` form still works.

You can also call the subagent directly: `/huong-req-analyst PHASE 1 requirement @docs/login ; SD @login-sd.pdf ; figma <link>`.
The report goes to `qe-reports/<feature>-analysis.md`. Your main chat only gets the concerns and a 12-line summary.

### Why it is cheap on tokens
- The subagent has its own context: all documents and Figma data stay there, and only the summary comes back.
- `disable-model-invocation: true`: the skill loads only when you type `/analyze-req` or when `huong-agent` starts it.
- The skill is short and only orchestrates; the steps live in the subagent; the reference files are read only at the step that needs them.
- Index first, read second: folders are searched before reading; Figma uses metadata first, design context on chosen frames only, max 3 screenshots.
- `focus=` limits a big spec to one area.
- No always-apply rules are added to your other chats.

### Rules the analyst follows
1. Sources are the requirement, solution design and Figma only. It never reads or cites source code, even if the code is in the workspace.
2. It never guesses. Unclear or conflicting points come back to you as numbered concerns, and the report stays DRAFT until you answer.
3. It asks which model to use before it starts, and uses that model for every later step in the chat.
4. Figma is read only through the Figma MCP. If the MCP is not connected, it stops and asks you to connect it.

### Flow
1. `/analyze-req ...` asks you to pick a model.
2. Phase 1: the subagent reads the sources, writes `qe-reports/<feature>-notes.md` and a draft report, and returns its concerns.
3. You answer the concerns (by number, or "skip").
4. Phase 2: the same subagent applies your answers from the notes file (no re-reading of sources) and marks the report FINAL.

## Compare the change with the current code
After `/analyze-req` has produced a FINAL report, `/analyze-gap` answers: if we implement this change, what will conflict, break or stay undefined in the current code? The subagent `huong-gap-analyst` does the reading.
```
/analyze-gap report @login-analysis.md
/analyze-gap report @login-analysis.md ; code = @web and @api ; only the password reset part
```
- Only the report is required. If you do not mention code, it checks the project that is open. The requirement, solution design, Figma link, an area to focus on and an output file are optional.
- It asks for the model first, sends you its concerns, and finishes `qe-reports/<feature>-gap.md` after you answer.
- Findings are in four groups: conflicts, existing code to edit (with the other flows that could break), gaps (existing cases the requirement does not mention) and new parts. Conflicts, edits and gaps have the file and line as proof. The report also lists the flows to retest and the open questions.
- It reads code only as proof of how things work today, and never edits or runs it. It cannot see database content, live settings or services outside the folders you give it. `huong-req-analyst` still never reads code.
- Reports made before the "Change list" section existed also work; the list is then built from the other sections.

Files: `agents/huong-gap-analyst.md` and `skills/analyze-gap/`. Change what it looks for in `gap-checklist.md` and the layout in `gap-template.md`.

## Find bugs in a code change early
As soon as developers have implemented the change, before or after merging, `/find-bugs-early` checks it against the FINAL report from `/analyze-req`. The subagent `huong-bug-finder` does the reading.
```
/find-bugs-early requirement @voucher-analysis.md ; code = @shop-api ; branch feature/voucher
/find-bugs-early check branch feature/voucher in @web and @api with @voucher-analysis.md, only the remove voucher part
```
Write it in your own words, in any order. You can also type only `/find-bugs-early` and mention the files in the next message.

| Mention | If you leave it out |
|---|---|
| The FINAL requirement analysis report | It asks you |
| The code folder(s) or repo | The project that is open |
| The branch to check. A commit, `commit..commit`, "uncommitted" or a `.diff` file also work. | The branch that is open in the repo |
| Another branch to compare with, such as "against develop" | The default branch, such as `main` |
| The report from `/analyze-gap`, requirement or design links, an area to focus on | Not used |

- **You do not have to switch branches.** If the branch is not the open one, the agent reads a temporary copy in `qe-reports/` and deletes it after the final report. Your open branch and files stay as they are. Run `git fetch` first to get the developer's latest commits.
- Before it starts, it tells you what it checks, for example: "Checking `origin/feature/voucher` (7f297a9, 2026-12-23) against `origin/main`: 6 files."
- Changes that are not committed yet are included only when the branch is open in the repo.
- It looks for four types: wrong, missing, not handled, and regression (an existing flow that the change breaks). It follows each possible bug through the code with a concrete input before reporting it. What it cannot prove comes back to you as a numbered concern.
- `qe-reports/<feature>-bugs.md` has a summary, the result per acceptance criterion, and for each bug: title, severity, details, related requirement, wrong code line, steps to reproduce, expected result and actual result. A FINAL bug report is never overwritten; the next run gets a new number.
- **Actual results are read from the code; nothing is run.** Follow the steps to reproduce before you log a bug. It cannot see database content, live settings or services outside the folders you give it.
- It needs Git 2.30 or later (`git --version`) and only uses Git commands that do not change the repository. The change is saved as `qe-reports/<folder>-change.diff`, without `.env`, key and lock files.
- Read each report as input for your testing, not as proof that there are no other bugs.

Files: `agents/huong-bug-finder.md` and `skills/find-bugs-early/`. Change what it looks for in `bug-checklist.md` and the layout in `bug-template.md`.

## Know when the test branch gets new code
If you test on one branch, `/watch-branch` tells you when somebody merges into it, and `/summarize-merge` explains what changed.
```
/watch-branch feature/test in @shop-api
/watch-branch status
/summarize-merge
/summarize-merge everything since Monday, only the voucher part
```
1. `/watch-branch` starts a small background job on your Mac (macOS only). It checks the branch every 15 minutes and uses no AI, so it costs no tokens.
2. When there is new code, a box shows who merged which branch, the commits, the number of files and the pull command:
   - **Open details**: every commit and file. **OK**: you have seen it. **Remind me later**: the box comes back at the next check. It also closes after 10 minutes and comes back, so you do not miss it when you are away.
   - Several merges while you were away are shown together in one box.
3. You pull when it suits you. Then, or before, `/summarize-merge` lets the subagent `huong-merge-summarizer` read only the new code and write `qe-reports/<repo>-<branch>-<commit>-summary.md`: what behaves differently (before → now), what to retest first, what to prepare (migrations, settings, test data) and what is not clear.

| Say, for example | What it does |
|---|---|
| "stop" / "status" / "check now" | Turns it off / shows whether it works / checks right away and answers in the chat |
| "every 30 minutes" | Another interval, from 5 minutes |
| "watch release/1.2 instead" | Another branch. Several branches at the same time also work. |
| "since Monday" / "what will I get when I pull" (with `/summarize-merge`) | Another period than the latest notice |

- **Your code folder is never touched.** The job has its own copy of the branch history in `~/.huong-merge-watcher` and never pulls, switches or merges anything.
- **No extra access is needed.** It uses the Git login you already pull with, on any Git server. The login must work without typing a password: saved in the macOS keychain or an SSH agent. Setup checks this from the background job itself.
- The Mac must be on and connected to the company network (VPN, if you need it to pull). A missed check is made up at the next one. If the checks fail for about 4 hours in a row, you get one box about it.
- Merge commits, squash merges, rebases and direct pushes are all found. Only a merge commit keeps the name of the merged branch; for the others the box shows the commit title and the author. A force push is reported separately, because a normal pull can then go wrong.
- Not put in the diff for the AI: `.env`, key, lock and minified files. They are listed by name.
- The summary is read from the change only, and nothing is run. To check a change against its requirement, use `/find-bugs-early`.
- After you copy a new version of these files, ask `/watch-branch` to watch the same branch again. That updates the background job and keeps its position.
- "stop" deletes the job, its copy and its notices. macOS may show the job as "bash" under System Settings > General > Login Items.

Files: `agents/huong-merge-summarizer.md`, `skills/watch-branch/` (the script) and `skills/summarize-merge/`. Change the layout of the summary in `summary-template.md`.

## Write test cases from the report
After `/analyze-req` has produced a FINAL report, two commands turn it into test cases. Both use the subagent `huong-write-testcases` and follow the same four rules as the analyst (no source code, concerns confirmed with you, model picked first, Figma only through the MCP).
```
/write-tsc-ui report @login-analysis.md ; requirement @docs/login ; SD @login-sd.pdf ; figma https://www.figma.com/design/ABC/App?node-id=12-345
/write-tsc-api report @login-analysis.md ; requirement @docs/login ; SD @login-sd.pdf
```
An area to focus on and an output file are optional, and so is the Figma link for API.
Also mention the gap report, such as `@login-gap.md`, to include regression cases for the flows that `/analyze-gap` found. Expected results still come from the requirement, SD and Figma, not from the code.

Each command writes three files with the same content to `qe-reports/`:
| File | Content |
|---|---|
| `<feature>-ui-testcases.md` or `<feature>-api-testcases.md` | The source: one table per screen or endpoint, one row per step, then the coverage table. Edit this one. |
| `.html` | Sections on the left, their test cases on the right, with an editable Status, search, filters, CSV download and print. |
| `.xlsx` | One row per step, plus a sheet for coverage. |

After editing the `.md`, make the other two again:
```
python .cursor/skills/write-tsc-shared/md_to_html.py qe-reports/login-ui-testcases.md
python .cursor/skills/write-tsc-shared/md_to_xlsx.py qe-reports/login-ui-testcases.md
```
- This needs Python 3 and no extra packages (check with `python --version`). The scripts also warn about duplicate IDs, empty fields and steps without an expected result.
- To check your setup, run them on the files in `examples/`.
- Status in the `.html` is saved in your browser only, not in the `.md` or Excel file. Use Download CSV to keep or share it. It stays when you export the same `.md` again, as long as the file name and Test IDs do not change.

Files: `agents/huong-write-testcases.md`, `skills/write-tsc-ui/`, `skills/write-tsc-api/`, and `skills/write-tsc-shared/` (file layout, scripts and HTML page). Change what gets covered in `ui-rules.md` and `api-rules.md`.

## Record a flow and its locators
`/record-flow` opens a browser, records what you do, and saves a Playwright locator for every element you use, a test step summary and the recorded steps.
```
/record-flow record the login flow at https://test.example.com/login and save the login
/record-flow apply a voucher at https://test.example.com/vouchers, already logged in, test case UI-VOUCHER-003
```
1. Pick the model, then do the flow in the browser. To record an expected result, use the visible, text or value button in the bar at the top of the page, then click the element. You can also click a plain text to check it; inside a link or button use the text button.
2. Close the browser. The subagent `huong-locator-recorder` suggests names, reusable values and text checks, lists weak locators and summarizes the flow as test steps.
3. Confirm or correct them, and give the expected result where it says "To confirm" (or skip). The files are saved to `qe-automation/`:

| File | Content |
|---|---|
| `locators.md` | One table per screen: element, locator, parameter, how it was found, quality, and the flows that use it. Shared by all flows, without duplicates. |
| `flows/<name>.md` | Test steps with expected results, then every recorded step with the values you typed. |

The flow name and the URL are required. The rest is optional, in your own words or in the short form:

| Say, for example | Short form | What it does |
|---|---|---|
| "test case UI-LOGIN-001" | `testcase=UI-LOGIN-001` | Links the flow to a UI test case |
| "save the login" / "already logged in" | `login=save` / `login=use` | Save the login of this recording / start with the saved login. Also works for SSO and one-time codes, because you log in by hand. Save it again when it expires. |
| "hide the card number and tax ID" | `secret=Card number,Tax ID` | Hide what you type in these fields too. Use the labels as they are on the screen. |
| "use only data-qa as test ID" | `testid=data-qa` | Use only this attribute as the test ID, instead of the default list below |
| "on a Pixel 7" | `device=Pixel 7` | Record at mobile size (Android devices only) |
| "in Chrome" | `browser=chrome` | Default: Edge on Windows, Chrome on macOS and Linux |
| "record it again" | `overwrite` | Record a saved flow again |

- **Needs** Node.js 20 or later (`node --version`) and Edge or Chrome. The first run installs `playwright-core` with npm into `.huong-recorder` in your user folder. It does not change your automation project.
- **Private values:** values from fields that the page marks as a password (in any language), fields such as PIN or OTP, and any field without a readable name are replaced before anything is written to disk or read by the model. So are emails, phone numbers and payment card details, by the type of the field or the shape of the value. An email address shown on the page is hidden too. Use `secret=` for other private fields.
- **Saved logins** are in `qe-automation/.auth/`, which Git ignores. Do not share them: they give access to the account.
- **Expected results** come only from checks you mark, from what the recording shows (a new screen, tab or download) or from you. What the recording shows is what the app did, so check it against the requirement.
- **After you close the browser**, the script needs a few seconds to test the locators on copies of the pages. The copies stay in memory and are not saved or sent anywhere.
- Use a test environment, because every click is real. Only elements you use or check are saved.

### Reusable locators and text checks
When you use an element that has similar ones on the page (a product card, a table row, a date), the script compares them. The part that stays the same is kept and the part that changes becomes a parameter:

| Element | Locator | Parameter |
|---|---|---|
| Edit user | `getByRole('row').filter({ has: page.getByText(userName, { exact: true }) }).getByRole('button', { name: 'Edit' })` | userName, for example "Anna" |
| Calendar day | `getByRole('button', { name: day, exact: true })` | day, for example "15" |

- The locator is tried with the value of every similar element on the page, up to 12. It is kept only if each value finds its own element and nothing else. You confirm the parameter names before saving.
- The flow file shows the recorded value, for example `Edit user, userName = "Anna"`.
- If there is only one such element on the page, there is nothing to compare, so the normal locator is saved. Numbers in it are left open where possible, for example `/^Cart \(\d+\)$/`.
- A click on plain text that changes nothing on the page is saved as `Expect text`. Its locator avoids the text itself where the page allows it. If the script is not sure, you choose: check, click or skip.
- A check of a large block, or of the page structure, is reduced to the text you clicked. If you clicked beside the text, you choose which text matters.
- Each click is matched to the element on the page. If the recorder missed a click, or reported another element than the page did, you see it before saving. This can happen when you click while a page is still loading.
- No rule depends on a site, language or currency.

### How a locator is chosen
1. Test ID (`data-testid`, `data-test-id`, `data-test`, `data-qa`, `data-cy`), then role with name, placeholder, label, alt text, text, title, and CSS last. The first one that matches only one element is used.
2. If that is still weak (page layout, position, or an element without a name), the script looks at the page for something better: a stable attribute such as `name` or `href`, a distinctive id, class or icon such as `icon-gear`, then the card, row or section around the element. Generated classes such as `css-1ab9` are skipped.
3. A better locator is used only if, at the moment you click, it matches exactly one element and that is the one you clicked. If there is none, the locator is marked Weak and you see it before saving.

`Check` means it works now but could break if that text, number, id or class changes. A locator with a fixed price, quantity or other number in it is never marked Good. The same goes for a locator with part of a product or person name from another step.

For `getByTestId` to work in your tests, put the same names in `playwright.config`:
```
use: { testIdAttribute: 'data-testid,data-test-id,data-test,data-qa,data-cy' }
```
A list of names was tested with Playwright 1.66. With an older version, use one name here and `testid=` with the same name when you record. Some locators use the `description` option of `getByRole`; if your Playwright version does not know it, update Playwright.

Files: `agents/huong-locator-recorder.md` and `skills/record-flow/`. A sample of both saved files is in `examples/record-flow/`.

## Write Playwright specs from the test cases
`/write-spec` turns test cases into Playwright specs, for UI and for API. You can also just write "write a Playwright spec".
```
/write-spec @login-ui-testcases.md ; only the high ones
/write-spec @voucher-api-testcases.md ; project @shop-e2e
/write-spec group has category A, verify button A displays on the group page
```
1. Pick the model. The subagent `huong-write-spec` reads the test cases and your Playwright project, then shows which files it will create or change, how it makes each precondition true, and its questions. A locator, endpoint or expected result that it cannot find is a question, never a guess.
2. Nothing is written until you say OK. It then writes the specs and checks that Playwright can load them.
3. It runs the new tests only if you allow it and give the command. If the app shows something else than expected, it reports a possible bug and leaves the check as it is.

What a spec looks like:
- One file per feature or endpoint, in one `test.describe` with the tags and annotations that its tests share.
- The title is `<Test ID>: <Test name>`, the priority is a tag such as `@high`, and Requirement and Precondition are annotations, so the report of `/uplift-playwright-ui-report` shows them.
- A fixture makes each precondition true and removes the data afterwards.
- One `test.step` per step of the test case, each with its check.

Good to know:
- **It reuses** the page objects, fixtures, sign-in and company library of your project, and installs nothing. It adds to shared files, but does not change what other tests use, and does not commit.
- **Input:** the `.md` file of `/write-tsc-ui` or `/write-tsc-api` with the status `FINAL`, or your own words. `Manual` cases are left out. For UI, locators come from your project or from `/record-flow`.
- **Your own style:** change `spec-rules.md`, `ui-template.md` and `api-template.md` in `write-spec/references/`. A file `.cursor/rules/playwright-style.mdc` in a project wins over them.
- **Tested** on made-up projects on Linux with Playwright 1.42, 1.50, 1.57 and 1.66. Older versions than 1.42 do not know tags and annotations written this way.

Files: `agents/huong-write-spec.md` and `skills/write-spec/`.

## Find out why tests failed
After a Playwright run, `/analyze-failures` sorts every failed test and shows the proof. You can also just ask "why did these tests fail?".
```
/analyze-failures
/analyze-failures only the voucher tests ; requirement @voucher-analysis.md
/analyze-failures @test-results.zip
```
| Group | What it means | What you get |
|---|---|---|
| Real bug | The app gives another result than the requirement or test case | A bug draft: severity, details, requirement, steps to reproduce, expected and actual result, screenshot |
| Script problem | The app is right, the locator, wait or check is wrong | The line and a suggested fix |
| Flaky | The same test passed on a retry or a re-run | The likely reason |
| Test data | The precondition was not true | What was wrong and how to restore it |
| Environment | A service, sign-in, database or the network did not work | The tests it blocked and what to check |
| Not clear | The proof is missing | A question for you, never a guess |

1. A script without AI reads the recordings of the failed tests and writes the facts: the step, the expected and actual value, similar elements on the page, failed calls and browser errors. Tests that fail in the same way are put together, so 15 failed tests are about 330 lines to read.
2. Pick the model. The subagent `huong-failure-analyst` sorts the tests and opens a screenshot, spec or requirement only when the facts are not enough. A test with an `Issue` annotation is listed as a known bug.
3. You answer its questions. If a second run would decide a test, it asks for your OK and shows the command first.
4. The report is `qe-reports/<run>-failures.md`. Beside it, `<run>-failures/` holds the facts, page texts and screenshots.

Good to know:
- **It needs recordings.** Set `trace: 'retain-on-failure'` under `use` in the Playwright config, so that Playwright keeps `trace.zip` for each failed test. The command offers to set it, and changes nothing else in your project. Without recordings it has only the error text and a screenshot.
- **Runs on a server** (Jenkins, Harness and others): download the `test-results` or `playwright-report` folder of the run and mention it. A `.zip` works too.
- **Analyze before the next run**, because Playwright deletes the old `test-results` when it starts.
- **It never** changes tests, logs bugs or reads the code of the app. To find the wrong line in the app, use `/find-bugs-early`.
- **Private data:** a recording holds everything the test did, also passwords in plain text. The script reads it on your machine and hides passwords, tokens, emails and card numbers before the AI reads the facts. Other personal data and screenshots are not hidden. Do not share `test-results` or `qe-reports`.
- **Expected results:** if only the check in the spec says what is right, it asks you. Mention the requirement or the test cases to get fewer questions.
- **Tested** on made-up projects on Linux with Playwright 1.42, 1.50, 1.57, 1.60 and 1.66, with and without the report of `/uplift-playwright-ui-report`. Needs Node.js 18 or later.

Files: `agents/huong-failure-analyst.md` and `skills/analyze-failures/`. Change how tests are sorted in `sorting-rules.md` and the layout in `failure-template.md`.

## Create a Jenkins job for a project
`/create-jenkins-job` writes a `Jenkinsfile` for one project, and a guide with the steps to create the job in Jenkins. You can also just write "create a Jenkins job for this project".
```
/create-jenkins-job app https://git.example.com/shop/cart.git ; scripts @shop-e2e
/create-jenkins-job app https://git.example.com/shop/cart.git ; scripts @shop-e2e ; example @Jenkinsfile ; every night
/create-jenkins-job run shop-cart every working day at 6
```
1. Pick the model. The subagent `huong-jenkins-builder` finds how your project is installed and run, then shows every value with where it comes from, and its questions. An address, label or credentials ID that it cannot find is a question, never a guess.
2. The first time, it asks about your company network. The answers are saved, so the next project does not ask again. If you do not know an answer, it writes the questions as a message for your Jenkins administrator. A Jenkinsfile that already works in your company answers most of them: mention it.
3. After your OK, a script without AI writes these files in the folder `jenkins/` of your automation project:

| File | Content |
|---|---|
| `company.json` | The network settings, the same for every project |
| `<name>.json` | The settings of this job |
| `<name>.Jenkinsfile` | The pipeline. Do not edit it: change the settings and run the command again. |
| `<name>-setup.md` | The credentials to add, the steps to create the job, and what to check if a stage fails |

What the job does:
- **Check the private network:** can this machine reach the package registry and the test environment? If not, it says which address, before anything is installed.
- **Get the app and the scripts** from their two Git links. You choose the branches when you start the job.
- **Install** the scripts. If you want, the job also installs and starts the app, and stops it at the end.
- **Run the scripts** for the environment and tag you choose. The report is saved with the run, also when tests fail.

Good to know:
- **Passwords and tokens stay in Jenkins.** The files hold only the names (IDs) of the credentials, and the script refuses addresses that contain a password. It does not recognize every secret, so look at the JSON files before you commit.
- **The files hold company addresses.** Commit them only to a private repository.
- **It never** calls Jenkins, runs your tests or commits. You create the job with the guide.
- **For another automation project,** mention the `company.json` that you already have.
- **If the app is already deployed,** the job tests that version. The app branch then only shows what is new in the app, under **Changes** in Jenkins.
- **Download the report to open it.** Jenkins blocks scripts and styles in saved pages by default.
- **Not covered:** Windows machines, Kubernetes pods where a container must be named, pipelines built on a shared company library, and a proxy that needs a password.
- **Tested** with made-up projects on Jenkins 2.346 on Linux: with and without a proxy, a private registry, an app that the job starts, and failing tests. Not tested yet: running inside a Docker image, Node.js from the Jenkins tools, Git over SSH, and a current Jenkins.

Files: `agents/huong-jenkins-builder.md` and `skills/create-jenkins-job/`. All settings are explained in `settings.md`. The pipeline itself is in `jenkins_job.mjs`.

## Uplift the Playwright UI report
`/uplift-playwright-ui-report` adds a one-page HTML report to your Playwright project that is small enough to email to stakeholders. You can also just write "uplift playwright UI report".
```
/uplift-playwright-ui-report @shop-e2e
/uplift-playwright-ui-report @shop-e2e ; title "Shop regression" ; one file only ; at most 5 MB
/uplift-playwright-ui-report change the title to "Release 1.4"
```
1. Pick the model. The subagent `huong-report-uplifter` looks at the Playwright config and a few specs, then lists the changes and its concerns.
2. Nothing changes until you say OK. It then adds the folder `qe-report/`, changes the import of `test` and `expect` in your files, and adds one line to `reporter` in the config. Test steps, checks and your other reports stay as they are.
3. If you agree, it runs one test so you can check the report.

After that, every Playwright run writes the report to `playwright-ui-report/`, without AI:

| File | Content |
|---|---|
| `ui-test-report-<environment>-email.html` | All test cases. Screenshots of failed tests only. If the file is still over the size limit (7 MB), it keeps fewer screenshots. |
| `ui-test-report-<environment>-full.html` | The same, with every screenshot. |

The report shows the summary first: the numbers, the pass rate (of the tests that ran), the test environment, browser and version, and run date. Below it is one list of test cases, failed ones first, with filters and a search box. "Details" opens a test case: its pre-condition, then the steps in the columns Step, Action and Screenshot. Each step has its result, screenshot, Verify lines and checks (expected, actual, result), and the console log if you want it. The "Theme" button switches between light and dark.

- **Settings** are in `qe-report/settings.ts`: title, logo, test environment, one or two files, size limit, folder and file name, console log (`showLog`, off), automatic screenshots, parts of the page to cover, and more text to hide. Ask the command to change them, or edit the file.
- **Names** of test cases come from the title of `test`, such as `UI-CART-001: Verify the total`. If your specs are written as `test.describe('UI-CART-TC001: Verify the total')` with `test('Pre-condition: ...')` inside, the name comes from the `test.describe`, and the title of the test is shown as the pre-condition.
- **Steps** come from `test.step`. A test without steps shows its checks together with one screenshot. The check name is the message in `expect(locator, 'Product price')`; without a message it is made from the check and the locator.
- **Verify lines** are the text of your own log calls, such as `log.details('Verify the total is $36.00')`. They need the line `watchLog(log, 'details')` once, where your project makes or exports its logger; the command proposes the place. Specs do not change. A Verify line has no result of its own: the checks below it show that. `verifyLines` in the settings says which texts count.
- **Annotations** of a test and of its `test.describe`, such as Requirement or Precondition, are shown when you open the test case, above the steps. A test without annotations shows nothing there. A type that starts with `_` is left out.
- **Screenshots** that a step already attaches are used. If a step has none, the report takes one of the visible part of the page. They are made smaller with a browser that is already on the machine, so no package is added. In a trial with 60 tests and 300 steps this took about 5 seconds longer in total.
- **Private data:** passwords and tokens are hidden in logs, checks and step names. A screenshot shows what the page showed, so look through the first report before you send it. Use `coverOnScreenshots` and `hide` for other private data.
- **Old results cannot be converted**, because Playwright does not save the actual value of a passed check. Run the tests once after the setup.
- `npx playwright test --reporter=...` replaces every reporter in the config, so that run makes no report. Parallel machines (shards) each make their own report.
- **Needs** Node.js 18.17 or later. Tested with Playwright 1.40, 1.50, 1.57, 1.58, 1.63 and 1.66, TypeScript and JavaScript. Verify lines are tested with 1.42, 1.57 and 1.63.
- **Undo:** ask the command to remove the report. It changes the imports back.
- After you copy a new version of these files, run the command again on the project. It updates the report and keeps your settings. The other files in `qe-report/` are replaced, so your own design changes in them would be lost.

Files: `agents/huong-report-uplifter.md` and `skills/uplift-playwright-ui-report/` (the setup script and the report template in `assets/qe-report/`). Change the page design in `page.ts`.

## Model choice: what Cursor can and cannot enforce
- The skill launches the subagent with the model you picked, every time. Cursor lets the parent agent name a model when it launches a subagent.
- The main chat itself always runs on the model in Cursor's model picker. An agent cannot change that, so set the picker yourself if you want the main chat on the same model.
- Some Cursor versions have been reported to ignore the subagent model and run the parent's model instead. If you need to be sure, set the model picker to the same model; the subagent's `model: inherit` then gives the same result either way.

## Read-only option
The subagent has `readonly: false` only so it can write the report file. If you set `readonly: true`, it cannot write, so it has to send the full report back to the main chat, which costs more tokens there.
