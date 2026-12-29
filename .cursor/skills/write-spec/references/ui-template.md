# UI template

The names are made up. Take folders, file names, helpers and import paths from the project.

## Spec: one file per feature
```ts
// tests/group-button-a.spec.ts
import { test, expect } from '../support/fixtures';
import { GroupPage } from '../pages/GroupPage';

test.describe('Group page: button A', {
  tag: '@UI',
  annotation: { type: 'Requirement', description: 'REQ-1/AC1' },
}, () => {
  test('UI-GROUP-001: Verify button A displays when the group has a category', {
    tag: '@high',
    annotation: { type: 'Precondition', description: 'Group has category A' },
  }, async ({ page, createGroup }) => {
    const groupPage = new GroupPage(page);
    const group = await test.step('Precondition: create a group with category A', () => createGroup({ category: 'A' }));

    await test.step('Open the group page', async () => {
      await groupPage.open(group.id);
      await expect(groupPage.category, 'Category').toHaveText('A');
    });

    await test.step('Check button A', async () => {
      await expect(groupPage.buttonA, 'Button A').toBeVisible();
    });
  });

  test('UI-GROUP-002: Verify button A does not display when the group has no category', {
    tag: '@high',
    annotation: { type: 'Precondition', description: 'Group has no category' },
  }, async ({ page, createGroup }) => {
    const groupPage = new GroupPage(page);
    const group = await test.step('Precondition: create a group with no category', () => createGroup({ category: '' }));

    await test.step('Open the group page', async () => {
      await groupPage.open(group.id);
      await expect(groupPage.heading, 'Heading').toHaveText(`Group ${group.id}`); // the page is there, so "hidden" means something
    });

    await test.step('Check button A', async () => {
      await expect(groupPage.buttonA, 'Button A').toBeHidden();
    });
  });
});
```

## Page object: locators and actions
```ts
// pages/GroupPage.ts
import type { Locator, Page } from '@playwright/test';

export class GroupPage {
  readonly heading: Locator;
  readonly category: Locator;
  readonly buttonA: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.category = page.getByTestId('group-category');
    this.buttonA = page.getByRole('button', { name: 'A', exact: true });
  }

  async open(id: string) {
    await this.page.goto(`/groups/${id}`);
  }
}
```

## Fixture: makes the precondition true and cleans up
```ts
// support/fixtures.ts
import { test as base, expect } from '@playwright/test';

type Group = { id: string; category: string };
type Fixtures = { createGroup: (data: { category: string }) => Promise<Group> };

export const test = base.extend<Fixtures>({
  createGroup: async ({ request }, use) => {
    const ids: string[] = [];
    await use(async data => {
      const response = await request.post('/api/groups', { data });
      expect(response.status(), 'Create the group').toBe(201);
      const group: Group = await response.json();
      ids.push(group.id);
      return group;
    });
    for (const id of ids) await request.delete(`/api/groups/${id}`); // also after a failed test
  },
});
export { expect };
```
