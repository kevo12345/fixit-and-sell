import { test, expect } from "bun:test";
import { reconcileStock, kenyaInstant, physicalVariance } from "./stock-reconciliation.ts";
const start = kenyaInstant("2026-11-18T07:00"), end = kenyaInstant("2026-12-01T10:17");
const product = { id: "p", name: "Test", sku: null, unit: "pcs", stock: 18.5, min_stock: 25, reorder_qty: 12, created_at: "2026-11-17T00:00:00Z", updated_at: "2026-12-02T00:00:00Z", category: null };
const movement = (id, date, qty_delta, reference_type) => ({ id, product_id: "p", created_at: date, qty_delta, reference_type });
test("Kenya date/time uses UTC+3", () => expect(new Date(start).toISOString()).toBe("2026-11-18T04:00:00.000Z"));
test("opening, received purchases, sold, adjustments and closing use inclusive endpoints", () => {
  const [r] = reconcileStock([product], [movement("1", new Date(start).toISOString(), 12, "purchase_order"), movement("2", new Date(end).toISOString(), -0.5, "sale"), movement("3", "2026-11-20T00:00:00Z", -2, "adjustment"), movement("4", "2026-12-02T00:00:00Z", -2, "sale")], start, end);
  expect(r.opening).toBe(11); expect(r.purchases).toBe(12); expect(r.sold).toBe(0.5); expect(r.adjustments).toBe(-2); expect(r.expected).toBe(20.5); expect(r.closing).toBe(20.5); expect(r.stock).toBe(18.5); expect(r.restock).toBe(12);
});
test("uncounted products have no variance, never an assumed zero physical count", () => expect(physicalVariance("", 32)).toBeNull());
test("variance is physical minus expected, including explicit zero", () => { expect(physicalVariance("21", 32)).toBe(-11); expect(physicalVariance("0", 32)).toBe(-32); });
test("negative counts and reversed dates are rejected", () => { expect(() => physicalVariance("-1", 32)).toThrow(); expect(() => reconcileStock([product], [], end, start)).toThrow(); });
test("products created after end are excluded", () => expect(reconcileStock([{ ...product, created_at: "2026-12-02T00:00:00Z" }], [], start, end)).toHaveLength(0));