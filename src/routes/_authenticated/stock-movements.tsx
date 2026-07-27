import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Boxes, Download, Search } from "lucide-react";
import { toCsv } from "@/lib/export";

export const Route = createFileRoute("/_authenticated/stock-movements")({
  head: () => ({ meta: [{ title: "Stock Movements — Stockwise ERP" }, { name: "description", content: "Full history of every stock change." }] }),
  component: Movements,
});

type Row = { id: string; created_at: string; qty_delta: number; reason: string; reference_type: string | null; unit_cost: number | null; product: { name: string } | null };

function Movements() {
  const [search, setSearch] = useState("");
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["stock-movements"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_movements")
        .select("id, created_at, qty_delta, reason, reference_type, unit_cost, product:product_id(name)")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data as unknown as Row[];
    },
  });

  const filtered = rows.filter((r) =>
    !search || `${r.product?.name ?? ""} ${r.reason} ${r.reference_type ?? ""}`.toLowerCase().includes(search.toLowerCase()),
  );

  const reasonColor = (r: string) =>
    r === "sale" ? "border-blue-300 text-blue-700" :
    r === "purchase" ? "border-green-300 text-green-700" :
    r === "adjustment" ? "border-amber-300 text-amber-700" : "";

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
        <PageHeader
          title="Stock Movements"
          description={`Last ${rows.length} movement${rows.length === 1 ? "" : "s"}`}
          actions={
            <Button variant="outline" onClick={() => toCsv(
              rows.map((r) => ({ date: r.created_at, product: r.product?.name ?? "", delta: r.qty_delta, reason: r.reason, ref: r.reference_type ?? "", unit_cost: r.unit_cost ?? "" })),
              "stock-movements.csv",
            )}><Download className="mr-1.5 h-4 w-4" /> Export</Button>
          }
        />

        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="pl-9" />
        </div>

        <div className="overflow-hidden rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">When</th><th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Reason</th><th className="px-4 py-3 text-right">Change</th>
                <th className="px-4 py-3 text-right">Unit cost</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={5} className="p-10 text-center text-muted-foreground">
                  <Boxes className="mx-auto mb-2 h-8 w-8 opacity-40" />No stock movements yet.
                </td></tr>
              ) : filtered.map((r) => (
                <tr key={r.id} className="hover:bg-muted/40">
                  <td className="px-4 py-3 text-muted-foreground">{new Date(r.created_at).toLocaleString()}</td>
                  <td className="px-4 py-3 font-medium">{r.product?.name ?? "—"}</td>
                  <td className="px-4 py-3"><Badge variant="outline" className={`capitalize ${reasonColor(r.reason)}`}>{r.reason}</Badge></td>
                  <td className={`px-4 py-3 text-right font-semibold ${Number(r.qty_delta) < 0 ? "text-destructive" : "text-green-600"}`}>
                    {Number(r.qty_delta) > 0 ? "+" : ""}{Number(r.qty_delta)}
                  </td>
                  <td className="px-4 py-3 text-right text-muted-foreground">{r.unit_cost != null ? `Ksh ${Number(r.unit_cost).toFixed(2)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
