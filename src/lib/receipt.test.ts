import { afterEach, expect, test } from "bun:test";
import { printReceipt, type ReceiptData } from "./receipt";

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
afterEach(() => {
  Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
  Object.defineProperty(globalThis, "document", { configurable: true, value: originalDocument });
});
const receipt = (number: string): ReceiptData => ({
  receipt_number: number, created_at: "2026-10-27T09:27:00Z", shop_name: "Test shop",
  payment_method: "cash", items: [{ name: "Test item", quantity: 1, unit_price: 100, subtotal: 100 }],
  subtotal: 100, total: 100,
});

test("printing a new sale opens a separate document containing only that receipt", () => {
  const documents: string[] = [];
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    open: () => ({ addEventListener() {}, document: { open() {}, write(html: string) { documents.push(html); }, close() {} } }),
  } });
  printReceipt(receipt("OLD-001"));
  printReceipt(receipt("CURRENT-002"));
  expect(documents).toHaveLength(2);
  expect(documents[1]).toContain("CURRENT-002");
  expect(documents[1]).not.toContain("OLD-001");
});

test("popup-blocked printing calls print once after the receipt has loaded", () => {
  let printCalls = 0;
  let loaded: (() => void) | undefined;
  const frame = {
    style: {}, srcdoc: "", remove() {},
    set onload(handler: () => void) { loaded = handler; },
    contentWindow: { addEventListener() {}, focus() {}, print() { printCalls++; } },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: { open: () => null } });
  Object.defineProperty(globalThis, "document", { configurable: true, value: {
    createElement: () => frame, body: { appendChild() {} },
  } });
  printReceipt(receipt("CURRENT-002"));
  expect(printCalls).toBe(0);
  loaded?.();
  expect(printCalls).toBe(1);
  expect(frame.srcdoc).toContain("CURRENT-002");
});