---
name: record-flow
description: Record a flow in a real browser and save its Playwright locators, a test step summary and the recorded steps. Run with /record-flow, then mention the inputs in your own words.
argument-hint: <flow name> <URL> and any option in your own words
disable-model-invocation: true
---
You orchestrate. A script records the browser, and the `huong-locator-recorder` subagent names the screens and elements and summarizes the test steps. Do not read the draft, `locators.md` or any code yourself.

The user writes in their own words, in any order and language, with @ mentions, links or paths. `key=value` also works. Example: `/record-flow record the login flow at https://test.example.com/login and save the login`

Input: $ARGUMENTS

1. Work out the input from what the user wrote.
   | Input | How to recognize it | If it is not there |
   |---|---|---|
   | URL → `--url` | the link of the start page | required, ask |
   | Flow name → `--name` | what the flow does, as a short English name in lower case with hyphens: "the login flow" is `login`, "áp voucher" is `voucher-apply` | required, ask |
   | Test case → `--testcase` | a test ID such as `UI-LOGIN-001` | leave out |
   | Save the login → `--login save` | "save the login", "lưu đăng nhập" | leave out, never save it unasked |
   | Use the saved login → `--login use` | "already logged in", "use the saved login" | leave out |
   | Fields to hide → `--secret` | "hide the card number". Pass the label exactly as it is on the screen. If the user may have described or translated it, ask for the label, because a label that does not match hides nothing | leave out |
   | Test ID attribute → `--test-id` | "use only data-qa" | leave out |
   | Device → `--device` | an Android device such as "Pixel 7" | leave out |
   | Browser → `--browser` | Edge is `msedge`, Chrome is `chrome` | leave out |
   | Record a saved flow again → `--overwrite` | "record it again", "replace the old one" | leave out |
   - If the user typed only the command, reply with one line: "Send the flow name and the URL of a test environment." Then wait.
   - Never guess an option. If the wording could mean two things, ask one short question.
   - If the URL or the name is missing, ask for it in one message and wait. If the user mentions the login but it is not clear whether to save it or use a saved one, ask.
   - Talk to the user in the language they use: also translate the fixed texts below and what the subagent returns, without changing the content. The files stay in English.
   - If the URL looks like production, ask the user to confirm first, because every click is real.
   - When the input is complete, tell the user in one line what you will use for what, then continue without waiting: "Recording `login` at <URL>. The login will be saved."
2. Choose the model
   - If a model was already chosen earlier in this chat (also by another QE skill), reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use to name the screens and elements?" options: sonnet, opus, haiku, fable. Wait for the answer. Ask it together with any question from step 1.
   - Pass that model in the `model` parameter of every `huong-locator-recorder` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on it."
3. Before you start the recorder, tell the user: "A browser and a small Playwright window will open. Do the flow as normal. To record an expected result, use the visible, text or value button in the bar at the top of the page, then click the element. You can also just click a plain text to check it. For text inside a link or button, use the text button, because a click there is a real click. Do this after each important action, so the summary has an expected result. If the bar covers something, drag it aside. Wait until a page has loaded before the next click. To check a text, click the text itself, not the area around it. Close the browser when you finish."
4. Start the recorder from the workspace root, with only the options from step 1:
   ```
   node .claude/skills/record-flow/scripts/record_flow.js record --name "<flow>" --url "<url>" --testcase "<ID>" --login <save|use> --secret "<names>" --test-id "<attribute>" --device "<device>" --browser <msedge|chrome> --overwrite
   ```
   - If the script is in the user folder, use its full path in quotes, never `~`: on Windows `"C:\Users\<name>\.claude\skills\record-flow\scripts\record_flow.js"` (get the folder from `$env:USERPROFILE`), on macOS/Linux `"$HOME/.claude/skills/record-flow/scripts/record_flow.js"`.
   - Run it in the background, because it runs until the user closes the browser. If you are not told when it ends, ask the user to say "done" after closing the browser, then read its output. Never stop it or start a second one while the user is recording.
   - On `ERROR: EXISTS`, ask the user for another name or permission to record it again (`--overwrite`). If there is no saved login for the site, offer to record with `--login save`. On any other `ERROR`, show it and stop. If `node` is not found, ask the user to install Node.js 20 or later.
5. Launch `huong-locator-recorder` with the chosen model and this prompt: `PHASE 1` + the `DRAFT:` and `NAMES:` paths from the output + the path `qe-automation/locators.md`.
6. Show its reply as is and ask: "Are the names, reusable values, text checks and test steps right? Send corrections, and the expected result for each 'To confirm' step, or say ok to save as is." If it lists steps it is not sure about, ask for each one: check the text, a real click or skip; which of two elements was clicked; or which text of a large block matters. An ok alone does not answer those. Wait. If there are corrections or answers, launch the subagent again with the same model and `PHASE 2`, the paths and the corrections.
7. Save with the same script path: `node <script> save --name "<flow>"`
   - On `CONFLICT` lines, show the saved and new locators and ask for each: use new, keep both (with another name), or record again. Then launch the subagent with the same model and `PHASE 2`, the paths, the lines and the answers, and save again.
   - On `NAMES:` lines, launch the subagent with the same model and `PHASE 2`, the paths and those lines, then save again. Do this at most twice, then show what is left.
8. Show the `SAVED:` and `ELEMENTS:` lines and link both files. Do not repeat their content in chat. If the login was saved, say once that the saved login is in `qe-automation/.auth/`, gives access to that account, and must not be shared.
