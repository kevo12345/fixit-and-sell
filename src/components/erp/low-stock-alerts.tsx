import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertTriangle, PackagePlus, Truck } from "lucide-react";

export type LowStockProduct = {
  id: string;
  name: string;
  stock: number;
  min_stock: number;
  reorder_qty: number;
  cost: number;
  unit: string;
  supplier_id: string | null;
  supplier_name: string | null;
};

export function useLowStockProducts() {
  return useQuery({
    queryKey: ["low-stock-products"],
    queryFn: async (): Promise<LowStockProduct[]> => {
      const { data: prods, error } = await supabase
        .from("products")
        .select("id, name, stock, min_stock, reorder_qty, cost, unit")
        .eq("is_active", true)
        .gt("min_stock", 0);
      if (error) throw error;
      const low = (prods ?? [])
        .map((p) => ({ ...p, stock: Number(p.stock), min_stock: Number(p.min_stock), reorder_qty: Number(p.reorder_qty), cost: Number(p.cost) }))
        .filter((p) => p.stock <= p.min_stock);

      // Last supplier per product (from purchase orders)
      const supplierMap = new Map<string, { id: string; name: string }>();
      if (low.length) {
        const ids = low.map((p) => p.id);
        const { data: items } = await supabase
          .from("purchase_order_items")
          .select("product_id, created_at, purchase_orders!inner(supplier_id, suppliers(name))")
          .in("product_id", ids)
          .order("created_at", { ascending: false })
          .limit(500);
        for (const it of (items ?? []) as any[]) {
          if (supplierMap.has(it.product_id)) continue;
          const s = it.purchase_orders?.supplier_id;
          if (s) supplierMap.set(it.product_id, { id: s, name: it.purchase_orders?.suppliers?.name ?? "Supplier" });
        }
      }

      return low
        .map((p) => ({
          ...p,
          supplier_id: supplierMap.get(p.id)?.id ?? null,
          supplier_name: supplierMap.get(p.id)?.name ?? null,
        }))
        .sort((a, b) => a.stock - b.stock);
    },
  });
}

export function LowStockAlerts({
  onRestock,
  compact,
}: {
  onRestock?: (p: LowStockProduct) => void;
  compact?: boolean;
}) {
  const { data = [], isLoading } = useLowStockProducts();

  if (isLoading || data.length === 0) return null;

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:bg-amber-950/20">
      <div className="mb-3 flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-amber-700" />
        <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
          Low stock alerts
        </h3>
        <Badge variant="outline" className="border-amber-400 bg-white/60 text-amber-800">
          {data.length}
        </Badge>
      </div>
      <div className={compact ? "grid gap-2" : "grid gap-2 md:grid-cols-2"}>
        {data.slice(0, compact ? 5 : 12).map((p) => {
          const out = p.stock <= 0;
          return (
            <div
              key={p.id}
              className="flex items-center justify-between gap-3 rounded-md border bg-card p-3"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{p.name}</div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className={out ? "font-semibold text-destructive" : ""}>
                    {p.stock} {p.unit} on hand
                  </span>
                  <span>min {p.min_stock}</span>
                  <span>reorder {p.reorder_qty || p.min_stock}</span>
                  {p.supplier_name && (
                    <span className="inline-flex items-center gap-1">
                      <Truck className="h-3 w-3" /> {p.supplier_name}
                    </span>
                  )}
                </div>
              </div>
              {onRestock && (
                <Button size="sm" variant={out ? "destructive" : "default"} onClick={() => onRestock(p)}>
                  <PackagePlus className="mr-1 h-3.5 w-3.5" /> Restock
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {data.length > (compact ? 5 : 12) && (
        <p className="mt-2 text-xs text-muted-foreground">
          +{data.length - (compact ? 5 : 12)} more below the reorder point
        </p>
      )}
    </div>
  );
}
