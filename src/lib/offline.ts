// Offline POS support: cache catalog + queue sales in IndexedDB via idb-keyval.
import { get, set, del } from "idb-keyval";

export type CachedProduct = {
  id: string;
  name: string;
  sku: string | null;
  barcode?: string | null;
  price: number;
  stock: number;
  unit: string;
  category_id: string | null;
  allow_price_edit?: boolean;
  max_discount_percent?: number;
  allow_fractional?: boolean;

};
export type CachedCategory = { id: string; name: string };

export type QueuedSale = {
  local_id: string;
  created_at: number;
  payment_method: "cash" | "card" | "mpesa" | "credit";
  customer_name: string;
  customer_id?: string | null;
  items: { product_id: string; quantity: number; unit_price?: number }[];
  total: number;
};

const K_PRODUCTS = "sw:catalog:products";
const K_CATEGORIES = "sw:catalog:categories";
const K_QUEUE = "sw:queue:sales";
const K_SHOP = "sw:shop:id";

export async function cacheCatalog(products: CachedProduct[], categories: CachedCategory[], shopId?: string) {
  await Promise.all([
    set(K_PRODUCTS, products),
    set(K_CATEGORIES, categories),
    shopId ? set(K_SHOP, shopId) : Promise.resolve(),
  ]);
}
export async function getCachedProducts(): Promise<CachedProduct[]> {
  return (await get(K_PRODUCTS)) ?? [];
}
export async function getCachedCategories(): Promise<CachedCategory[]> {
  return (await get(K_CATEGORIES)) ?? [];
}
export async function getCachedShopId(): Promise<string | undefined> {
  return await get(K_SHOP);
}

export async function getQueue(): Promise<QueuedSale[]> {
  return (await get(K_QUEUE)) ?? [];
}
export async function enqueueSale(sale: QueuedSale) {
  const q = await getQueue();
  q.push(sale);
  await set(K_QUEUE, q);
}
export async function removeFromQueue(localId: string) {
  const q = await getQueue();
  await set(K_QUEUE, q.filter((s) => s.local_id !== localId));
}
export async function clearQueue() {
  await del(K_QUEUE);
}

// Decrement cached product stock so subsequent offline sales validate correctly
export async function decrementCachedStock(items: { product_id: string; quantity: number }[]) {
  const products = await getCachedProducts();
  const byId = new Map(products.map((p) => [p.id, p]));
  for (const it of items) {
    const p = byId.get(it.product_id);
    if (p) p.stock = Math.max(0, p.stock - it.quantity);
  }
  await set(K_PRODUCTS, Array.from(byId.values()));
}
