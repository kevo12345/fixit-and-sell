export type CreditItem = { product_id: string; quantity: number; unit_price: number };

/** UI access mirrors can_edit_credit_items; the RPC independently enforces it. */
export function canEditCreditItems(role: string | null, hasPermission: boolean) {
  return role === "admin" || role === "super_admin" || (role !== null && hasPermission);
}

/** Preview only; the database repeats all checks and owns the final balance. */
export function revisedCreditTotal(items: CreditItem[], tax: number, discount: number) {
  if (!items.length) throw new Error("Keep at least one item");
  const seen = new Set<string>();
  const subtotal = items.reduce((sum, item) => {
    if (!item.product_id || seen.has(item.product_id)) throw new Error("Each product must appear once");
    seen.add(item.product_id);
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) throw new Error("Quantity must be greater than zero");
    if (!Number.isFinite(item.unit_price) || item.unit_price < 0) throw new Error("Invalid unit price");
    return sum + Math.round((item.quantity * item.unit_price + Number.EPSILON) * 100) / 100;
  }, 0);
  return { subtotal, total: Math.round((subtotal + tax - discount) * 100) / 100 };
}