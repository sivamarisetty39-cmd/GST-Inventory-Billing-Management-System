# JP Traders Security Rules Specification (Phase 0 TDD)

## 1. Data Invariants
1. All operational reads and writes require an authenticated user with `request.auth.token.email_verified == true` and active Admin or Staff authorization (`necai2507@gmail.com` bootstrapped admin or active `/users/{uid}` doc).
2. Unauthenticated or unverified accounts are denied all reads and writes.
3. Users cannot self-assign `role: 'admin'` or `active: true` on `/users/{uid}`; only an existing Admin can promote roles or activate staff accounts.
4. `sales` invoices and `audit_logs` and `stock_movements` can never be deleted (`allow delete: if false`).
5. Finalized `sales` invoices can only be updated for payment status (`paidAmount`, `balanceAmount`, `paymentStatus`) or Admin-authorized cancellation (`status`, `cancelReason`).
6. All `createdAt` timestamps must equal `request.time` on creation and remain immutable on updates.
7. Every document write enforces exact required and allowed field sets (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update) and explicit type/size bounds.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/products/prod_1`.
2. Unverified email (`email_verified: false`) pretending to be `necai2507@gmail.com` creating `/businesses/jp_traders`.
3. Non-admin staff user self-escalating `/users/{uid}` with `{ role: 'admin', active: true }`.
4. Shadow update adding ghost field `{ isApproved: true }` to `/products/prod_1`.
5. Oversized ID poisoning on `/customers/<1500-char-id>`.
6. Oversized string poisoning (`name` > 180 chars) on `/products/prod_1`.
7. Client-forged `createdAt` timestamp (not `request.time`) on `/sales/sale_1`.
8. Staff user attempting to delete a finalized invoice `/sales/sale_1`.
9. Staff user attempting to modify `/businesses/jp_traders` GSTIN or invoice series.
10. Staff user attempting to mutate or delete `/audit_logs/log_1`.
11. Staff user attempting to mutate or delete `/stock_movements/mov_1`.
12. Spoofed `createdBy` UID (`createdBy: "other_user"`) on `/expenses/exp_1`.
