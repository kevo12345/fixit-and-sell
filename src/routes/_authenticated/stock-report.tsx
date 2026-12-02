import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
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
import { StockReconciliation } from "@/components/erp/stock-reconciliation";

export const Route = createFileRoute("/_authenticated/stock-report")({
  head: () => ({
    meta: [
      { title: "Stock Report — Stockwise ERP" },
      { name: "description", content: "Current stock levels and inventory valuation per product." },
      { property: "og:title", content: "Stock Report — Stockwise ERP" },
      { property: "og:description", content: "Stock valuation and date-range reconciliation for your business." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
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

const catOf = (r: Row) => r.category?.name ?? "Uncategorized";

function StockReport() {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "in" | "low" | "out">("all");
  const [productId, setProductId] = useState<string>("all");
  const [categoryName, setCategoryName] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["stock-report"],
    queryFn: async () => {
      return await fetchAllRows<Row>((from, to) =>
        supabase
          .from("products")
          .select("id, name, sku, brand, unit, price, cost, stock, min_stock, is_active, category:categories(name)")
          .order("name")
          .range(from, to),
      );
    },
  });

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (productId !== "all" && r.id !== productId) return false;
      if (categoryName !== "all" && catOf(r) !== categoryName) return false;
      if (q) {
        const s = q.toLowerCase();
        if (!(
          r.name.toLowerCase().includes(s) ||
          catOf(r).toLowerCase().includes(s) ||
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
    }).sort((a, b) => catOf(a).localeCompare(catOf(b)) || a.name.localeCompare(b.name));
  }, [rows, q, filter, productId, categoryName]);

  const categories = useMemo(
    () => Array.from(new Set(rows.map(catOf))).sort((a, b) => a.localeCompare(b)),
    [rows],
  );

  const groups = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const r of filtered) {
      const k = catOf(r);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    return Array.from(map.entries()).map(([name, items]) => {
      let units = 0, cost = 0, retail = 0;
      for (const r of items) {
        const st = Number(r.stock);
        units += st; cost += st * Number(r.cost); retail += st * Number(r.price);
      }
      return { name, items, units, cost, retail };
    });
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pageItems = filtered.slice(pageStart, pageStart + pageSize);
  const resetPage = () => setPage(1);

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
    const out: Record<string, string | number>[] = [];
    for (const g of groups) {
      for (const r of g.items) {
        out.push({
          category: g.name,
          product: r.name,
          sku: r.sku ?? "",
          brand: r.brand ?? "",
          unit: r.unit,
          stock: Number(r.stock),
          min_stock: Number(r.min_stock ?? 0),
          cost: Number(r.cost),
          price: Number(r.price),
          stock_value_cost: Number(r.stock) * Number(r.cost),
          stock_value_retail: Number(r.stock) * Number(r.price),
        });
      }
      out.push({
        category: `${g.name} — SUBTOTAL (${g.items.length} items)`,
        product: "", sku: "", brand: "", unit: "",
        stock: g.units, min_stock: "", cost: "", price: "",
        stock_value_cost: g.cost, stock_value_retail: g.retail,
      });
      out.push({ category: "", product: "", sku: "", brand: "", unit: "", stock: "", min_stock: "", cost: "", price: "", stock_value_cost: "", stock_value_retail: "" });
    }
    out.push({
      category: `GRAND TOTAL (${totals.count} items)`,
      product: "", sku: "", brand: "", unit: "",
      stock: totals.units, min_stock: "", cost: "", price: "",
      stock_value_cost: totals.cost, stock_value_retail: totals.retail,
    });
    toCsv(out, `stock-report-by-category-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const downloadPdf = () => {
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    const dateStr = new Date().toLocaleString();
    const scope = [
      categoryName === "all" ? "All categories" : `Category: ${categoryName}`,
      productId === "all" ? "" : `Product: ${rows.find((r) => r.id === productId)?.name ?? ""}`,
    ].filter(Boolean).join("   ");

    doc.setFontSize(16);
    doc.text("Stock Report", 40, 40);
    doc.setFontSize(10);
    doc.setTextColor(90);
    doc.text(scope, 40, 58);
    doc.text(`Generated: ${dateStr}`, 40, 72);
    doc.text(
      `Products: ${totals.count}   Units: ${totals.units.toLocaleString()}   ` +
      `Value (cost): Ksh ${totals.cost.toLocaleString()}   Value (retail): Ksh ${totals.retail.toLocaleString()}`,
      40, 86,
    );

    autoTable(doc, {
      startY: 100,
      head: [["Product", "SKU", "Category", "Unit", "Stock", "Cost", "Price", "Value (cost)", "Value (retail)", "Status"]],
      body: [
        ...groups.flatMap((g) => [
          [{
            content: `${g.name.toUpperCase()} — ${g.items.length} item${g.items.length === 1 ? "" : "s"}`,
            colSpan: 10,
            styles: { fillColor: [243, 244, 246] as [number, number, number], textColor: 20, fontStyle: "bold" as const },
          }],
          ...g.items.map((r) => {
            const stock = Number(r.stock);
            const min = Number(r.min_stock ?? 0);
            const status = stock <= 0 ? "Out" : (min > 0 && stock <= min) ? "Low" : "OK";
            return [
              r.name, r.sku ?? "", g.name, r.unit,
              stock.toLocaleString(),
              Number(r.cost).toLocaleString(),
              Number(r.price).toLocaleString(),
              (stock * Number(r.cost)).toLocaleString(),
              (stock * Number(r.price)).toLocaleString(),
              status,
            ];
          }),
          [
            { content: `Subtotal — ${g.name}`, colSpan: 4, styles: { fontStyle: "bold" as const } },
            { content: g.units.toLocaleString(), styles: { fontStyle: "bold" as const, halign: "right" as const } },
            "", "",
            { content: g.cost.toLocaleString(), styles: { fontStyle: "bold" as const, halign: "right" as const } },
            { content: g.retail.toLocaleString(), styles: { fontStyle: "bold" as const, halign: "right" as const } },
            "",
          ],
        ]),
        [
          { content: `GRAND TOTAL — ${totals.count} items in ${groups.length} categories`, colSpan: 4, styles: { fontStyle: "bold" as const, fillColor: [254, 226, 226] as [number, number, number] } },
          { content: totals.units.toLocaleString(), styles: { fontStyle: "bold" as const, halign: "right" as const, fillColor: [254, 226, 226] as [number, number, number] } },
          { content: "", styles: { fillColor: [254, 226, 226] as [number, number, number] } },
          { content: "", styles: { fillColor: [254, 226, 226] as [number, number, number] } },
          { content: totals.cost.toLocaleString(), styles: { fontStyle: "bold" as const, halign: "right" as const, fillColor: [254, 226, 226] as [number, number, number] } },
          { content: totals.retail.toLocaleString(), styles: { fontStyle: "bold" as const, halign: "right" as const, fillColor: [254, 226, 226] as [number, number, number] } },
          { content: "", styles: { fillColor: [254, 226, 226] as [number, number, number] } },
        ],
      ],
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [220, 38, 38], textColor: 255 },
      columnStyles: {
        4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" },
        7: { halign: "right" }, 8: { halign: "right" },
      },
      didDrawPage: (data) => {
        const pageCount = doc.getNumberOfPages();
        doc.setFontSize(8);
        doc.setTextColor(120);
        doc.text(
          `Page ${data.pageNumber} of ${pageCount}`,
          doc.internal.pageSize.getWidth() - 80,
          doc.internal.pageSize.getHeight() - 20,
        );
      },
    });

    const suffix = productId !== "all"
      ? (rows.find((r) => r.id === productId)?.name ?? "product").replace(/[^a-z0-9]+/gi, "-").toLowerCase()
      : (categoryName === "all" ? "by-category" : categoryName).replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    doc.save(`stock-report-${suffix}-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
        <PageHeader
          icon={FileBarChart}
          title="Stock Report"
          description="Live inventory levels and stock valuation"
          actions={
            <div className="flex flex-wrap gap-2">
              <StockReconciliation />
              <Button variant="outline" onClick={download} disabled={filtered.length === 0}>
                <Download className="mr-2 h-4 w-4" /> CSV
              </Button>
              <Button onClick={downloadPdf} disabled={filtered.length === 0}>
                <FileText className="mr-2 h-4 w-4" /> PDF
              </Button>
            </div>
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
              placeholder="Search name, SKU, brand, category…"
              value={q}
              onChange={(e) => { setQ(e.target.value); resetPage(); }}
              className="max-w-xs"
            />
            <Select value={categoryName} onValueChange={(v) => { setCategoryName(v); resetPage(); }}>
              <SelectTrigger className="w-48" aria-label="Category"><SelectValue placeholder="All categories" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={productId} onValueChange={(v) => { setProductId(v); resetPage(); }}>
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
                  onClick={() => { setFilter(k); resetPage(); }}
                >
                  {k === "all" ? "All" : k === "in" ? "In stock" : k === "low" ? "Low stock" : "Out of stock"}
                </Button>
              ))}
            </div>
            <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); resetPage(); }}>
              <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="50">50 / page</SelectItem>
                <SelectItem value="100">100 / page</SelectItem>
                <SelectItem value="200">200 / page</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="sticky top-0 z-10 bg-background text-xs uppercase text-muted-foreground shadow-[inset_0_-1px_0_hsl(var(--border))]">
                <tr>
                  <th className="bg-background px-4 py-2 text-left">Product</th>
                  <th className="bg-background px-4 py-2 text-left">Category</th>
                  <th className="bg-background px-4 py-2 text-right">Stock</th>
                  <th className="bg-background px-4 py-2 text-right">Cost</th>
                  <th className="bg-background px-4 py-2 text-right">Price</th>
                  <th className="bg-background px-4 py-2 text-right">Value (cost)</th>
                  <th className="bg-background px-4 py-2 text-right">Value (retail)</th>
                  <th className="bg-background px-4 py-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && (
                  <tr><td className="px-4 py-6 text-center text-muted-foreground" colSpan={8}>Loading…</td></tr>
                )}
                {!isLoading && filtered.length === 0 && (
                  <tr><td className="px-4 py-6 text-center text-muted-foreground" colSpan={8}>No products match.</td></tr>
                )}
                {pageItems.map((r) => {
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

        {filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <div>
              Showing {pageStart + 1}–{Math.min(pageStart + pageSize, filtered.length)} of {filtered.length}
            </div>
            <div className="flex items-center gap-1">
              <Button size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage(1)}>First</Button>
              <Button size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Prev</Button>
              <span className="px-2">Page {currentPage} / {totalPages}</span>
              <Button size="sm" variant="outline" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Next</Button>
              <Button size="sm" variant="outline" disabled={currentPage >= totalPages} onClick={() => setPage(totalPages)}>Last</Button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
