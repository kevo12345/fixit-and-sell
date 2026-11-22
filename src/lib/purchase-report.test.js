import { test, expect } from "bun:test";
import { filterPurchases, purchaseReportRows } from "./purchase-report.ts";

const orders = [
  { id: "1", po_number: "PO-1", order_date: "2026-11-18", status: "received", total: 600, supplier_id: null, items: [{ product_name: "Item A", quantity: 3, received_qty: 3, unit_cost: 200, subtotal: 600 }] },
  { id: "2", po_number: "PO-2", order_date: "2026-11-19", status: "ordered", total: 100, supplier_id: null, items: [] },
  { id: "3", po_number: "PO-3", order_date: "2026-11-20", status: "received", total: 200, supplier_id: null, items: [] },
];
test("date range includes both selected days and excludes later purchases", () => {
  expect(filterPurchases(orders, "2026-11-18", "2026-11-19", "all").map(p => p.id)).toEqual(["1", "2"]);
});
test("completed purchases exclude unreceived orders", () => {
  expect(filterPurchases(orders, "", "", "received").map(p => p.id)).toEqual(["1", "3"]);
});
test("reports preserve purchased products and leave stock data untouched", () => {
  const before = JSON.stringify(orders);
  expect(purchaseReportRows(orders)[0]).toMatchObject({ Product: "Item A", Quantity: 3, "Unit cost (KSh)": 200, "Line total (KSh)": 600 });
  expect(JSON.stringify(orders)).toBe(before);
});
test("reversed dates produce no purchases", () => {
  expect(filterPurchases(orders, "2026-11-19", "2026-11-18", "all")).toEqual([]);
});