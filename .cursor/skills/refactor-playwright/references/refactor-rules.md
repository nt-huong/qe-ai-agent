# Refactor rules for Playwright tests

The agent reads this file before it changes a screen. Edit it to change the style for every project. A style file inside a project (`playwright-style`) wins over this one.

## Never change
- What a test does: its steps, actions, checks, expected values, test data, tags and their order.
- Which element a locator finds. Locator order for new or shared code: test ID, then role, then label or text. Never ask developers for new test IDs.
- Test titles and step titles, spec file names and folders, unless the user allowed it (`ALLOWED CHANGES`).
- Anything under `LEAVE AS IT IS`: commented-out checks, checks without `await`, fixed pauses, skipped checks, screenshots right after a click, open connections. Report them; the user decides.
- Company libraries and wrappers, Playwright projects, sign-in, pipelines.

## 1. Shared setup goes in one fixture file
Replaces the same `beforeEach` and `afterEach` in every spec. Put it in the folder the project already uses for shared code.
```ts
// support/fixtures.ts
import { test as base } from '@playwright/test';
export const test = base.extend<{ shop: ShopLibrary }>({
  shop: async ({ page }, use) => {
    await use(new ShopLibrary(page)); // everything the old beforeEach did, in the same order, goes above this line
  },
});
export { expect } from '@playwright/test';
```
- The spec imports `test` and `expect` from this file and takes `{ shop }` instead of `{ page }`. Variables outside the test (`let shop`) go away.
- A fixture starts only when a test uses it. If the old `beforeEach` did something for tests that do not use the object, make the fixture `{ auto: true }`.
- Playwright closes its own `page` and `context`. Drop `context.close()` for those; keep closing what the project opened itself.

## 2. A page object holds the locators, actions and checks of one screen
- Up to about 300 lines. A bigger one is split by area of the screen: a tile, a table, a dialog. Each area becomes a component with one `root`:
```ts
export class OrderTile {
  readonly root: Locator;
  constructor(page: Page) { this.root = page.getByTestId(HOME_IDS.orderTile); }
  get status(): Locator { return this.valueOf('Order'); }
  private valueOf(label: string): Locator { return this.root.getByText(label, { exact: true }).locator('..').getByTestId(HOME_IDS.badge); }
}
```
- The page object keeps the component as a field (`readonly orderTile = new OrderTile(this.page)`), and callers use `home.orderTile.status`. Move the callers in the same change; leave no copy behind.
- Types used by several files go to the models folder, helper functions to the shared code folder, not in a page object.
- No new base classes, factories or wrappers. Extract only what is used at least twice.

## 3. Members that differ only in a value become one method
```ts
// before: giftRadiosYes, giftRadiosNo, expressRadiosYes, expressRadiosNo, ...
// after
radio(name: QuestionName, value: YesNo): Locator { ... }
async answer(name: QuestionName, value: YesNo) { await this.radio(name, value).click(); }
```
- Do this when the difference is a business value: a question, a tile, a column, a row. Use a type with the allowed values, not `string`.
- Leave plain getters such as `get nameInput() { return this.page.getByTestId(IDS.nameInput); }`. They look alike but name different elements.

## 4. Wait once
`expect` and actions wait by themselves. Remove a wait directly before a check of the same element that waits at least as long:
```ts
await waitForVisible(this.header, 20000);                   // remove
await expect(this.header).toBeVisible({ timeout: 20000 });  // keep
```
- If the next use waits shorter, or is another element, keep the wait, or give the check the longer limit.
- Keep every `expect`, also `toBeVisible` before `toHaveText`.
- Never add a fixed pause.

## 5. One place for time limits
- Most limits have the same value: name it once, for example `const LONG = 20_000` next to the shared code. With the user's OK, set it as `expect: { timeout }` in the config; then `{ timeout }` can go from the checks.
- Keep a limit that differs on purpose. Never make one shorter.

## 6. A check says what it expects
```ts
// before: verifyGiftMessageDisplayed(isDisplayed: boolean) with if and else
async expectGiftMessage() { await expect(this.giftMessage).toBeVisible(); }
async expectNoGiftMessage() { await expect(this.giftMessage).toBeHidden(); }
```
- Keep the project's own prefix (`verify`, `check` or `expect`); do not mix two.

## 7. Constants
- Test IDs of a screen in one constant, written once. No constant for a value that is used once and says what it is.
- Split a big constants file by kind: test IDs, messages, statuses, users. Move the imports with it.
- Texts by name, not by position: `QUESTIONS.gift`, not `QUESTIONS[0]`.

## 8. Parent elements
- One private helper per component for "the value next to this label", with `locator('..')`. No long XPath.
- `filter({ has: ... })` is clearer, but it is a different locator. Use it only if the user agrees.

## 9. Test data
- A file per test case holds only what is special for that case. The rest comes from one builder: `buildOrder({ customer: { city: 'Hue' } })`.
- Data files never import from page objects.
- The values that reach the page stay the same.

## 10. Specs and step helpers
- A spec reads as the test case: steps, actions, checks. No locators and no waits in it.
- Steps shared by two or more specs go to a step helper. Do not hide the steps that the test is about.
- With `titles` allowed, also use the style of new specs (`/write-spec`):
  - The title is the test case name.
  - The tests of a file are in one `test.describe`, named after the feature or endpoint. Tags stay as they are.
  - Each precondition that the spec or its data names in a comment or title becomes one `annotation: { type: 'Precondition', description }`. One that all tests share goes on `test.describe`.

## 11. Comments
Keep comments that say why. Remove those that repeat the name of the method.
