# Security Specification — Asif Wingo Expert Store

## 1. Data Invariants
1. Paid product download URLs are isolated in `/product_deliverables/{productId}` and are never readable by non-admin clients; they are copied into `/orders/{orderId}.items` only when an Admin verifies and approves the order.
2. Customers can only create orders for themselves (`userId == request.auth.uid`) with initial `status == 'Pending Verification'` and verified Google email (`email_verified == true`).
3. Customers can only read or list their own orders (`resource.data.userId == request.auth.uid`).
4. Customers cannot approve their own orders, modify prices/store settings/payment accounts, or inject shadow fields (`isAdmin`, `role`).
5. User profiles in `/users/{userId}` are strictly isolated to the owning user (`request.auth.uid == userId`) or `isAdmin()`, preventing PII scraping.

## 2. Dirty Dozen Payloads (Must All Return PERMISSION_DENIED)
1. Unauthenticated write to `/store/settings`.
2. Non-admin authenticated write to `/store/payments` (account hijacking attempt).
3. Non-admin read (`get` or `list`) of `/product_deliverables/{productId}` (bypassing payment for paid download link).
4. Customer creating an order with `status: "Verified / Approved"` directly.
5. Customer creating an order with `userId` set to another user's UID (identity spoofing).
6. Customer updating their own order to set `status: "Verified / Approved"` or inject a `downloadUrl` in `items`.
7. Non-owner authenticated `get` on `/orders/{otherOrderId}`.
8. Blanket `list` query on `/orders` by non-admin without `where('userId', '==', uid)`.
9. Customer creating `/users/{uid}` with shadow field `role: "admin"` or `isAdmin: true`.
10. Non-owner `get` or `list` on `/users` (PII scraping of buyer emails/WhatsApp IDs).
11. Unverified email (`email_verified: false`) spoofed with admin email writing to `/products/{productId}`.
12. Document ID or string field exceeding size limits (1.5KB ID poisoning or unbounded `thumbnails`/`items` arrays).
