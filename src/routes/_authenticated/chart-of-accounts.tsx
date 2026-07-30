import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BookOpen, Plus } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/chart-of-accounts")({
  head: () => ({ meta: [{ title: "Chart of Accounts — Stockwise ERP" }, { name: "description", content: "Manage your accounting chart of accounts." }] }),
  component: ChartOfAccounts,
});

type Account = { id: string; code: string; name: string; type: string; subtype: string | null; is_system: boolean; is_active: boolean };
const TYPES = ["asset", "liability", "equity", "revenue", "expense"] as const;

function ChartOfAccounts() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ code: "", name: "", type: "expense", subtype: "" });

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("accounts").select("*").order("code");
      if (error) throw error;
      return data as Account[];
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      const { data: prof } = await supabase.from("profiles").select("shop_id").maybeSingle();
      if (!prof?.shop_id) throw new Error("No shop");
      const { error } = await supabase.from("accounts").insert({ ...form, shop_id: prof.shop_id, subtype: form.subtype || null });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Account created"); setOpen(false); setForm({ code: "", name: "", type: "expense", subtype: "" }); qc.invalidateQueries({ queryKey: ["accounts"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const grouped = TYPES.map(t => ({ type: t, items: rows.filter(r => r.type === t) }));

  return (
    <AppShell>
      <PageHeader icon={BookOpen} title="Chart of Accounts" description="Standard accounting structure for your shop.">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />New account</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New account</DialogTitle></DialogHeader>
            <div className="grid gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div><Label>Code</Label><Input value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="6100" /></div>
                <div><Label>Type</Label>
                  <Select value={form.type} onValueChange={v => setForm({ ...form, type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div><Label>Name</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
              <div><Label>Subtype (optional)</Label><Input value={form.subtype} onChange={e => setForm({ ...form, subtype: e.target.value })} /></div>
            </div>
            <DialogFooter><Button onClick={() => create.mutate()} disabled={!form.code || !form.name || create.isPending}>Save</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </PageHeader>

      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <div className="space-y-6">
          {grouped.map(g => (
            <div key={g.type} className="rounded-lg border">
              <div className="border-b bg-muted/40 px-4 py-2 text-sm font-semibold uppercase tracking-wide">{g.type}</div>
              <div className="divide-y">
                {g.items.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No accounts.</p> : g.items.map(a => (
                  <div key={a.id} className="flex items-center justify-between px-4 py-2 text-sm">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-muted-foreground">{a.code}</span>
                      <span className="font-medium">{a.name}</span>
                      {a.subtype && <span className="text-xs text-muted-foreground">({a.subtype})</span>}
                    </div>
                    {a.is_system && <Badge variant="secondary">System</Badge>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
