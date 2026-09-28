import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarClock, Plus, Trash2, AlertTriangle, Download } from "lucide-react";
import { toCsv } from "@/lib/export";

export const Route = createFileRoute("/_authenticated/batches")({
  head: () => ({
    meta: [
      { title: "Batches & Expiry — Stockwise ERP" },
      { name: "description", content: "Track lot numbers and expiry dates with near-expiry alerts." },
    ],
  }),
  component: BatchesPage,
});

type Batch = {
  id: string; product_id: string; lot_number: string; expiry_date: string;
  quantity: number; received_on: string; notes: string | null;
  products: { name: string; sku: string | null; unit: string } | null;
};

export function daysUntil(date: string) {
  const d = new Date(date + "T00:00:00");
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - t.getTime()) / 86400000);
}

function statusOf(days: number, warn: number) {
  if (days < 0) return { key: "expired", label: "Expired", cls: "bg-destructive text-destructive-foreground" };
  if (days <= warn) return { key: "soon", label: `${days}d left`, cls: "bg-amber-500 text-white" };
  return { key: "ok", label: "OK", cls: "bg-secondary text-secondary-foreground" };
}

const empty = { product_id: "", lot_number: "", expiry_date: "", quantity: "", received_on: new Date().toISOString().slice(0, 10), notes: "" };

