# Locators

Updated by /record-flow. You can edit names, locators and quality here. Keep the six columns.

## Login

| Element | Locator | Parameter | Found by | Quality | Used in |
| --- | --- | --- | --- | --- | --- |
| Username | `getByRole('textbox', { name: 'Username' })` | - | Role | Good | login-apply-voucher |
| Password | `getByRole('textbox', { name: 'Password' })` | - | Role | Good | login-apply-voucher |
| Log in | `getByRole('button', { name: 'Log in' })` | - | Role | Good | login-apply-voucher |

## Vouchers

| Element | Locator | Parameter | Found by | Quality | Used in |
| --- | --- | --- | --- | --- | --- |
| Vouchers heading | `getByRole('heading', { name: 'Vouchers' })` | - | Role | Good | login-apply-voucher |
| Apply voucher | `getByRole('listitem').filter({ hasText: voucherCode }).getByRole('button', { name: 'Apply' })` | voucherCode, for example "SAVE20" | Parent | Good: tested with 2 values | login-apply-voucher |
| Settings icon | `locator('span.icon-gear')` | - | CSS | Check: uses a class name | login-apply-voucher |

## Users

| Element | Locator | Parameter | Found by | Quality | Used in |
| --- | --- | --- | --- | --- | --- |
| Users heading | `getByRole('heading', { level: 1 })` | - | Role | Good | users-edit |
| User status | `getByRole('row').filter({ has: page.getByText(userName, { exact: true }) }).getByRole('cell').nth(2)` | userName, for example "Ben" | Parent | Check: depends on column order, tested with 3 values | users-edit |
| Edit user | `getByRole('row').filter({ has: page.getByText(userName, { exact: true }) }).getByRole('button', { name: 'Edit' })` | userName, for example "Ben" | Parent | Good: tested with 3 values | users-edit |
