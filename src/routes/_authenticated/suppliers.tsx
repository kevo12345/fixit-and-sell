import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Plus, Download, Search, Truck } from "lucide-react";
import { toCsv } from "@/lib/export";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/suppliers")({
  head: () => ({ meta: [{ title: "Suppliers — Stockwise ERP" }, { name: "description", content: "Manage vendors and their balances." }] }),
  component: Suppliers,
});

type Supplier = {
  id: string; name: string; contact_name: string | null; email: string | null; phone: string | null;
  address: string | null; balance: number; is_active: boolean; created_at: string;
};

function Suppliers() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", contact_name: "", email: "", phone: "", address: "", notes: "" });

  const { data: suppliers = [], isLoading } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => {
      const { data, error } = await supabase.from("suppliers").select("*").order("name");
      if (error) throw error;
      return data as Supplier[];
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Name is required");
      const { data: u } = await supabase.auth.getUser();
      const { data: prof } = await supabase.from("profiles").select("shop_id").eq("id", u.user!.id).maybeSingle();
      const { error } = await supabase.from("suppliers").insert({ ...form, shop_id: prof!.shop_id! });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Supplier added");
      setOpen(false);
      setForm({ name: "", contact_name: "", email: "", phone: "", address: "", notes: "" });
      qc.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const filtered = suppliers.filter((s) =>
    !search || `${s.name} ${s.contact_name ?? ""} ${s.phone ?? ""} ${s.email ?? ""}`.toLowerCase().includes(search.toLowerCase()),
  );
  const outstanding = suppliers.reduce((s, x) => s + Number(x.balance), 0);

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
        <PageHeader
          title="Suppliers"
          description={`${suppliers.length} supplier${suppliers.length === 1 ? "" : "s"} • Ksh ${outstanding.toLocaleString(undefined, { minimumFractionDigits: 2 })} outstanding`}
          actions={
            <>
              <Button variant="outline" onClick={() => toCsv(suppliers as unknown as Record<string, unknown>[], "suppliers.csv")}>
                <Download className="mr-1.5 h-4 w-4" /> Export
              </Button>
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild>
                  <Button><Plus className="mr-1.5 h-4 w-4" /> New Supplier</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>New Supplier</DialogTitle></DialogHeader>
                  <div className="space-y-3">
                    <div><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><Label>Contact name</Label><Input value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} /></div>
                      <div><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
                    </div>
                    <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
                    <div><Label>Address</Label><Textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
                    <div><Label>Notes</Label><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                    <Button disabled={create.isPending} onClick={() => create.mutate()}>Save</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </>
          }
        />

        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search suppliers…" className="pl-9" />
        </div>

        <div className="overflow-hidden rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Name</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Email</th><th className="px-4 py-3 text-right">Balance</th><th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="p-10 text-center text-muted-foreground">
                  <Truck className="mx-auto mb-2 h-8 w-8 opacity-40" />No suppliers yet.
                </td></tr>
              ) : filtered.map((s) => (
                <tr key={s.id} className="hover:bg-muted/40">
                  <td className="px-4 py-3 font-medium">{s.name}</td>
                  <td className="px-4 py-3">{s.contact_name ?? "—"}</td>
                  <td className="px-4 py-3">{s.phone ?? "—"}</td>
                  <td className="px-4 py-3">{s.email ?? "—"}</td>
                  <td className="px-4 py-3 text-right font-semibold">Ksh {Number(s.balance).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                  <td className="px-4 py-3">
                    <Badge variant={s.is_active ? "outline" : "secondary"}>{s.is_active ? "Active" : "Inactive"}</Badge>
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
