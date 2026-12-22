---
name: analyze-req
description: Analyze a requirement against its solution design and Figma design for gaps, conflicts and test scenarios.
argument-hint: req=<link|folder> sd=<link|folder> figma=<link> [focus=<area>] [out=<file>]
disable-model-invocation: true
---
You orchestrate; the `huong-req-analyst` subagent does the reading. Do not read the requirement, SD, Figma or any code yourself.

Input: $ARGUMENTS

1. Choose the model – always first
   - If a model was already chosen earlier in this session, reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use for this analysis?" options: sonnet, opus, haiku, fable. Wait for the answer.
   - Pass that model in the `model` parameter of every `huong-req-analyst` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on the same model."
2. Check Figma MCP: if a Figma link is given and no Figma MCP tool is available, stop and ask the user to connect it (`/mcp`).
3. Phase 1: launch `huong-req-analyst` with the chosen model and the prompt `PHASE 1` + the input above.
4. If the reply starts with `BLOCKED`, show it and stop. Otherwise show the concerns as is and ask the user to answer them (by number; "skip" is fine). With no concerns, ask "No concerns found. Finalize the report?". Wait for the answer.
5. Phase 2: launch `huong-req-analyst` again with the same model and `PHASE 2`, the notes and report paths from phase 1, and the user's answers.
6. Show the final summary as is and link the report. Do not open or repeat the report unless asked.
