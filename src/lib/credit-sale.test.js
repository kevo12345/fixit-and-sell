import { test, expect } from "bun:test";
import { revisedCreditTotal, canEditCreditItems } from "./credit-sale";

test("admins retain credit item editing without an explicit grant", () => {
  expect(canEditCreditItems("admin", false)).toBe(true);
  expect(canEditCreditItems("super_admin", false)).toBe(true);
});
test("staff credit item editing follows permission grant and revocation", () => {
  for (const role of ["cashier", "seller", "manager", "viewer", "accountant"]) {
    expect(canEditCreditItems(role, false)).toBe(false);
    expect(canEditCreditItems(role, true)).toBe(true);
    expect(canEditCreditItems(role, false)).toBe(false);
  }
});
test("an unresolved session cannot edit credit items", () => {
  expect(canEditCreditItems(null, true)).toBe(false);
});

test("replacing credit items changes the total while preserving tax and discount", () => {
  const items = [{ product_id: "replacement", quantity: 2, unit_price: 150 }];
  expect(revisedCreditTotal(items, 20, 10)).toEqual({ subtotal: 300, total: 310 });
});
test("fractional credit quantities contribute their exact value", () => {
  expect(revisedCreditTotal([{ product_id: "a", quantity: 0.5, unit_price: 100 }], 0, 0).total).toBe(50);
});
test("duplicate products are rejected", () => {
  expect(() => revisedCreditTotal([{ product_id: "a", quantity: 1, unit_price: 10 }, { product_id: "a", quantity: 1, unit_price: 10 }], 0, 0)).toThrow("Each product must appear once");
});
test("zero or invalid quantities are rejected", () => {
  for (const quantity of [0, -1, NaN, Infinity]) expect(() => revisedCreditTotal([{ product_id: "a", quantity, unit_price: 10 }], 0, 0)).toThrow("Quantity must be greater than zero");
});
test("negative or invalid prices are rejected", () => {
  for (const unit_price of [-1, NaN, Infinity]) expect(() => revisedCreditTotal([{ product_id: "a", quantity: 1, unit_price }], 0, 0)).toThrow("Invalid unit price");
});
test("removing every item is not a credit edit", () => expect(() => revisedCreditTotal([], 0, 0)).toThrow("Keep at least one item"));