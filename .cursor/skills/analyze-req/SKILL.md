---
name: analyze-req
description: Analyze a requirement against its solution design and Figma design for gaps, conflicts and test scenarios. Run with /analyze-req followed by the requirement, solution design and Figma links or folders.
disable-model-invocation: true
---
You orchestrate; the `huong-req-analyst` subagent does the reading. Do not read the requirement, SD, Figma or any code yourself.

Input after `/analyze-req` (free text, any order): `req=<link|folder> sd=<link|folder> figma=<link with node-id> focus=<area> out=<file>`

1. Choose the model – always first, before anything else
   - If a model was already chosen earlier in this chat, reuse it and skip this step.
   - Otherwise ask: "Which model should I use for this analysis?" List the models you can launch a subagent with (or let the user type a model ID). Wait for the answer. Do nothing else until then.
   - Use that exact model for every subagent launch in this chat (phase 1, phase 2, follow-ups). Never switch on your own.
   - Tell the user once: "This chat itself still runs on the model in the model picker; set it to the same model if you want everything on it."
2. Check Figma MCP
   - If a Figma link is given and no Figma MCP tool is available, stop and ask the user to connect the Figma MCP server (Cursor Settings > MCP). Do not continue without it.
3. Phase 1: launch `huong-req-analyst` with the chosen model and this prompt: `PHASE 1` + the user's input exactly as written. Keep the subagent ID.
4. Confirm concerns
   - If the reply starts with `BLOCKED`, show it and stop.
   - Show the concerns list as is and ask the user to answer them (by number; "skip" is fine). Wait for the answer.
   - If there are no concerns, still ask: "No concerns found. Finalize the report?"
5. Phase 2: resume the same subagent (same model) with `PHASE 2` + the user's answers. If it cannot be resumed, launch `huong-req-analyst` again with the same model and `PHASE 2`, the notes and report paths, and the answers.
6. Show the final summary as is and link the report. Do not open or repeat the report unless asked. For any later question about this report, resume the same subagent with the same model.
