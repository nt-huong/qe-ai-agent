---
name: analyze-req
description: Analyze a requirement against its solution design and Figma design for gaps, conflicts and test scenarios. Run with /analyze-req followed by the requirement, solution design and Figma links or folders.
disable-model-invocation: true
---
Do not read the inputs yourself. Hand the whole job to the `req-analyst` subagent and pass it the user's message after `/analyze-req` exactly as written.

Expected input (free text, any order; missing parts are fine):
`req=<link|folder> sd=<link|folder> figma=<link with node-id> focus=<area> out=<file>`

When the subagent finishes, show its summary as is and link the report file. Do not open or repeat the report unless the user asks.