function BatchesPage() {
  const qc = useQueryClient();
  const [warnDays, setWarnDays] = useState("90");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [prodSearch, setProdSearch] = useState("");

  const batches = useQuery({
    queryKey: ["batches"],
    queryFn: async () => {
      const { data, error } = await supabase.from("product_batches")
        .select("id, product_id, lot_number, expiry_date, quantity, received_on, notes, products(name, sku, unit)")
        .order("expiry_date", { ascending: true }).limit(5000);
      if (error) throw error;
      return (data ?? []) as unknown as Batch[];
    },
  });

  const products = useQuery({
    queryKey: ["batch-products"],
    queryFn: () => fetchAllRows<{ id: string; name: string; sku: string | null }>((from, to) =>
      supabase.from("products").select("id, name, sku").eq("is_active", true).order("name").range(from, to)),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!form.product_id || !form.lot_number.trim() || !form.expiry_date) throw new Error("Product, lot number and expiry date are required.");
      const { error } = await supabase.from("product_batches").insert({
        product_id: form.product_id, lot_number: form.lot_number.trim(), expiry_date: form.expiry_date,
        quantity: Number(form.quantity) || 0, received_on: form.received_on, notes: form.notes || null,
      } as never);
      if (error) throw new Error(error.code === "23505" ? "This lot number already exists for that product." : error.message);
    },
    onSuccess: () => { toast.success("Batch added"); setOpen(false); setForm(empty); qc.invalidateQueries({ queryKey: ["batches"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateQty = useMutation({
    mutationFn: async ({ id, quantity }: { id: string; quantity: number }) => {
      const { error } = await supabase.from("product_batches").update({ quantity } as never).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["batches"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("product_batches").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Batch removed"); qc.invalidateQueries({ queryKey: ["batches"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const warn = Number(warnDays);
  const rows = useMemo(() => (batches.data ?? []).map((b) => {
    const days = daysUntil(b.expiry_date);
    return { ...b, days, status: statusOf(days, warn) };
  }), [batches.data, warn]);

  const counts = useMemo(() => ({
    expired: rows.filter((r) => r.status.key === "expired" && r.quantity > 0).length,
    soon: rows.filter((r) => r.status.key === "soon" && r.quantity > 0).length,
    total: rows.length,
  }), [rows]);

  const visible = rows.filter((r) => {
    if (filter === "expired" && r.status.key !== "expired") return false;
    if (filter === "soon" && r.status.key !== "soon") return false;
    if (filter === "instock" && r.quantity <= 0) return false;
    const q = search.trim().toLowerCase();
    return !q || r.lot_number.toLowerCase().includes(q) || (r.products?.name ?? "").toLowerCase().includes(q);
  });

  const prodOptions = (products.data ?? []).filter((p) => {
    const q = prodSearch.trim().toLowerCase();
    return !q || p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q);
  }).slice(0, 100);

  const exportCsv = () => {
    const csv = toCsv(visible.map((r) => ({
      product: r.products?.name ?? "", lot: r.lot_number, expiry: r.expiry_date, days_left: r.days,
      quantity: r.quantity, received: r.received_on, status: r.status.label,
    })));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `batches-expiry-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  return (
    <AppShell module="batches">
      <PageHeader title="Batches & Expiry" icon={CalendarClock}
        description="Track lot numbers and expiry dates. Get alerted before stock expires."
        actions={<div className="flex gap-2">
          <Button variant="outline" onClick={exportCsv}><Download className="mr-1 h-4 w-4" />CSV</Button>
          <Button onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" />Add batch</Button>
        </div>} />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="cursor-pointer border-destructive/40 p-4" onClick={() => setFilter("expired")}>
          <div className="text-sm text-muted-foreground">Expired (in stock)</div>
          <div className="text-2xl font-bold text-destructive">{counts.expired}</div>
        </Card>
        <Card className="cursor-pointer border-amber-500/40 p-4" onClick={() => setFilter("soon")}>
          <div className="text-sm text-muted-foreground">Expiring within {warn} days</div>
          <div className="text-2xl font-bold text-amber-600">{counts.soon}</div>
        </Card>
        <Card className="cursor-pointer p-4" onClick={() => setFilter("all")}>
          <div className="text-sm text-muted-foreground">Total batches</div>
          <div className="text-2xl font-bold">{counts.total}</div>
        </Card>
      </div>

      {(counts.expired > 0 || counts.soon > 0) && (
        <div className="mb-4 flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          {counts.expired} batch(es) expired and {counts.soon} expiring within {warn} days. Review and remove from shelves.
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        <Input placeholder="Search product or lot…" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All batches</SelectItem>
            <SelectItem value="soon">Expiring soon</SelectItem>
            <SelectItem value="expired">Expired</SelectItem>
            <SelectItem value="instock">In stock only</SelectItem>
          </SelectContent>
        </Select>
        <Select value={warnDays} onValueChange={setWarnDays}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            {["30", "60", "90", "180"].map((d) => <SelectItem key={d} value={d}>Alert {d} days before</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-left">
            <tr>
              <th className="p-3">Product</th><th className="p-3">Lot</th><th className="p-3">Expiry</th>
              <th className="p-3">Status</th><th className="p-3">Qty</th><th className="p-3">Received</th><th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {batches.isLoading && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">Loading…</td></tr>}
            {!batches.isLoading && visible.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No batches found.</td></tr>}
            {visible.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="p-3 font-medium">{r.products?.name ?? "—"}</td>
                <td className="p-3 font-mono">{r.lot_number}</td>
                <td className="p-3">{r.expiry_date}</td>
                <td className="p-3"><Badge className={r.status.cls}>{r.status.label}</Badge></td>
                <td className="p-3">
                  <Input type="number" step="any" defaultValue={r.quantity} className="h-8 w-24"
                    onBlur={(e) => { const v = Number(e.target.value); if (!Number.isNaN(v) && v !== r.quantity) updateQty.mutate({ id: r.id, quantity: v }); }} />
                </td>
                <td className="p-3">{r.received_on}</td>
                <td className="p-3">
                  <Button size="icon" variant="ghost" onClick={() => { if (confirm("Delete this batch?")) remove.mutate(r.id); }}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader><DialogTitle>Add batch</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Product</Label>
              <Input placeholder="Search product…" value={prodSearch} onChange={(e) => setProdSearch(e.target.value)} className="mb-2" />
              <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select product" /></SelectTrigger>
                <SelectContent>
                  {prodOptions.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ""}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Lot / batch number</Label><Input value={form.lot_number} onChange={(e) => setForm({ ...form, lot_number: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Expiry date</Label><Input type="date" value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} /></div>
              <div><Label>Quantity</Label><Input type="number" step="any" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></div>
            </div>
            <div><Label>Received on</Label><Input type="date" value={form.received_on} onChange={(e) => setForm({ ...form, received_on: e.target.value })} /></div>
            <div><Label>Notes</Label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save batch"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
