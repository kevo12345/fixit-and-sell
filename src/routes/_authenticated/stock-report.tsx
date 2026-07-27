import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { FileBarChart, Download, FileText, Package } from "lucide-react";
import { toCsv } from "@/lib/export";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export const Route = createFileRoute("/_authenticated/stock-report")({
  head: () => ({
    meta: [
      { title: "Stock Report — Stockwise ERP" },
      { name: "description", content: "Current stock levels and inventory valuation per product." },
    ],
  }),
  component: StockReport,
});

type Row = {
  id: string;
  name: string;
  sku: string | null;
  brand: string | null;
  unit: string;
  price: number;
  cost: number;
  stock: number;
  min_stock: number;
  is_active: boolean;
  category: { name: string } | null;
};

function StockReport() {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "in" | "low" | "out">("all");
  const [productId, setProductId] = useState<string>("all");

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["stock-report"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, sku, brand, unit, price, cost, stock, min_stock, is_active, category:categories(name)")
        .order("name");
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (productId !== "all" && r.id !== productId) return false;
      if (q) {
        const s = q.toLowerCase();
        if (!(
          r.name.toLowerCase().includes(s) ||
          (r.sku ?? "").toLowerCase().includes(s) ||
          (r.brand ?? "").toLowerCase().includes(s)
        )) return false;
      }
      const stock = Number(r.stock);
      const min = Number(r.min_stock ?? 0);
      if (filter === "in" && stock <= 0) return false;
      if (filter === "out" && stock > 0) return false;
      if (filter === "low" && !(stock > 0 && stock <= min && min > 0)) return false;
      return true;
    });
  }, [rows, q, filter, productId]);

  const totals = useMemo(() => {
    let units = 0, cost = 0, retail = 0;
    for (const r of filtered) {
      const s = Number(r.stock);
      units += s;
      cost += s * Number(r.cost);
      retail += s * Number(r.price);
    }
    return { units, cost, retail, count: filtered.length };
  }, [filtered]);

  const download = () => {
    toCsv(
      filtered.map((r) => ({
        product: r.name,
        sku: r.sku ?? "",
        brand: r.brand ?? "",
        category: r.category?.name ?? "",
        unit: r.unit,
        stock: Number(r.stock),
        min_stock: Number(r.min_stock ?? 0),
        cost: Number(r.cost),
        price: Number(r.price),
        stock_value_cost: Number(r.stock) * Number(r.cost),
        stock_value_retail: Number(r.stock) * Number(r.price),
      })),
      `stock-report-${new Date().toISOString().slice(0, 10)}.csv`
    );
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6 p-6">
        <PageHeader
          icon={FileBarChart}
          title="Stock Report"
          description="Live inventory levels and stock valuation"
          actions={
            <Button onClick={download} disabled={filtered.length === 0}>
              <Download className="mr-2 h-4 w-4" /> Download CSV
            </Button>
          }
        />

        <div className="grid gap-3 md:grid-cols-4">
          <Card className="p-4">
            <div className="text-xs text-muted-foreground">Products</div>
            <div className="mt-1 text-2xl font-semibold">{totals.count}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-muted-foreground">Total units</div>
            <div className="mt-1 text-2xl font-semibold">{totals.units.toLocaleString()}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-muted-foreground">Stock value (cost)</div>
            <div className="mt-1 text-2xl font-semibold">Ksh {totals.cost.toLocaleString()}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-muted-foreground">Stock value (retail)</div>
            <div className="mt-1 text-2xl font-semibold">Ksh {totals.retail.toLocaleString()}</div>
          </Card>
        </div>

        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              placeholder="Search name, SKU, brand…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="max-w-xs"
            />
            <Select value={productId} onValueChange={setProductId}>
              <SelectTrigger className="w-56"><SelectValue placeholder="All products" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All products</SelectItem>
                {rows.map((r) => (
                  <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex gap-1">
              {(["all", "in", "low", "out"] as const).map((k) => (
                <Button
                  key={k}
                  size="sm"
                  variant={filter === k ? "default" : "outline"}
                  onClick={() => setFilter(k)}
                >
                  {k === "all" ? "All" : k === "in" ? "In stock" : k === "low" ? "Low stock" : "Out of stock"}
                </Button>
              ))}
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted/60 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-left">Product</th>
                  <th className="px-4 py-2 text-left">Category</th>
                  <th className="px-4 py-2 text-right">Stock</th>
                  <th className="px-4 py-2 text-right">Cost</th>
                  <th className="px-4 py-2 text-right">Price</th>
                  <th className="px-4 py-2 text-right">Value (cost)</th>
                  <th className="px-4 py-2 text-right">Value (retail)</th>
                  <th className="px-4 py-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && (
                  <tr><td className="px-4 py-6 text-center text-muted-foreground" colSpan={8}>Loading…</td></tr>
                )}
                {!isLoading && filtered.length === 0 && (
                  <tr><td className="px-4 py-6 text-center text-muted-foreground" colSpan={8}>No products match.</td></tr>
                )}
                {filtered.map((r) => {
                  const stock = Number(r.stock);
                  const min = Number(r.min_stock ?? 0);
                  const status =
                    stock <= 0 ? { label: "Out", cls: "border-red-300 bg-red-50 text-red-700" } :
                    (min > 0 && stock <= min) ? { label: "Low", cls: "border-amber-300 bg-amber-50 text-amber-700" } :
                    { label: "OK", cls: "border-green-300 bg-green-50 text-green-700" };
                  return (
                    <tr key={r.id} className="border-t">
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <Package className="h-4 w-4 text-muted-foreground" />
                          <div>
                            <div className="font-medium">{r.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {[r.sku, r.brand].filter(Boolean).join(" · ")}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">{r.category?.name ?? "—"}</td>
                      <td className="px-4 py-2 text-right">{stock.toLocaleString()} {r.unit}</td>
                      <td className="px-4 py-2 text-right">{Number(r.cost).toLocaleString()}</td>
                      <td className="px-4 py-2 text-right">{Number(r.price).toLocaleString()}</td>
                      <td className="px-4 py-2 text-right">Ksh {(stock * Number(r.cost)).toLocaleString()}</td>
                      <td className="px-4 py-2 text-right">Ksh {(stock * Number(r.price)).toLocaleString()}</td>
                      <td className="px-4 py-2">
                        <Badge variant="outline" className={status.cls}>{status.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
