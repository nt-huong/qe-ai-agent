---
name: record-flow
description: Record a flow in a real browser and save its Playwright locators, a test step summary and the recorded steps. Run with /record-flow followed by a flow name and the URL of a test environment.
argument-hint: name=<flow> url=<start page> [testcase=<Test ID>] [login=<save|use>] [secret=<fields>] [testid=<attribute>] [device=<device>] [browser=<msedge|chrome>] [overwrite]
disable-model-invocation: true
---
You orchestrate. A script records the browser, and the `huong-locator-recorder` subagent names the screens and elements and summarizes the test steps. Do not read the draft, `locators.md` or any code yourself.

Input: $ARGUMENTS

Accepted (any order): `name` `url` `testcase` `login=save|use` `secret` `testid` `device` `browser` `overwrite`.

1. Check the input: `name` and `url` are required. If one is missing, ask for it and wait. If the URL looks like production, ask the user to confirm first, because every click is real.
2. Choose the model
   - If a model was already chosen earlier in this chat (also by another QE skill), reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use to name the screens and elements?" options: sonnet, opus, haiku, fable. Wait for the answer.
   - Pass that model in the `model` parameter of every `huong-locator-recorder` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on it."
3. Before you start the recorder, tell the user: "A browser and a small Playwright window will open. Do the flow as normal. To record an expected result, use the visible, text or value button in the bar at the top of the page, then click the element. You can also just click a plain text to check it. For text inside a link or button, use the text button, because a click there is a real click. Do this after each important action, so the summary has an expected result. If the bar covers something, drag it aside. Wait until a page has loaded before the next click. To check a text, click the text itself, not the area around it. Close the browser when you finish."
4. Start the recorder from the workspace root, with only the options the user gave:
   ```
   node .claude/skills/record-flow/scripts/record_flow.js record --name "<flow>" --url "<url>" --testcase "<ID>" --login <save|use> --secret "<names>" --test-id "<attribute>" --device "<device>" --browser <msedge|chrome> --overwrite
   ```
   - If the script is in the user folder, use its full path in quotes, never `~`: on Windows `"C:\Users\<name>\.claude\skills\record-flow\scripts\record_flow.js"` (get the folder from `$env:USERPROFILE`), on macOS/Linux `"$HOME/.claude/skills/record-flow/scripts/record_flow.js"`.
   - Run it in the background, because it runs until the user closes the browser. If you are not told when it ends, ask the user to say "done" after closing the browser, then read its output. Never stop it or start a second one while the user is recording.
   - On `ERROR: EXISTS`, ask the user for another name or permission to record it again (`--overwrite`). On any other `ERROR`, show it and stop. If `node` is not found, ask the user to install Node.js 20 or later.
5. Launch `huong-locator-recorder` with the chosen model and this prompt: `PHASE 1` + the `DRAFT:` and `NAMES:` paths from the output + the path `qe-automation/locators.md`.
6. Show its reply as is and ask: "Are the names, reusable values, text checks and test steps right? Send corrections, and the expected result for each 'To confirm' step, or say ok to save as is." If it lists steps it is not sure about, ask for each one: check the text, a real click or skip; which of two elements was clicked; or which text of a large block matters. An ok alone does not answer those. Wait. If there are corrections or answers, launch the subagent again with the same model and `PHASE 2`, the paths and the corrections.
7. Save with the same script path: `node <script> save --name "<flow>"`
   - On `CONFLICT` lines, show the saved and new locators and ask for each: use new, keep both (with another name), or record again. Then launch the subagent with the same model and `PHASE 2`, the paths, the lines and the answers, and save again.
   - On `NAMES:` lines, launch the subagent with the same model and `PHASE 2`, the paths and those lines, then save again. Do this at most twice, then show what is left.
8. Show the `SAVED:` and `ELEMENTS:` lines and link both files. Do not repeat their content in chat. If the user recorded with `login=save`, say once that the saved login is in `qe-automation/.auth/`, gives access to that account, and must not be shared.
