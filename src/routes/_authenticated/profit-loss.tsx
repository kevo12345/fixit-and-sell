import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { TrendingUp, Download } from "lucide-react";
import { toCsv } from "@/lib/export";

export const Route = createFileRoute("/_authenticated/profit-loss")({
  head: () => ({ meta: [{ title: "Profit & Loss — Stockwise ERP" }, { name: "description", content: "Income statement showing revenue, cost of goods sold, and expenses." }] }),
  component: PL,
});

type Row = { account_id: string; code: string; name: string; type: string; debit: number; credit: number; balance: number };

function PL() {
  const [from, setFrom] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["pl", from, to],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("account_balances", { _from: from, _to: to });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const revenue = rows.filter(r => r.type === "revenue");
  const expenses = rows.filter(r => r.type === "expense");
  const totalRev = revenue.reduce((s, r) => s + Number(r.balance), 0);
  const totalExp = expenses.reduce((s, r) => s + Number(r.balance), 0);
  const net = totalRev - totalExp;
  const fmt = (n: number) => `KSh ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const section = (title: string, items: Row[], total: number) => (
    <div className="rounded-lg border">
      <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2 text-sm font-semibold uppercase tracking-wide">{title}<span>{fmt(total)}</span></div>
      <div className="divide-y">
        {items.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No activity.</p> : items.map(r => (
          <div key={r.account_id} className="flex items-center justify-between px-4 py-2 text-sm">
            <span><span className="font-mono text-muted-foreground mr-2">{r.code}</span>{r.name}</span>
            <span>{fmt(Number(r.balance))}</span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <AppShell>
      <PageHeader icon={TrendingUp} title="Profit & Loss" description="Income statement for the selected period.">
        <Button variant="outline" onClick={() => toCsv([...revenue, ...expenses].map(r => ({ code: r.code, name: r.name, type: r.type, balance: r.balance })), "profit-loss.csv")}>
          <Download className="mr-2 h-4 w-4" />Export
        </Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-3">
        <div><label className="text-xs text-muted-foreground">From</label><Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div><label className="text-xs text-muted-foreground">To</label><Input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
      </div>
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <div className="space-y-4">
          {section("Revenue", revenue, totalRev)}
          {section("Expenses", expenses, totalExp)}
          <div className={`rounded-lg border-2 px-4 py-3 text-lg font-semibold flex items-center justify-between ${net >= 0 ? "border-emerald-500/40 bg-emerald-500/5" : "border-destructive/40 bg-destructive/5"}`}>
            <span>Net {net >= 0 ? "Profit" : "Loss"}</span>
            <span>{fmt(net)}</span>
          </div>
        </div>
      )}
    </AppShell>
  );
}
