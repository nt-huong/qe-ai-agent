# Locators

Updated by /record-flow. You can edit names, locators and quality here. Keep the four columns.

## Login

| Element | Locator | Quality | Used in |
| --- | --- | --- | --- |
| Username | `getByRole('textbox', { name: 'Username' })` | Good | login-apply-voucher |
| Password | `getByRole('textbox', { name: 'Password' })` | Good | login-apply-voucher |
| Log in | `getByRole('button', { name: 'Log in' })` | Good | login-apply-voucher |

## Vouchers

| Element | Locator | Quality | Used in |
| --- | --- | --- | --- |
| Vouchers heading | `getByRole('heading', { name: 'Vouchers' })` | Good | login-apply-voucher |
| Apply SAVE20 | `getByRole('listitem').filter({ hasText: 'SAVE20 Apply' }).getByRole('button')` | Check: depends on nearby text | login-apply-voucher |
| Settings icon | `locator('span')` | Weak: depends on page layout | login-apply-voucher |
