# Locators

Updated by /record-flow. You can edit names, locators and quality here. Keep the five columns.

## Login

| Element | Locator | Found by | Quality | Used in |
| --- | --- | --- | --- | --- |
| Username | `getByRole('textbox', { name: 'Username' })` | Role | Good | login-apply-voucher |
| Password | `getByRole('textbox', { name: 'Password' })` | Role | Good | login-apply-voucher |
| Log in | `getByRole('button', { name: 'Log in' })` | Role | Good | login-apply-voucher |

## Vouchers

| Element | Locator | Found by | Quality | Used in |
| --- | --- | --- | --- | --- |
| Vouchers heading | `getByRole('heading', { name: 'Vouchers' })` | Role | Good | login-apply-voucher |
| Apply SAVE20 | `getByRole('listitem').filter({ hasText: 'SAVE20 Apply' }).getByRole('button')` | Parent | Check: depends on nearby text | login-apply-voucher |
| Settings icon | `locator('span.icon-gear')` | CSS | Check: uses a class name | login-apply-voucher |
