import { test, expect } from "bun:test";
import { selectPurchaseProduct } from "./purchase-product";

const products = [
  { id: "a", name: "Product A", cost: 365 },
  { id: "b", name: "Product B", cost: 120.5 },
  { id: "zero", name: "Zero cost", cost: 0 },
];

test("changing products replaces the previous or manually entered unit cost", () => {
  let form = { quantity: 3, ...selectPurchaseProduct(products, "a") };
  form.unit_cost = 999;
  form = { ...form, ...selectPurchaseProduct(products, "b") };
  expect(form).toEqual({ quantity: 3, product_id: "b", product_name: "Product B", unit_cost: 120.5 });
  expect(form.quantity * form.unit_cost).toBe(361.5);
});

test("a selected zero-cost product never inherits the previous cost", () => {
  const line = { ...selectPurchaseProduct(products, "a"), ...selectPurchaseProduct(products, "zero") };
  expect(line.unit_cost).toBe(0);
});

test("cost selection uses the product ID, not a matching name", () => {
  expect(selectPurchaseProduct([{ id: "a", name: "Same", cost: 10 }, { id: "b", name: "Same", cost: "25.75" }], "b").unit_cost).toBe(25.75);
});