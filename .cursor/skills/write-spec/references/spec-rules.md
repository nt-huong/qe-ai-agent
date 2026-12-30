# Rules for a Playwright spec

The agent reads this file before it writes a spec. Edit it to change the style for every project. A style file inside a project (`playwright-style`) wins over this one.

## 1. File
- One file per feature (UI) or per endpoint (API). A new case of the same feature goes in the file that exists.
- Folder, file name and format as in the project's other specs. The name must fit `testMatch` in the config, or Playwright does not see the file.
- If the project has one file per test case, ask: (a) one file per feature, or (b) as it is today.
- `test` and `expect` come from the project's fixture file.
- Reuse what the project and its company library have: page objects, API clients, fixtures, data builders, sign-in, steps with a screenshot or log. Write a new one only if nothing fits. No new packages. If the project already has a schema package such as Zod, use it for response bodies.

## 2. `test.describe`
- One per file. Its name is the feature or the endpoint: `Group page: button A`, `POST /api/orders`. The search box of the report finds the tests by it.
- Everything that all its tests share is written here once: the tag `@UI` or `@API`, and shared annotations.

## 3. Test
- Title: `<Test ID>: <Test name>`, both as in the test case. If a case has no ID or name: the next free `UI-<AREA>-001` or `API-<AREA>-001`, and `Verify <what> <result> when <condition>`.
- Tag: the priority, `@high`, `@medium` or `@low`. Other tags only if the project uses them or the user asks.
- Annotations, only for what is there:

| Type | Text | Comes from |
|---|---|---|
| `Requirement` | The IDs, such as `REQ-1/AC1` | Business cover |
| `Precondition` | One annotation per condition, in the words of the test case | Precondition |
| `Issue` | The link | The user |

- An annotation only informs the reader of the report; a fixture makes it true. Never put passwords, tokens or customer data in it.
- A test checks one purpose, and runs alone, in any order and in parallel. No variables shared between tests, no `serial`.
- Cases that differ only in data: one loop around `test()`, each with its own ID and title.

## 4. Precondition and cleanup
- The test makes each precondition true itself, through a fixture: the API or the project's database helper, not the screen. It never relies on data that an earlier run left behind.
- Use it in the first step: `Precondition: create a group with category A`.
- What a test creates, the fixture removes after `use()`, so also when the test fails. This includes the Cleanup column.
- Names that must be unique get a unique ending.
- Sign-in and roles: the project's own way. Secrets come from where the project keeps them.

## 5. Steps and checks
- One `test.step` per step of the test case, in its words, without the number: the report counts them. If the project has its own step helper with a screenshot or log, use that.
- Screenshots that are named after the spec file overwrite each other when a file has several tests. Use the Test ID in the name; if a shared helper makes the name, ask.
- A step ends with the check of its expected result, with the exact value from the test case.
- The checks that the test is about are in the spec. Page objects and API clients act and read. If the project's page objects have their own check methods, use those.
- Give every check a name for the report: `expect(groupPage.buttonA, 'Button A').toBeVisible()`.
- On a page, use the checks that wait by themselves, always with `await`. Not `expect(await button.isVisible()).toBe(true)`.
- Before "is not displayed", check something that proves the page has loaded.

## 6. Locators
- Only in page objects and components, never in a spec.
- Order: test ID, role with name, label or text. No XPath, no CSS classes. Never ask developers for new test IDs.
- Take them from the project, from the recorder (`qe-automation/locators.md`) or from the user. Never make one up.

## 7. Never in a spec
- Fixed pauses, `networkidle`, `force: true`, a longer time limit to get a test green.
- `if`, `try` or `catch` in a test, `test.only`, a skipped test without a reason, a check that is commented out.
- Passwords, full addresses, names of test environments, `console.log`.
