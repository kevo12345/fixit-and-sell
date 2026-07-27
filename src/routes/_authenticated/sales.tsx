import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/sales")({
  head: () => ({
    meta: [
      { title: "Sales — Stockwise POS" },
      { name: "description", content: "Every receipt from your shop, newest first." },
    ],
  }),
  component: Sales,
});

function Sales() {
  const { data: sales = [], isLoading } = useQuery({
    queryKey: ["sales-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sales")
        .select("id, receipt_number, customer_name, subtotal, tax, discount, total, payment_method, status, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Sales</h1>
          <p className="mt-1 text-muted-foreground">Latest {sales.length} sale{sales.length === 1 ? "" : "s"}</p>
        </div>

        <div className="overflow-hidden rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Receipt</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : sales.length === 0 ? (
                <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">No sales yet.</td></tr>
              ) : (
                sales.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/40">
                    <td className="px-4 py-3 font-mono text-xs">{s.receipt_number}</td>
                    <td className="px-4 py-3">{s.customer_name || <span className="text-muted-foreground">Walk-in</span>}</td>
                    <td className="px-4 py-3 text-muted-foreground">{new Date(s.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3"><Badge variant="outline" className="capitalize">{s.payment_method}</Badge></td>
                    <td className="px-4 py-3 text-right font-semibold">Ksh {Number(s.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
