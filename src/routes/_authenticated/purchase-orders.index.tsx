import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClipboardList, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/purchase-orders/")({
  head: () => ({ meta: [{ title: "Purchase Orders — Stockwise ERP" }, { name: "description", content: "Create and receive purchase orders." }] }),
  component: PurchaseOrders,
});

type PO = { id: string; po_number: string; status: string; order_date: string; total: number; supplier_id: string | null; supplier?: { name: string } | null };
type Line = { product_id: string; product_name: string; quantity: number; unit_cost: number };

function PurchaseOrders() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [supplierId, setSupplierId] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([]);

  const { data: pos = [], isLoading } = useQuery({
    queryKey: ["purchase-orders"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("id, po_number, status, order_date, total, supplier_id, supplier:supplier_id(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as PO[];
    },
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers-lite"],
    queryFn: async () => (await supabase.from("suppliers").select("id, name").order("name")).data ?? [],
  });
  const { data: products = [] } = useQuery({
    queryKey: ["products-lite"],
    queryFn: async () =>
      await fetchAllRows<{ id: string; name: string; cost: number }>((from, to) =>
        supabase.from("products").select("id, name, cost").order("name").range(from, to),
      ),
  });

  const total = useMemo(() => lines.reduce((s, l) => s + l.quantity * l.unit_cost, 0), [lines]);

  const create = useMutation({
    mutationFn: async () => {
      if (lines.length === 0) throw new Error("Add at least one line");
      const { data: u } = await supabase.auth.getUser();
      const { data: prof } = await supabase.from("profiles").select("shop_id").eq("id", u.user!.id).maybeSingle();
      const shop_id = prof!.shop_id!;
      const { data: po, error } = await supabase.from("purchase_orders")
        .insert({ shop_id, supplier_id: supplierId || null, notes, subtotal: total, total, status: "ordered", created_by: u.user!.id })
        .select().single();
      if (error) throw error;
      const items = lines.map((l) => ({
        purchase_order_id: po.id, product_id: l.product_id, product_name: l.product_name,
        quantity: l.quantity, unit_cost: l.unit_cost, subtotal: l.quantity * l.unit_cost,
      }));
      const { error: err2 } = await supabase.from("purchase_order_items").insert(items);
      if (err2) throw err2;
    },
    onSuccess: () => {
      toast.success("Purchase order created");
      setOpen(false); setLines([]); setSupplierId(""); setNotes("");
      qc.invalidateQueries({ queryKey: ["purchase-orders"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const addLine = () => setLines((prev) => [...prev, { product_id: "", product_name: "", quantity: 1, unit_cost: 0 }]);
  const updateLine = (i: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const statusColor = (s: string) =>
    s === "received" ? "border-green-300 text-green-700" :
    s === "ordered" ? "border-blue-300 text-blue-700" :
    s === "cancelled" ? "border-red-300 text-red-700" : "";

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 md:p-8">
        <PageHeader
          title="Purchase Orders"
          description="Order stock from suppliers. Receiving a PO automatically updates inventory."
          actions={
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button><Plus className="mr-1.5 h-4 w-4" /> New PO</Button></DialogTrigger>
              <DialogContent className="w-[calc(100vw-2rem)] max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader><DialogTitle>New Purchase Order</DialogTitle></DialogHeader>
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <Label>Supplier</Label>
                      <Select value={supplierId} onValueChange={setSupplierId}>
                        <SelectTrigger><SelectValue placeholder="Choose supplier…" /></SelectTrigger>
                        <SelectContent>
                          {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div><Label>Notes</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
                  </div>

                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full min-w-[680px] text-sm">
                      <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="p-2">Product</th><th className="p-2 w-24">Qty</th><th className="p-2 w-32">Unit cost</th>
                          <th className="p-2 w-28 text-right">Subtotal</th><th className="p-2 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {lines.map((l, i) => (
                          <tr key={i}>
                            <td className="p-2">
                              <Select value={l.product_id} onValueChange={(v) => {
                                const p = products.find((x) => x.id === v);
                                updateLine(i, { product_id: v, product_name: p?.name ?? "", unit_cost: l.unit_cost || Number(p?.cost ?? 0) });
                              }}>
                                <SelectTrigger><SelectValue placeholder="Select product…" /></SelectTrigger>
                                <SelectContent>
                                  {products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="p-2"><Input type="number" min={1} value={l.quantity} onChange={(e) => updateLine(i, { quantity: Number(e.target.value) })} /></td>
                            <td className="p-2"><Input type="number" min={0} step="0.01" value={l.unit_cost} onChange={(e) => updateLine(i, { unit_cost: Number(e.target.value) })} /></td>
                            <td className="p-2 text-right font-medium">Ksh {(l.quantity * l.unit_cost).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                            <td className="p-2"><Button variant="ghost" size="icon" onClick={() => setLines((p) => p.filter((_, idx) => idx !== i))}><Trash2 className="h-4 w-4" /></Button></td>
                          </tr>
                        ))}
                        {lines.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">No lines yet.</td></tr>}
                      </tbody>
                    </table>
                    <div className="flex items-center justify-between border-t p-2">
                      <Button size="sm" variant="outline" onClick={addLine}><Plus className="mr-1 h-3.5 w-3.5" /> Add line</Button>
                      <div className="text-sm">Total: <span className="font-bold">Ksh {total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span></div>
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                  <Button disabled={create.isPending} onClick={() => create.mutate()}>Create PO</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          }
        />

        <div className="overflow-x-auto rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">PO #</th><th className="px-4 py-3">Supplier</th><th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Total</th><th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : pos.length === 0 ? (
                <tr><td colSpan={6} className="p-10 text-center text-muted-foreground">
                  <ClipboardList className="mx-auto mb-2 h-8 w-8 opacity-40" />No purchase orders yet.
                </td></tr>
              ) : pos.map((p) => (
                <tr key={p.id} className="hover:bg-muted/40">
                  <td className="px-4 py-3 font-mono text-xs">{p.po_number}</td>
                  <td className="px-4 py-3">{p.supplier?.name ?? "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{new Date(p.order_date).toLocaleDateString()}</td>
                  <td className="px-4 py-3"><Badge variant="outline" className={`capitalize ${statusColor(p.status)}`}>{p.status}</Badge></td>
                  <td className="px-4 py-3 text-right font-semibold">Ksh {Number(p.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      type="button"
                      onClick={() => navigate({ to: "/purchase-orders/$id", params: { id: p.id } })}
                    >
                      Open
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
