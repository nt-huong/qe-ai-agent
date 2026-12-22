# Voucher: API test cases

Status: FINAL
Source: made-up example, not a real feature

## POST /api/cart/{cartId}/voucher

| Test ID | Test name | Test step | Expected result | Priority | Business cover | Automation type | Precondition | Test data | Cleanup |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| API-VOUCHER-001 | Verify discount and total are returned by POST voucher when the voucher is valid | 1. Send `POST /api/cart/C1/voucher` with header `Authorization: Bearer <token of role customer>` and body `{"code":"SAVE10"}` | Status `200`; `cartId` = `C1`, `discount` = `20.00`, `total` = `180.00` | High | A valid voucher reduces the total by its percentage (REQ-1/AC1) | Automation | Cart `C1` has a total of `200.00`; `SAVE10` is active (10%) | `SAVE10` | Delete cart `C1` |
|  |  | 2. Send `GET /api/cart/C1` with the same token | Status `200`; `voucher` = `SAVE10`, `discount` = `20.00`, `total` = `180.00` |  |  |  |  |  |  |
| API-VOUCHER-002 | Verify POST voucher is refused when the voucher is expired | 1. Send `POST /api/cart/C1/voucher` with header `Authorization: Bearer <token of role customer>` and body `{"code":"OLD10"}` | Status `422`; error `VOUCHER_EXPIRED` | High | An expired voucher is refused and the total does not change (REQ-1/AC2) | Automation | Cart `C1` has a total of `200.00`; `OLD10` has expired | `OLD10` | Delete cart `C1` |
|  |  | 2. Send `GET /api/cart/C1` with the same token | Status `200`; `total` = `200.00`, no voucher applied |  |  |  |  |  |  |
| API-VOUCHER-003 | Verify POST voucher is accepted when the order equals the minimum of 100.00 | 1. Send `POST /api/cart/C2/voucher` with header `Authorization: Bearer <token of role customer>` and body `{"code":"SAVE10"}` | Status `200`; `discount` = `10.00`, `total` = `90.00` | High | Minimum order value is inclusive (REQ-1/AC3) | Automation | Cart `C2` has a total of `100.00`; `SAVE10` is active (10%) | `SAVE10`, order `100.00` | Delete cart `C2` |
| API-VOUCHER-004 | Verify POST voucher returns INVALID_CODE when the code format is wrong | 1. Send `POST /api/cart/C1/voucher` with header `Authorization: Bearer <token of role customer>` and body `{"code":"<value>"}`, once per value in Test data | Status `400` and error `INVALID_CODE` for each value | Medium | Only codes of 4 to 12 characters A-Z and 0-9 are accepted (REQ-1) | Automation | Cart `C1` has a total of `200.00` | `ABC` (3 characters), `ABCDEFGHIJKLM` (13 characters), `save10`, `SAVE-10` | Delete cart `C1` |
| API-VOUCHER-005 | Verify POST voucher returns 401 when no token is sent | 1. Send `POST /api/cart/C1/voucher` without the `Authorization` header and with body `{"code":"SAVE10"}` | Status `401` | Medium | Only a signed-in customer can apply a voucher (REQ-1) | Automation | Cart `C1` exists | `SAVE10` | Delete cart `C1` |

## Coverage

| Criterion | Summary | Test cases |
| --- | --- | --- |
| REQ-1/AC1 | Valid voucher reduces the total | API-VOUCHER-001 |
| REQ-1/AC2 | Expired voucher is refused | API-VOUCHER-002 |
| REQ-1/AC3 | Minimum order value of 100.00; the refused case waits for Q1 | API-VOUCHER-003 |
| REQ-2/AC1 | Discount line on the cart screen; screen only, belongs to the UI file | No test |

## Open questions

| ID | Question | Affected test cases |
| --- | --- | --- |
| Q1 | Which status and error code are returned when the order is below 100.00? | New case for `99.99` |
