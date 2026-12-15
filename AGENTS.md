<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Receipts print through one reused hidden iframe (previous one removed first) that calls print once on load, because popups never closed and stacked old receipts.
- Receipt regression tests use Bun's test runner in JavaScript files so app TypeScript checking does not require Bun runtime types.
- Purchase reports are read-only client exports using paginated purchase reads and inclusive order-date filters; this prevents truncated reports or inventory changes.
- Stock reconciliation uses tenant-scoped paginated movement reads and guards against concurrent stock changes; historical balances are labeled reconstructed, and physical variance is unknown until a count is entered, preventing fabricated audit certainty.
- Employee records, role changes, and employee logins are admin-only (is_shop_admin: admin or super_admin), enforced in RLS, set_user_role and server functions; managers can only view staff.
- Root error screen auto-reloads once (30s guard) on stale-chunk/fetch errors, because tabs open across a publish request removed files.
- Credit item corrections use the tenant-scoped edit_credit_sale RPC authorized by can_edit_credit_items (admin or explicit role permission); only admins manage that permission, and expected-item checks plus atomic stock, debt, journal and audit updates remain mandatory.
- Customer creation for Customers-authorized staff is tenant-scoped and starts with zero debt; customer updates, deletion and payment permissions remain unchanged.
- Customer statements fetch the registered business and current customer balance and share printReceiptHtml with sales receipts to prevent stacked print windows.
- Quick Restock and purchase-order product changes use selectPurchaseProduct to replace unit cost by product ID, preventing costs carrying over from a different product.
