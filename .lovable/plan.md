# Stockwise ERP — Phased Upgrade Plan

The scope you listed is a full ERP suite (inventory, purchasing, sales, accounting, credit, reporting, AI, RBAC, multi-branch, etc.). That is realistically **months of work and dozens of tables**, not a single build. To keep the app stable and your credits productive, I'll ship it in reviewable phases. Each phase is production-ready on its own and preserves every existing POS feature.

Before I start, I need two decisions from you (below). Then I'll build Phase 1 immediately.

---

## Decisions I need

1. **Phase 1 scope** — which of these should I build first?
   - **A. Inventory + Purchasing core** (warehouses, suppliers, purchase orders, GRN, stock movements, adjustments, low-stock alerts, valuation). Highest impact for a hardware shop.
   - **B. Credit & Customers core** (customer profiles, credit limits, credit sales from POS, payments, statements, aging).
   - **C. Finance core** (chart of accounts, journal entries auto-posted from sales/purchases, P&L, balance sheet, expenses).
2. **Multi-branch model** — one shop with many **branches/warehouses** (recommended, simpler), or fully separate **shops** each with their own branches?

---

## Phased roadmap

```text
Phase 0  Foundation (this turn after your answer)
         - RBAC upgrade: roles admin/manager/cashier/accountant/viewer
         - Branches + warehouses tables, current_branch context
         - Audit log table + trigger helper
         - Dark mode toggle, global search shell, notifications center
         - ERP sidebar with grouped nav (POS stays exactly as-is)

Phase 1  Your pick from A / B / C above

Phase 2  Product Management deep-dive
         - Categories/subcategories, brands, suppliers link
         - Variants, barcodes/QR, bulk CSV/XLSX import & export
         - Multi-image upload (storage bucket)

Phase 3  The other two of A / B / C

Phase 4  Reporting Center
         - Unified report runner with PDF/XLSX/CSV/print
         - Sales, purchases, inventory, P&L, aging, tax

Phase 5  Executive dashboard v2
         - KPI cards, charts (Recharts), top products/customers

Phase 6  AI layer (Lovable AI Gateway)
         - Forecasting, reorder suggestions, anomaly detection
         - Natural-language "ask your business" assistant

Phase 7  Automation & polish
         - pg_cron daily backups export, reorder alerts email
         - 2FA, login history, soft delete across modules
```

## Guarantees

- POS, offline queue, receipts, existing routes, auth, and RLS stay intact — new modules are additive.
- Every new table ships with RLS scoped to `shop_id` + branch, plus GRANTs.
- Every schema change goes through a migration you approve.
- New heavy pages lazy-load; POS stays fast.

## Technical notes (for reference)

- Stack unchanged: TanStack Start + Supabase + Tailwind + shadcn.
- New shared primitives: `useBranch()`, `useHasRole()`, `<DataTable>` with filters/export, `<ReportShell>`, `exportToXlsx/Csv/Pdf` helpers.
- Accounting uses double-entry journal lines auto-posted by DB triggers on `sales`, `sale_items`, `purchases`, `payments`, `expenses` — so P&L and balance sheet are always live.
- AI runs through `createServerFn` + Lovable AI Gateway; no keys asked.

---

**Reply with your Phase 1 pick (A/B/C) and branch model, and I'll start Phase 0 + Phase 1 in the next turn.**
