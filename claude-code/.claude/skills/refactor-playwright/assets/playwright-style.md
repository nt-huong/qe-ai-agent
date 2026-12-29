# How we write Playwright tests

- Shared setup: import `test` and `expect` from `<fixtures file>`, and take `<fixture name>` in the test. No own `beforeEach` for it, no `context.close()`.
- One page object per screen in `<pages folder>`, up to about 300 lines. An area of the screen (tile, table, dialog) is a component in `<components folder>` with one `root`.
- Example to copy: `<pilot page object>` with `<pilot spec>`.
- Locators: test ID first (constant in `<test IDs file>`), then role, then label or text. No XPath. Only in page objects and components, never in a spec.
- Elements that differ only in a value, such as a question or a column: one method with a typed parameter.
- `expect` waits by itself. No wait before it, no fixed pause. Time limits: <where the limit is set>.
- Checks: `<prefix>...` methods that say what they expect. No true/false parameter. Always `await`.
- Texts and statuses by name from `<constants folder>`, not by position.
- Test data: `<builder>` plus what is special for the test case. Data files do not import from page objects.
- Test title: <the team's format>. Each test case step is one `test.step`.
- New specs: one `test.describe` per file, named after the feature or endpoint, with the tags and annotations that all its tests share. One annotation `Precondition` per condition; a fixture makes it true and cleans up.
- Never comment out a check to make a test pass.
