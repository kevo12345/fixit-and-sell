import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SlidersHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/stock-adjustments")({
  head: () => ({ meta: [{ title: "Adjustments — Stockwise ERP" }, { name: "description", content: "Record damaged, lost, or corrected stock." }] }),
  component: Adjustments,
});

type Row = { id: string; created_at: string; qty_delta: number; reason: string; note: string | null; product: { name: string } | null };
const REASONS = ["damaged", "lost", "found", "recount", "opening", "other"];

function Adjustments() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ product_id: "", qty: 0, reason: "damaged", note: "" });

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["adjustments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("inventory_adjustments")
        .select("id, created_at, qty_delta, reason, note, product:product_id(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as Row[];
    },
  });
  const { data: products = [] } = useQuery({
    queryKey: ["products-lite"],
    queryFn: async () =>
      await fetchAllRows<{ id: string; name: string; stock: number }>((from, to) =>
        supabase.from("products").select("id, name, stock").order("name").range(from, to),
      ),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!form.product_id) throw new Error("Choose a product");
      if (!form.qty) throw new Error("Enter a non-zero quantity change");
      const { error } = await supabase.rpc("record_stock_adjustment", {
        _product_id: form.product_id, _qty_delta: form.qty, _reason: form.reason, _note: form.note || "",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Adjustment recorded");
      setOpen(false); setForm({ product_id: "", qty: 0, reason: "damaged", note: "" });
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 md:p-8">
        <PageHeader
          title="Inventory Adjustments"
          description="Damaged, lost, found — every adjustment is logged and updates stock."
          actions={
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button><Plus className="mr-1.5 h-4 w-4" /> New Adjustment</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>New Adjustment</DialogTitle></DialogHeader>
                <div className="space-y-3">
                  <div>
                    <Label>Product</Label>
                    <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v })}>
                      <SelectTrigger><SelectValue placeholder="Choose product…" /></SelectTrigger>
                      <SelectContent>
                        {products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} ({Number(p.stock)} in stock)</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <Label>Quantity change (+/–)</Label>
                      <Input type="number" value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} placeholder="e.g. -3" />
                    </div>
                    <div>
                      <Label>Reason</Label>
                      <Select value={form.reason} onValueChange={(v) => setForm({ ...form, reason: v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{REASONS.map((r) => <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div><Label>Note</Label><Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                  <Button disabled={save.isPending} onClick={() => save.mutate()}>Save</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          }
        />

        <div className="overflow-x-auto rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">When</th><th className="px-4 py-3">Product</th><th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3 text-right">Change</th><th className="px-4 py-3">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={5} className="p-10 text-center text-muted-foreground">
                  <SlidersHorizontal className="mx-auto mb-2 h-8 w-8 opacity-40" />No adjustments yet.
                </td></tr>
              ) : rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/40">
                  <td className="px-4 py-3 text-muted-foreground">{new Date(r.created_at).toLocaleString()}</td>
                  <td className="px-4 py-3 font-medium">{r.product?.name ?? "—"}</td>
                  <td className="px-4 py-3 capitalize">{r.reason}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${Number(r.qty_delta) < 0 ? "text-destructive" : "text-green-600"}`}>
                    {Number(r.qty_delta) > 0 ? "+" : ""}{Number(r.qty_delta)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{r.note ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
