import { test, expect } from "bun:test";

// Run with a Customers-authorized non-manager's session. The owner removes only
// the generated customer IDs printed by this test; staff cannot delete customers.
const { CUSTOMER_TEST_API, CUSTOMER_TEST_KEY, CUSTOMER_TEST_TOKEN, CUSTOMER_TEST_SHOP, CUSTOMER_TEST_OTHER_SHOP } = process.env;
const live = CUSTOMER_TEST_API && CUSTOMER_TEST_KEY && CUSTOMER_TEST_TOKEN && CUSTOMER_TEST_SHOP && CUSTOMER_TEST_OTHER_SHOP;
const integrationTest = live ? test : test.skip;
async function createCustomer(values) {
  return fetch(`${CUSTOMER_TEST_API}/rest/v1/customers`, {
    method: "POST",
    headers: { apikey: CUSTOMER_TEST_KEY, Authorization: `Bearer ${CUSTOMER_TEST_TOKEN}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({ id: crypto.randomUUID(), name: "ZZZ Temporary Customer Access Regression", shop_id: CUSTOMER_TEST_SHOP, ...values }),
  });
}
integrationTest("Customers-authorized staff can add a zero-debt customer in their business", async () => {
  const response = await createCustomer({ balance: 0 });
  const rows = await response.json();
  expect(response.ok).toBe(true);
  expect(rows[0].shop_id).toBe(CUSTOMER_TEST_SHOP);
  expect(Number(rows[0].balance)).toBe(0);
  console.log(`Temporary customer for owner cleanup: ${rows[0].id}`);
});
integrationTest("Customers access does not allow adding customers to another business", async () => {
  const response = await createCustomer({ shop_id: CUSTOMER_TEST_OTHER_SHOP, balance: 0 });
  expect(response.ok).toBe(false);
  expect((await response.json()).code).toBe("42501");
});
integrationTest("Staff customer creation cannot invent an opening debt balance", async () => {
  const response = await createCustomer({ balance: 100 });
  expect(response.ok).toBe(false);
  expect((await response.json()).code).toBe("42501");
});