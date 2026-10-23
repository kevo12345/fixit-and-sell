import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { TrendingUp, Download } from "lucide-react";
import { toCsv } from "@/lib/export";

export const Route = createFileRoute("/_authenticated/profit-loss")({
  head: () => ({ meta: [{ title: "Profit & Loss — Stockwise ERP" }, { name: "description", content: "Profit from sales: selling price minus buying price, less expenses." }] }),
  component: PL,
});

type ItemRow = { product_id: string | null; product_name: string; qty: number; revenue: number; cost: number };

const pad = (n: number) => String(n).padStart(2, "0");
const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

function PL() {
  const now = new Date();
  const [from, setFrom] = useState(localInput(new Date(now.getFullYear(), now.getMonth(), 1, 0, 0)));
  const [to, setTo] = useState(localInput(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59)));
  const [q, setQ] = useState("");

  const fromIso = new Date(from).toISOString();
  const toIso = new Date(new Date(to).getTime() + 60_000).toISOString();

  const { data, isLoading } = useQuery({
    queryKey: ["pl-sales", fromIso, toIso],
    queryFn: async () => {
      const items = await fetchAllRows<ItemRow>((a, b) =>
        supabase.rpc("sales_profit_report", { _from: fromIso, _to: toIso }).range(a, b) as any);
      const sales = await fetchAllRows<{ discount: number; tax: number }>((a, b) =>
        supabase.from("sales").select("discount, tax").eq("status", "completed").gte("created_at", fromIso).lt("created_at", toIso).range(a, b) as any);
      const expenses = await fetchAllRows<{ amount: number; category: string }>((a, b) =>
        supabase.from("expenses").select("amount, category").gte("paid_on", from.slice(0, 10)).lte("paid_on", to.slice(0, 10)).range(a, b) as any);
      return { items: (items ?? []) as ItemRow[], sales, expenses };
    },
  });

  const items = data?.items ?? [];
  const revenue = items.reduce((s, r) => s + Number(r.revenue), 0);
  const cogs = items.reduce((s, r) => s + Number(r.cost), 0);
  const discounts = (data?.sales ?? []).reduce((s, r) => s + Number(r.discount || 0), 0);
  const netSales = revenue - discounts;
  const gross = netSales - cogs;
  const expByCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of data?.expenses ?? []) m.set(e.category || "Other", (m.get(e.category || "Other") ?? 0) + Number(e.amount));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);
  const totalExp = expByCat.reduce((s, [, v]) => s + v, 0);
  const net = gross - totalExp;
  const fmt = (n: number) => `KSh ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
  const shown = items.filter(r => r.product_name?.toLowerCase().includes(q.toLowerCase()));

  const Card = ({ label, value, sub, tone }: { label: string; value: number; sub?: string; tone?: "good" | "bad" }) => (
    <div className={`rounded-lg border p-3 ${tone === "good" ? "border-emerald-500/40 bg-emerald-500/5" : tone === "bad" ? "border-destructive/40 bg-destructive/5" : ""}`}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{fmt(value)}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );

  return (
    <AppShell>
      <PageHeader icon={TrendingUp} title="Profit & Loss" description="Profit from what was sold: selling price minus buying price, less expenses.">
        <Button variant="outline" onClick={() => toCsv(items.map(r => ({ item: r.product_name, qty_sold: r.qty, sales: r.revenue, buying_cost: r.cost, profit: Number(r.revenue) - Number(r.cost) })), "profit-by-item.csv")}>
          <Download className="mr-2 h-4 w-4" />Export
        </Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-3">
        <div><label className="text-xs text-muted-foreground">From</label><Input type="datetime-local" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div><label className="text-xs text-muted-foreground">To</label><Input type="datetime-local" value={to} onChange={e => setTo(e.target.value)} /></div>
      </div>
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card label="Sales (selling price)" value={netSales} sub={discounts ? `after ${fmt(discounts)} discounts` : undefined} />
            <Card label="Buying cost of items sold" value={cogs} />
            <Card label="Gross profit" value={gross} sub={`Margin ${pct(gross, netSales)}`} tone={gross >= 0 ? "good" : "bad"} />
            <Card label="Expenses" value={totalExp} />
            <Card label={`Net ${net >= 0 ? "profit" : "loss"}`} value={net} tone={net >= 0 ? "good" : "bad"} />
          </div>

          <div className="rounded-lg border">
            <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2 text-sm font-semibold uppercase tracking-wide">Expenses<span>{fmt(totalExp)}</span></div>
            {expByCat.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No expenses.</p> : expByCat.map(([c, v]) => (
              <div key={c} className="flex justify-between border-b px-4 py-2 text-sm last:border-0"><span>{c}</span><span>{fmt(v)}</span></div>
            ))}
          </div>

          <div className="rounded-lg border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2">
              <span className="text-sm font-semibold uppercase tracking-wide">Profit by item ({items.length})</span>
              <Input className="h-8 w-56" placeholder="Search item…" value={q} onChange={e => setQ(e.target.value)} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground"><tr className="border-b">
                  <th className="px-4 py-2 text-left">Item</th><th className="px-2 py-2 text-right">Qty</th><th className="px-2 py-2 text-right">Sales</th><th className="px-2 py-2 text-right">Buying cost</th><th className="px-4 py-2 text-right">Profit</th>
                </tr></thead>
                <tbody>
                  {shown.length === 0 ? <tr><td colSpan={5} className="p-4 text-muted-foreground">No sales in this period.</td></tr> : shown.map(r => {
                    const p = Number(r.revenue) - Number(r.cost);
                    return (
                      <tr key={r.product_id ?? r.product_name} className="border-b last:border-0">
                        <td className="px-4 py-2">{r.product_name}</td>
                        <td className="px-2 py-2 text-right">{Number(r.qty).toLocaleString()}</td>
                        <td className="px-2 py-2 text-right">{fmt(Number(r.revenue))}</td>
                        <td className="px-2 py-2 text-right">{fmt(Number(r.cost))}</td>
                        <td className={`px-4 py-2 text-right font-medium ${p < 0 ? "text-destructive" : ""}`}>{fmt(p)} <span className="text-xs text-muted-foreground">{pct(p, Number(r.revenue))}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
