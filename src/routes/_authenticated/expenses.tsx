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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Wallet, Plus, Download } from "lucide-react";
import { toast } from "sonner";
import { toCsv } from "@/lib/export";

export const Route = createFileRoute("/_authenticated/expenses")({
  head: () => ({ meta: [{ title: "Expenses — Stockwise ERP" }, { name: "description", content: "Track business expenses and vendor payments." }] }),
  component: Expenses,
});

type Row = { id: string; category: string; description: string | null; amount: number; paid_on: string; payment_method: string; vendor: string | null };
const CATS = ["Rent", "Utilities", "Salaries", "Transport", "Supplies", "Marketing", "Repairs", "Taxes", "Other"];

function Expenses() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ category: "Rent", description: "", amount: 0, paid_on: new Date().toISOString().slice(0, 10), payment_method: "cash", vendor: "" });

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["expenses"],
    queryFn: async () => {
      const { data, error } = await supabase.from("expenses").select("*").order("paid_on", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });

  const total = rows.reduce((s, r) => s + Number(r.amount), 0);
  const monthTotal = rows
    .filter((r) => new Date(r.paid_on).getMonth() === new Date().getMonth() && new Date(r.paid_on).getFullYear() === new Date().getFullYear())
    .reduce((s, r) => s + Number(r.amount), 0);

  const save = useMutation({
    mutationFn: async () => {
      if (!form.amount) throw new Error("Amount is required");
      const { data: u } = await supabase.auth.getUser();
      const { data: prof } = await supabase.from("profiles").select("shop_id").eq("id", u.user!.id).maybeSingle();
      const { error } = await supabase.from("expenses").insert({ ...form, shop_id: prof!.shop_id!, created_by: u.user!.id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Expense recorded");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 md:p-8">
        <PageHeader
          title="Expenses"
          description={`This month: Ksh ${monthTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })} • All-time: Ksh ${total.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
          actions={
            <>
              <Button variant="outline" onClick={() => toCsv(rows as unknown as Record<string, unknown>[], "expenses.csv")}>
                <Download className="mr-1.5 h-4 w-4" /> Export
              </Button>
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild><Button><Plus className="mr-1.5 h-4 w-4" /> New Expense</Button></DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>New Expense</DialogTitle></DialogHeader>
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <Label>Category</Label>
                        <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>{CATS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div><Label>Amount (Ksh)</Label><Input type="number" min={0} step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} /></div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div><Label>Paid on</Label><Input type="date" value={form.paid_on} onChange={(e) => setForm({ ...form, paid_on: e.target.value })} /></div>
                      <div>
                        <Label>Payment method</Label>
                        <Select value={form.payment_method} onValueChange={(v) => setForm({ ...form, payment_method: v })}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="cash">Cash</SelectItem><SelectItem value="card">Card</SelectItem>
                            <SelectItem value="mpesa">M-Pesa</SelectItem><SelectItem value="bank">Bank</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div><Label>Vendor / Payee</Label><Input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} /></div>
                    <div><Label>Description</Label><Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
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

        <div className="overflow-x-auto rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Date</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Vendor</th>
                <th className="px-4 py-3">Description</th><th className="px-4 py-3">Method</th><th className="px-4 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={6} className="p-10 text-center text-muted-foreground">
                  <Wallet className="mx-auto mb-2 h-8 w-8 opacity-40" />No expenses yet.
                </td></tr>
              ) : rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/40">
                  <td className="px-4 py-3 text-muted-foreground">{new Date(r.paid_on).toLocaleDateString()}</td>
                  <td className="px-4 py-3 font-medium">{r.category}</td>
                  <td className="px-4 py-3">{r.vendor ?? "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{r.description ?? "—"}</td>
                  <td className="px-4 py-3 capitalize">{r.payment_method}</td>
                  <td className="px-4 py-3 text-right font-semibold">Ksh {Number(r.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
