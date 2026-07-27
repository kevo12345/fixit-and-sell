import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Scale, Download } from "lucide-react";
import { toCsv } from "@/lib/export";

export const Route = createFileRoute("/_authenticated/balance-sheet")({
  head: () => ({ meta: [{ title: "Balance Sheet — Stockwise ERP" }, { name: "description", content: "Assets, liabilities, and equity as of a date." }] }),
  component: BS,
});

type Row = { account_id: string; code: string; name: string; type: string; balance: number };

function BS() {
  const [asOf, setAsOf] = useState(new Date().toISOString().slice(0, 10));

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["bs", asOf],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("account_balances", { _from: null as unknown as string, _to: asOf });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const assets = rows.filter(r => r.type === "asset");
  const liab = rows.filter(r => r.type === "liability");
  const equity = rows.filter(r => r.type === "equity");
  const revenue = rows.filter(r => r.type === "revenue").reduce((s, r) => s + Number(r.balance), 0);
  const expense = rows.filter(r => r.type === "expense").reduce((s, r) => s + Number(r.balance), 0);
  const retained = revenue - expense;

  const totalAssets = assets.reduce((s, r) => s + Number(r.balance), 0);
  const totalLiab = liab.reduce((s, r) => s + Number(r.balance), 0);
  const totalEquity = equity.reduce((s, r) => s + Number(r.balance), 0) + retained;
  const fmt = (n: number) => `KSh ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const section = (title: string, items: { code: string; name: string; balance: number }[], total: number) => (
    <div className="rounded-lg border">
      <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2 text-sm font-semibold uppercase tracking-wide">{title}<span>{fmt(total)}</span></div>
      <div className="divide-y">
        {items.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No balances.</p> : items.map(r => (
          <div key={r.code} className="flex items-center justify-between px-4 py-2 text-sm">
            <span><span className="font-mono text-muted-foreground mr-2">{r.code}</span>{r.name}</span>
            <span>{fmt(Number(r.balance))}</span>
          </div>
        ))}
      </div>
    </div>
  );

  const equityRows = [...equity.map(e => ({ code: e.code, name: e.name, balance: Number(e.balance) })), { code: "—", name: "Retained Earnings (period)", balance: retained }];

  return (
    <AppShell>
      <PageHeader icon={Scale} title="Balance Sheet" description="Financial position snapshot.">
        <Button variant="outline" onClick={() => toCsv(rows.map(r => ({ code: r.code, name: r.name, type: r.type, balance: r.balance })), "balance-sheet.csv")}>
          <Download className="mr-2 h-4 w-4" />Export
        </Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-3">
        <div><label className="text-xs text-muted-foreground">As of</label><Input type="date" value={asOf} onChange={e => setAsOf(e.target.value)} /></div>
      </div>
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-4">
            {section("Assets", assets.map(a => ({ code: a.code, name: a.name, balance: Number(a.balance) })), totalAssets)}
          </div>
          <div className="space-y-4">
            {section("Liabilities", liab.map(l => ({ code: l.code, name: l.name, balance: Number(l.balance) })), totalLiab)}
            {section("Equity", equityRows, totalEquity)}
            <div className={`rounded-lg border-2 px-4 py-3 text-sm font-semibold flex items-center justify-between ${Math.abs(totalAssets - (totalLiab + totalEquity)) < 0.01 ? "border-emerald-500/40 bg-emerald-500/5" : "border-amber-500/40 bg-amber-500/5"}`}>
              <span>Assets = Liabilities + Equity</span>
              <span>{fmt(totalLiab + totalEquity)}</span>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
