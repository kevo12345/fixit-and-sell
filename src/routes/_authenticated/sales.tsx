import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { ReceiptDialog } from "@/components/receipt-dialog";
import type { ReceiptData } from "@/lib/receipt";
import { fetchReceiptSettings, loadReceiptSettings } from "@/lib/receipt-settings";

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
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: p } = await supabase.from("profiles").select("shop_id").eq("id", u.user.id).maybeSingle();
      if (p?.shop_id) { try { await fetchReceiptSettings(p.shop_id); } catch { /* ignore */ } }
    })();
  }, []);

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

  const openReceipt = async (s: (typeof sales)[number]) => {
    setLoadingId(s.id);
    try {
      const [{ data: items, error }, { data: shopRow }] = await Promise.all([
        supabase
          .from("sale_items")
          .select("product_name, quantity, unit_price, subtotal")
          .eq("sale_id", s.id),
        supabase.auth.getUser().then(async ({ data: u }) => {
          if (!u.user) return { data: null };
          return await supabase
            .from("profiles")
            .select("full_name, shops:shop_id(name)")
            .eq("id", u.user.id)
            .maybeSingle();
        }),
      ]);
      if (error) throw error;
      const shopName =
        (shopRow as { shops?: { name?: string } | null } | null)?.shops?.name ??
        (typeof window !== "undefined" ? localStorage.getItem("sw:shop:name") ?? "Your Shop" : "Your Shop");
      setReceipt({
        receipt_number: s.receipt_number,
        created_at: s.created_at,
        shop_name: shopName,
        ...loadReceiptSettings(),
        cashier_name: shopRow?.full_name ?? undefined,
        customer_name: s.customer_name,
        payment_method: s.payment_method,
        items: (items ?? []).map((i) => ({
          name: i.product_name,
          quantity: Number(i.quantity),
          unit_price: Number(i.unit_price),
          subtotal: Number(i.subtotal),
        })),
        subtotal: Number(s.subtotal),
        tax: Number(s.tax),
        discount: Number(s.discount),
        total: Number(s.total),
        status: "synced",
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load receipt");
    } finally {
      setLoadingId(null);
    }
  };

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
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : sales.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No sales yet.</td></tr>
              ) : (
                sales.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/40">
                    <td className="px-4 py-3 font-mono text-xs">{s.receipt_number}</td>
                    <td className="px-4 py-3">{s.customer_name || <span className="text-muted-foreground">Walk-in</span>}</td>
                    <td className="px-4 py-3 text-muted-foreground">{new Date(s.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3"><Badge variant="outline" className="capitalize">{s.payment_method}</Badge></td>
                    <td className="px-4 py-3 text-right font-semibold">Ksh {Number(s.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => openReceipt(s)} disabled={loadingId === s.id}>
                        {loadingId === s.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Printer className="mr-1 h-3.5 w-3.5" />}
                        Receipt
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      <ReceiptDialog data={receipt} open={!!receipt} onOpenChange={(v) => !v && setReceipt(null)} />
    </AppShell>
  );
}
