type PurchaseProduct = { id: string; name: string; cost: number | string | null };

export function selectPurchaseProduct(products: readonly PurchaseProduct[], productId: string) {
  const product = products.find((p) => p.id === productId);
  return {
    product_id: productId,
    product_name: product?.name ?? "",
    unit_cost: Number(product?.cost ?? 0),
  };
}