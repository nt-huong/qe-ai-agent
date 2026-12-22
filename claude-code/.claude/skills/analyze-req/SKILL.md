---
name: analyze-req
description: Analyze a requirement against its solution design and Figma design for gaps, conflicts and test scenarios.
argument-hint: req=<link|folder> sd=<link|folder> figma=<link> [focus=<area>] [out=<file>]
disable-model-invocation: true
context: fork
agent: req-analyst
---
Analyze this feature. Inputs: $ARGUMENTS

Inputs may be links, local folders/files, or Figma links. A missing input is not an error: analyze with what you have and list it under "Inputs".

Steps
1. Index first, read second
   - Folder: Glob/Grep it, then Read only the files and sections that describe this feature.
   - Link: open it with the matching MCP tool if one is connected (Confluence, Jira, Drive, Notion...), otherwise WebFetch.
   - Figma: follow ${CLAUDE_SKILL_DIR}/references/figma.md.
   - If `focus=` is given, analyze only that area.
2. Build a short internal list of requirement items (REQ-1, REQ-2...) with their source. Do not print it.
3. Check each item against SD and UI with ${CLAUDE_SKILL_DIR}/references/checklist.md.
4. Write the report using ${CLAUDE_SKILL_DIR}/references/report-template.md to the `out=` path, or to `qe-reports/<feature-slug>-analysis.md` if none is given.
5. Your final reply (all the caller sees) is at most 12 lines: report path, counts per section, the top 5 blocking issues, the first 3 open questions.
