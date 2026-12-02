export type ReconciliationProduct = {
  id: string; name: string; sku: string | null; unit: string; stock: number;
  min_stock: number; reorder_qty: number; created_at: string; updated_at: string;
  category: { name: string } | null;
};
export type ReconciliationMovement = {
  id: string; product_id: string; qty_delta: number; reference_type: string | null; created_at: string;
};
export const precise = (n: number) => Math.round(n * 1e6) / 1e6;
export function kenyaInstant(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Choose valid dates and times.");
  const time = Date.parse(`${value}:00+03:00`);
  if (!Number.isFinite(time)) throw new Error("Choose valid dates and times.");
  return time;
}
export function reconcileStock(products: ReconciliationProduct[], movements: ReconciliationMovement[], start: number, end: number) {
  if (start > end) throw new Error("Start must be before end.");
  const grouped = new Map<string, ReconciliationMovement[]>();
  for (const m of movements) {
    const items = grouped.get(m.product_id) ?? [];
    items.push(m); grouped.set(m.product_id, items);
  }
  return products.filter(p => Date.parse(p.created_at) <= end).map(p => {
    let afterStart = 0, afterEnd = 0, purchases = 0, sold = 0, adjustments = 0;
    for (const m of grouped.get(p.id) ?? []) {
      const t = Date.parse(m.created_at), delta = Number(m.qty_delta);
      if (t >= start) afterStart += delta;
      if (t > end) afterEnd += delta;
      if (t < start || t > end) continue;
      if (m.reference_type === "purchase_order") purchases += delta;
      else if (m.reference_type === "sale") sold -= delta;
      else adjustments += delta;
    }
    const opening = precise(Number(p.stock) - afterStart);
    const expected = precise(opening + purchases - sold + adjustments);
    const closing = precise(Number(p.stock) - afterEnd);
    const restock = closing <= Number(p.min_stock) ? precise(Math.max(0, Number(p.reorder_qty), Number(p.min_stock) - closing)) : 0;
    return { ...p, opening, purchases: precise(purchases), sold: precise(sold), adjustments: precise(adjustments), expected, closing, restock,
      basis: Date.parse(p.created_at) >= start ? "Added within period; opening unverified" : "Reconstructed; opening unverified" };
  }).sort((a,b) => (a.category?.name ?? "Uncategorized").localeCompare(b.category?.name ?? "Uncategorized") || a.name.localeCompare(b.name));
}
export function physicalVariance(physical: string, expected: number) {
  if (physical.trim() === "") return null;
  const n = Number(physical);
  if (!Number.isFinite(n) || n < 0) throw new Error("Physical counts must be zero or greater.");
  return precise(n - expected);
}