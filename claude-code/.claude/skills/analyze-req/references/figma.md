# Reading Figma cheaply (Figma MCP only)

Use the Figma MCP tools only. Never fetch figma.com from the web and never ask for exported images. If the Figma MCP is missing or not authenticated, stop with `BLOCKED: Figma MCP not available`.

Tool names differ by Figma MCP version; use the closest match.

1. Take the node id from the link (`node-id=12-345` means `12:345`). If the link has no node id, raise it as a concern and read the page metadata only.
2. `get_metadata` on that node first: it returns the layer tree (names, ids, sizes) without styling. Use it to list the screens and states that exist.
3. Call `get_design_context` (or `get_code`) only on the frames that matter for a requirement item, one frame at a time. Never on a whole page or the file root.
4. `get_screenshot` only when text or a state cannot be read from the structure. At most 3 per run.
5. `get_variable_defs` only when a requirement mentions tokens, themes or limits that live in variables.

What to collect per frame: screen name, visible fields and their labels, buttons and actions, validation and error messages, empty/loading/error/success states, and any annotations or dev notes.
