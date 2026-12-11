import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Users, Plus, Search, Download, Wallet, FileText } from "lucide-react";
import { toast } from "sonner";
import { toCsv } from "@/lib/export";
import { CustomerStatement } from "@/components/customer-statement";

export const Route = createFileRoute("/_authenticated/customers")({
  head: () => ({ meta: [{ title: "Customers — Stockwise ERP" }, { name: "description", content: "Customer directory with credit limits and balances." }] }),
  component: Customers,
});

type Customer = { id: string; name: string; phone: string | null; email: string | null; address: string | null; credit_limit: number; balance: number; is_active: boolean };

function Customers() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", email: "", address: "", credit_limit: 0, notes: "" });
  const [payOpen, setPayOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Customer | null>(null);
  const [payForm, setPayForm] = useState({ amount: 0, method: "cash", note: "" });
  const [stmt, setStmt] = useState<Customer | null>(null);
  const [stmtOpen, setStmtOpen] = useState(false);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["customers"],
    queryFn: async () => {
      const { data, error } = await supabase.from("customers").select("*").order("name");
      if (error) throw error;
      return data as Customer[];
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Name is required");
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Please sign in again");
      const { data: prof, error: profileError } = await supabase.from("profiles").select("shop_id").eq("id", u.user.id).maybeSingle();
      if (profileError) throw profileError;
      if (!prof?.shop_id) throw new Error("Your account is not linked to a business");
      const { error } = await supabase.from("customers").insert({ ...form, name: form.name.trim(), shop_id: prof.shop_id, balance: 0 });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Customer added");
      setOpen(false); setForm({ name: "", phone: "", email: "", address: "", credit_limit: 0, notes: "" });
      qc.invalidateQueries({ queryKey: ["customers"] });
      qc.invalidateQueries({ queryKey: ["pos-customers"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const recordPayment = useMutation({
    mutationFn: async () => {
      if (!payTarget) throw new Error("No customer");
      if (!payForm.amount || payForm.amount <= 0) throw new Error("Enter an amount");
      if (payForm.amount > Number(payTarget.balance) + 0.001) throw new Error("Amount is more than the balance owed");
      const { error } = await supabase.rpc("record_customer_payment", {
        _customer_id: payTarget.id,
        _amount: payForm.amount,
        _method: payForm.method,
        _note: payForm.note || null,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Payment recorded");
      setPayOpen(false); setPayTarget(null); setPayForm({ amount: 0, method: "cash", note: "" });
      qc.invalidateQueries({ queryKey: ["customers"] });
      qc.invalidateQueries({ queryKey: ["statement"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const openPayment = (c: Customer) => {
    setPayTarget(c);
    setPayForm({ amount: Number(c.balance) || 0, method: "cash", note: "" });
    setPayOpen(true);
  };

  const filtered = rows.filter((r) => !search || `${r.name} ${r.phone ?? ""} ${r.email ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  const totalOutstanding = rows.reduce((s, r) => s + Number(r.balance), 0);

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 md:p-8">
        <PageHeader
          title="Customers"
          description={`${rows.length} customer${rows.length === 1 ? "" : "s"} • Ksh ${totalOutstanding.toLocaleString(undefined, { minimumFractionDigits: 2 })} outstanding`}
          actions={
            <>
              <Button variant="outline" onClick={() => toCsv(rows as unknown as Record<string, unknown>[], "customers.csv")}>
                <Download className="mr-1.5 h-4 w-4" /> Export
              </Button>
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild><Button><Plus className="mr-1.5 h-4 w-4" /> New Customer</Button></DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>New Customer</DialogTitle></DialogHeader>
                  <div className="space-y-3">
                    <div><Label htmlFor="customer-name">Name *</Label><Input id="customer-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
                      <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
                    </div>
                    <div><Label>Address</Label><Textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
                    <div><Label>Credit limit (Ksh)</Label><Input type="number" min={0} step="0.01" value={form.credit_limit} onChange={(e) => setForm({ ...form, credit_limit: Number(e.target.value) })} /></div>
                    <div><Label>Notes</Label><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                    <Button disabled={save.isPending} onClick={() => save.mutate()}>Save</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </>
          }
        />

        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customers…" className="pl-9" />
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Name</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Email</th>
                <th className="px-4 py-3 text-right">Credit limit</th><th className="px-4 py-3 text-right">Balance</th><th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="p-10 text-center text-muted-foreground">
                  <Users className="mx-auto mb-2 h-8 w-8 opacity-40" />No customers yet.
                </td></tr>
              ) : filtered.map((c) => {
                const over = Number(c.balance) > Number(c.credit_limit) && Number(c.credit_limit) > 0;
                const hasBalance = Number(c.balance) > 0;
                return (
                  <tr key={c.id} className="hover:bg-muted/40">
                    <td className="px-4 py-3 font-medium">{c.name}</td>
                    <td className="px-4 py-3">{c.phone ?? "—"}</td>
                    <td className="px-4 py-3">{c.email ?? "—"}</td>
                    <td className="px-4 py-3 text-right">Ksh {Number(c.credit_limit).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                    <td className={`px-4 py-3 text-right font-semibold ${over ? "text-destructive" : ""}`}>
                      Ksh {Number(c.balance).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3">
                      {over ? <Badge variant="destructive">Over limit</Badge> :
                        <Badge variant={c.is_active ? "outline" : "secondary"}>{c.is_active ? "Active" : "Inactive"}</Badge>}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Button size="sm" variant="ghost" className="mr-1" onClick={() => { setStmt(c); setStmtOpen(true); }}>
                        <FileText className="mr-1.5 h-3.5 w-3.5" /> Statement
                      </Button>
                      <Button size="sm" variant="outline" disabled={!hasBalance} onClick={() => openPayment(c)}>
                        <Wallet className="mr-1.5 h-3.5 w-3.5" /> Payment
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <Dialog open={payOpen} onOpenChange={(v) => { setPayOpen(v); if (!v) setPayTarget(null); }}>
          <DialogContent>
            <DialogHeader><DialogTitle>Record payment{payTarget ? ` — ${payTarget.name}` : ""}</DialogTitle></DialogHeader>
            {payTarget && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Outstanding balance: <span className="font-semibold text-foreground">Ksh {Number(payTarget.balance).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </p>
                <div>
                  <Label>Amount paid now (Ksh) *</Label>
                  <Input type="number" min={0} max={Number(payTarget.balance)} step="0.01" value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Part payments are allowed. Remaining after this payment:{" "}
                    <span className="font-semibold text-foreground">Ksh {Math.max(0, Number(payTarget.balance) - (payForm.amount || 0)).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                  </p>
                </div>
                <div>
                  <Label>Method</Label>
                  <select value={payForm.method}
                    onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="mpesa">M-Pesa</option>
                    <option value="bank">Bank transfer</option>
                  </select>
                </div>
                <div>
                  <Label>Note</Label>
                  <Textarea rows={2} value={payForm.note} onChange={(e) => setPayForm({ ...payForm, note: e.target.value })} />
                </div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
              <Button disabled={recordPayment.isPending} onClick={() => recordPayment.mutate()}>Record payment</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <CustomerStatement customer={stmt} open={stmtOpen} onOpenChange={setStmtOpen} />
      </div>
    </AppShell>
  );
}
