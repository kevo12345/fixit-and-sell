import { afterEach, expect, test } from "bun:test";
import { printReceipt } from "./receipt";
import { printCustomerStatement } from "./customer-statement";

const originalDocument = globalThis.document;
afterEach(() => {
  Object.defineProperty(globalThis, "document", { configurable: true, value: originalDocument });
});
const receipt = (number) => ({
  receipt_number: number, created_at: "2026-10-27T09:27:00Z", shop_name: "Test shop",
  payment_method: "cash", items: [{ name: "Test item", quantity: 1, unit_price: 100, subtotal: 100 }],
  subtotal: 100, total: 100,
});

function fakeDom() {
  const frames = [];
  let printCalls = 0;
  const dom = {
    getElementById: (id) => frames.find((f) => f.id === id && !f.removed) ?? null,
    createElement: () => {
      const f = {
        id: "", style: {}, srcdoc: "", removed: false, onload: null,
        setAttribute() {}, remove() { this.removed = true; },
        contentWindow: { focus() {}, print() { printCalls++; } },
      };
      frames.push(f);
      return f;
    },
    body: { appendChild() {} },
  };
  Object.defineProperty(globalThis, "document", { configurable: true, value: dom });
  return { frames, prints: () => printCalls };
}

test("a new sale removes the previous receipt so only the current one exists", () => {
  const d = fakeDom();
  printReceipt(receipt("OLD-001"));
  printReceipt(receipt("CURRENT-002"));
  const live = d.frames.filter((f) => !f.removed);
  expect(live).toHaveLength(1);
  expect(live[0].srcdoc).toContain("CURRENT-002");
  expect(live[0].srcdoc).not.toContain("OLD-001");
});

test("the print dialog opens exactly once per receipt, after it loads", () => {
  const d = fakeDom();
  printReceipt(receipt("CURRENT-002"));
  expect(d.prints()).toBe(0);
  d.frames[0].onload();
  d.frames[0].onload();
  expect(d.prints()).toBe(1);
});

test("a credit statement replaces the sale receipt and opens one printer dialog", () => {
  const d = fakeDom();
  printReceipt(receipt("OLD-001"));
  printCustomerStatement({ shopName: "Registered business", customerName: "Customer", balance: 60,
    lines: [{ date: "2026-12-11T07:00:00Z", ref: "CREDIT-002", detail: "Replacement item ×1", credit: 100, paid: 0, balance: 100 },
      { date: "2026-12-11T07:01:00Z", ref: "Payment", detail: "Cash", credit: 0, paid: 40, balance: 60 }] });
  const live = d.frames.filter(f => !f.removed);
  expect(live).toHaveLength(1);
  expect(live[0].srcdoc).not.toContain("OLD-001");
  expect(live[0].srcdoc).toContain("size:80mm auto");
  expect(live[0].srcdoc).toContain("Ksh 60.00");
  live[0].onload(); live[0].onload();
  expect(d.prints()).toBe(1);
});
