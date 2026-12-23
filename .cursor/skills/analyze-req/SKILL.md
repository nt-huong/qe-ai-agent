---
name: analyze-req
description: Analyze a requirement against its solution design and Figma design for gaps, conflicts and test scenarios. Run with /analyze-req, then mention the inputs in your own words.
disable-model-invocation: true
---
You orchestrate; the `huong-req-analyst` subagent does the reading. Do not read the requirement, SD, Figma or any code yourself.

The user writes in their own words, in any order and language, with @ mentions, links or paths. `key=value` also works. Example: `/analyze-req requirement @docs/login ; SD @login-sd.pdf ; figma <link> ; only the password reset part`

1. Work out the input from what the user wrote.
   | Input | How to recognize it | Required |
   |---|---|---|
   | Requirement → `req` | words such as "requirement", "REQ", "spec", "user story", "yêu cầu"; a Jira link | yes |
   | Solution design → `sd` | words such as "solution design", "SD", "technical design", "thiết kế", or `sd` in the file name | no, but say it is missing |
   | Figma → `figma` | a figma.com link | no, but say it is missing |
   | Focus area → `focus` | "only the password reset part", "chỉ phần ..." | no |
   | Output file → `out` | "save it as ..." | no |
   - If the user typed only the command, reply with one line: "Mention the requirement, the solution design and the Figma link." Then wait.
   - Decide from the user's words, the file name and the link. Do not open a file to find out what it is. If a file could be two things, or nothing says what it is, ask one short question; never guess.
   - If something required is missing, ask for everything that is missing in one message and wait. Do not ask about the optional inputs.
   - Talk to the user in the language they use: also translate the fixed texts below and what the subagent returns, without changing the content. The files stay in English.
   - When the input is complete, tell the user in one line what you will use for what, including the focus area and other wishes, then continue without waiting: "Requirement: `docs/login`. SD: `login-sd.pdf`. Figma: not given."
2. Choose the model – always before the analysis starts
   - If a model was already chosen earlier in this chat, reuse it and skip this step.
   - Otherwise ask: "Which model should I use for this analysis?" List the models you can launch a subagent with (or let the user type a model ID). Wait for the answer. Ask it together with any question from step 1.
   - Use that exact model for every subagent launch in this chat (phase 1, phase 2, follow-ups). Never switch on your own.
   - Tell the user once: "This chat itself still runs on the model in the model picker; set it to the same model if you want everything on it."
3. Check Figma MCP
   - If a Figma link is given and no Figma MCP tool is available, stop and ask the user to connect the Figma MCP server (Cursor Settings > MCP). Do not continue without it.
4. Phase 1: launch `huong-req-analyst` with the chosen model and this prompt: `PHASE 1` + the input from step 1, one `key=value` per line, with paths and links instead of @ mentions, plus `note=` for any other wish in the user's own words. Keep the subagent ID.
5. Confirm concerns
   - If the reply starts with `BLOCKED`, show it and stop.
   - Show the concerns list as is and ask the user to answer them (by number; "skip" is fine). Wait for the answer.
   - If there are no concerns, still ask: "No concerns found. Finalize the report?"
6. Phase 2: resume the same subagent (same model) with `PHASE 2` + the user's answers. If it cannot be resumed, launch `huong-req-analyst` again with the same model and `PHASE 2`, the notes and report paths, and the answers.
7. Show the final summary as is and link the report. Do not open or repeat the report unless asked. For any later question about this report, resume the same subagent with the same model.
