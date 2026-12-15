import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { selectPurchaseProduct } from "@/lib/purchase-product";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Boxes, Download, PackagePlus, Search } from "lucide-react";
import { toCsv } from "@/lib/export";
import { toast } from "sonner";
import { LowStockAlerts, type LowStockProduct } from "@/components/erp/low-stock-alerts";

export const Route = createFileRoute("/_authenticated/stock-movements")({
  head: () => ({ meta: [{ title: "Stock Movements — Stockwise ERP" }, { name: "description", content: "Full history of every stock change." }, { property: "og:title", content: "Stock Movements — Stockwise ERP" }, { property: "og:description", content: "Full history of every stock change." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Movements,
});

type Row = { id: string; created_at: string; qty_delta: number; reason: string; reference_type: string | null; unit_cost: number | null; product: { name: string } | null };

function Movements() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ product_id: "", supplier_id: "", quantity: 1, unit_cost: 0, notes: "" });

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

  const { data: products = [] } = useQuery({
    queryKey: ["products-lite"],
    queryFn: async () =>
      await fetchAllRows<{ id: string; name: string; cost: number; stock: number }>((from, to) =>
        supabase.from("products").select("id, name, cost, stock").order("name").range(from, to),
      ),
  });
  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers-lite"],
    queryFn: async () => (await supabase.from("suppliers").select("id, name").order("name")).data ?? [],
  });

  const total = useMemo(() => form.quantity * form.unit_cost, [form.quantity, form.unit_cost]);

  const restock = useMutation({
    mutationFn: async () => {
      if (!form.product_id) throw new Error("Choose a product");
      if (form.quantity <= 0) throw new Error("Quantity must be greater than 0");
      if (form.unit_cost < 0) throw new Error("Invalid unit cost");
      const prod = products.find((p) => p.id === form.product_id);
      const { data: u } = await supabase.auth.getUser();
      const { data: prof } = await supabase.from("profiles").select("shop_id").eq("id", u.user!.id).maybeSingle();
      const shop_id = prof!.shop_id!;
      const { data: po, error } = await supabase.from("purchase_orders")
        .insert({
          shop_id,
          supplier_id: form.supplier_id || null,
          notes: form.notes || null,
          subtotal: total,
          total,
          status: "ordered",
          created_by: u.user!.id,
        })
        .select().single();
      if (error) throw error;
      const { error: itemsErr } = await supabase.from("purchase_order_items").insert([{
        purchase_order_id: po.id,
        product_id: form.product_id,
        product_name: prod?.name ?? "",
        quantity: form.quantity,
        unit_cost: form.unit_cost,
        subtotal: total,
      }]);
      if (itemsErr) throw itemsErr;
      const { error: recvErr } = await supabase.rpc("receive_purchase_order", { _po_id: po.id });
      if (recvErr) throw recvErr;
      return po.po_number as string;
    },
    onSuccess: (po) => {
      toast.success(`Restocked — ${po}`);
      setOpen(false);
      setForm({ product_id: "", supplier_id: "", quantity: 1, unit_cost: 0, notes: "" });
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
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
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 md:p-8">
        <PageHeader
          title="Stock Movements"
          description={`Last ${rows.length} movement${rows.length === 1 ? "" : "s"}`}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild>
                <Link to="/purchase-orders"><PackagePlus className="mr-1.5 h-4 w-4" /> Purchase Orders</Link>
              </Button>
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild>
                  <Button><PackagePlus className="mr-1.5 h-4 w-4" /> Quick Restock</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Quick Restock</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3">
                    <div>
                      <Label>Product</Label>
                      <Select value={form.product_id} onValueChange={(v) => {
                        const selected = selectPurchaseProduct(products, v);
                        setForm((prev) => ({ ...prev, product_id: selected.product_id, unit_cost: selected.unit_cost }));
                      }}>
                        <SelectTrigger><SelectValue placeholder="Choose product…" /></SelectTrigger>
                        <SelectContent>
                          {products.map((p) => (
                            <SelectItem key={p.id} value={p.id}>{p.name} ({Number(p.stock)} in stock)</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Supplier (optional)</Label>
                      <Select value={form.supplier_id} onValueChange={(v) => setForm({ ...form, supplier_id: v })}>
                        <SelectTrigger><SelectValue placeholder="No supplier" /></SelectTrigger>
                        <SelectContent>
                          {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <Label>Quantity</Label>
                        <Input type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} />
                      </div>
                      <div>
                        <Label>Unit cost</Label>
                        <Input type="number" min={0} step="0.01" value={form.unit_cost} onChange={(e) => setForm({ ...form, unit_cost: Number(e.target.value) })} />
                      </div>
                    </div>
                    <div>
                      <Label>Notes</Label>
                      <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="e.g. Weekly resupply" />
                    </div>
                    <div className="rounded-md bg-muted p-3 text-sm">
                      Total: <span className="font-bold">Ksh {total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                      <p className="mt-1 text-xs text-muted-foreground">Creates a purchase order and receives it immediately — stock, cost, journal & supplier balance all update.</p>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                    <Button disabled={restock.isPending} onClick={() => restock.mutate()}>Restock</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <Button variant="outline" onClick={() => toCsv(
                rows.map((r) => ({ date: r.created_at, product: r.product?.name ?? "", delta: r.qty_delta, reason: r.reason, ref: r.reference_type ?? "", unit_cost: r.unit_cost ?? "" })),
                "stock-movements.csv",
              )}><Download className="mr-1.5 h-4 w-4" /> Export</Button>
            </div>
          }
        />

        <LowStockAlerts onRestock={(p: LowStockProduct) => {
          setForm({
            product_id: p.id,
            supplier_id: p.supplier_id ?? "",
            quantity: p.reorder_qty > 0 ? p.reorder_qty : Math.max(p.min_stock - p.stock, 1),
            unit_cost: p.cost || 0,
            notes: `Reorder — ${p.name}`,
          });
          setOpen(true);
        }} />

        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="pl-9" />
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <table className="w-full min-w-[680px] text-sm">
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
