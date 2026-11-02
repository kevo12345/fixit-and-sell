import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { AppShell } from "@/components/app-shell";
import {
  ShoppingCart, Store, DollarSign, CreditCard, Truck, Package, ShoppingBag, Archive,
  Ban, Wallet, BarChart3, Undo2, RefreshCw, CheckCircle2, Repeat, Clock, Hash, Boxes,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Stockwise POS" },
      { name: "description", content: "Sales, purchases, expenses and returns at a glance." },
    ],
  }),
  component: Dashboard,
});

const KES = (n: number) => `Ksh ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

function startOf(period: "day" | "week" | "month" | "year") {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (period === "week") { const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); } // Mon start
  else if (period === "month") { d.setDate(1); }
  else if (period === "year") { d.setMonth(0, 1); }
  return d;
}

function Dashboard() {
  const { data } = useQuery({
    queryKey: ["dashboard-kpis"],
    queryFn: async () => {
      const day = startOf("day").toISOString();
      const week = startOf("week").toISOString();
      const month = startOf("month").toISOString();
      const year = startOf("year").toISOString();

      const [salesData, purchData, expData] = await Promise.all([
        fetchAllRows<{ total: number; created_at: string }>((a, b) =>
          supabase.from("sales").select("total, created_at").gte("created_at", year).eq("status", "completed").order("created_at").range(a, b) as any),
        fetchAllRows<{ total: number; received_at: string }>((a, b) =>
          supabase.from("purchase_orders").select("total, received_at").gte("received_at", year).eq("status", "received").order("received_at").range(a, b) as any),
        fetchAllRows<{ amount: number; paid_on: string }>((a, b) =>
          supabase.from("expenses").select("amount, paid_on").gte("paid_on", year.slice(0, 10)).order("paid_on").range(a, b) as any),
      ]);
      const sales = { data: salesData }, purchases = { data: purchData }, expenses = { data: expData };

      const sumBetween = <T,>(rows: T[] | null | undefined, dateKey: keyof T, amtKey: keyof T, from: string) =>
        (rows ?? []).reduce((s, r) => {
          const d = String(r[dateKey] ?? "");
          return d >= from ? s + Number(r[amtKey] ?? 0) : s;
        }, 0);
      const countBetween = <T,>(rows: T[] | null | undefined, dateKey: keyof T, from: string) =>
        (rows ?? []).reduce((s, r) => (String(r[dateKey] ?? "") >= from ? s + 1 : s), 0);

      const salesRows = sales.data ?? [];
      const purchRows = purchases.data ?? [];
      const expRows = expenses.data ?? [];

      const salesToday = sumBetween(salesRows, "created_at", "total", day);
      const salesCountToday = countBetween(salesRows, "created_at", day);
      const purchToday = sumBetween(purchRows, "received_at", "total", day);
      const purchCountToday = countBetween(purchRows, "received_at", day);
      const hour = new Date().getHours() + new Date().getMinutes() / 60;
      const avgHourly = hour > 0 ? salesToday / hour : 0;

      const recent = await supabase.from("sales")
        .select("id, receipt_number, total, payment_method, created_at, customer_name")
        .order("created_at", { ascending: false }).limit(6);

      return {
        salesToday, salesWeek: sumBetween(salesRows, "created_at", "total", week),
        salesMonth: sumBetween(salesRows, "created_at", "total", month),
        salesYear: sumBetween(salesRows, "created_at", "total", year),
        purchToday, purchWeek: sumBetween(purchRows, "received_at", "total", week),
        purchMonth: sumBetween(purchRows, "received_at", "total", month),
        purchYear: sumBetween(purchRows, "received_at", "total", year),
        expToday: sumBetween(expRows, "paid_on", "amount", day.slice(0, 10)),
        expWeek: sumBetween(expRows, "paid_on", "amount", week.slice(0, 10)),
        expMonth: sumBetween(expRows, "paid_on", "amount", month.slice(0, 10)),
        expYear: sumBetween(expRows, "paid_on", "amount", year.slice(0, 10)),
        avgHourly, salesCountToday, purchCountToday,
        recent: recent.data ?? [],
      };
    },
  });

  type Kpi = { label: string; value: string; icon: typeof ShoppingCart; tint: string };
  const rows: Kpi[][] = [
    [
      { label: "Sales Today", value: KES(data?.salesToday ?? 0), icon: ShoppingCart, tint: "bg-rose-100 text-rose-600" },
      { label: "Sales This Week", value: KES(data?.salesWeek ?? 0), icon: Store, tint: "bg-emerald-100 text-emerald-600" },
      { label: "Sale This Month", value: KES(data?.salesMonth ?? 0), icon: DollarSign, tint: "bg-amber-100 text-amber-600" },
      { label: "Sale This Year", value: KES(data?.salesYear ?? 0), icon: CreditCard, tint: "bg-sky-100 text-sky-600" },
    ],
    [
      { label: "Purchase Today", value: KES(data?.purchToday ?? 0), icon: ShoppingBag, tint: "bg-rose-100 text-rose-600" },
      { label: "Purchase This Week", value: KES(data?.purchWeek ?? 0), icon: Truck, tint: "bg-emerald-100 text-emerald-600" },
      { label: "Purchase This Month", value: KES(data?.purchMonth ?? 0), icon: Package, tint: "bg-amber-100 text-amber-600" },
      { label: "Purchase This Year", value: KES(data?.purchYear ?? 0), icon: Archive, tint: "bg-sky-100 text-sky-600" },
    ],
    [
      { label: "Expense Today", value: KES(data?.expToday ?? 0), icon: Ban, tint: "bg-rose-100 text-rose-600" },
      { label: "Expense This Week", value: KES(data?.expWeek ?? 0), icon: Wallet, tint: "bg-emerald-100 text-emerald-600" },
      { label: "Expense This Month", value: KES(data?.expMonth ?? 0), icon: BarChart3, tint: "bg-amber-100 text-amber-600" },
      { label: "Expense This Year", value: KES(data?.expYear ?? 0), icon: CreditCard, tint: "bg-sky-100 text-sky-600" },
    ],
    [
      { label: "Returns Today", value: KES(0), icon: Undo2, tint: "bg-rose-100 text-rose-600" },
      { label: "Returns This Week", value: KES(0), icon: RefreshCw, tint: "bg-emerald-100 text-emerald-600" },
      { label: "Returns This Month", value: KES(0), icon: CheckCircle2, tint: "bg-amber-100 text-amber-600" },
      { label: "Returns This Year", value: KES(0), icon: Repeat, tint: "bg-sky-100 text-sky-600" },
    ],
  ];

  const highlights = [
    { label: "Average Hourly Sales (Today)", value: KES(data?.avgHourly ?? 0), icon: Clock, className: "bg-orange-400 text-white" },
    { label: "Sales Count (Today)", value: String(data?.salesCountToday ?? 0), icon: Hash, className: "bg-cyan-400 text-white" },
    { label: "Purchases Count (Today)", value: String(data?.purchCountToday ?? 0), icon: Boxes, className: "bg-slate-800 text-white" },
  ];

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
            <p className="mt-1 text-muted-foreground">Sales, purchases, expenses & returns at a glance.</p>
          </div>
          <Button asChild size="lg">
            <Link to="/pos"><ShoppingCart className="mr-2 h-4 w-4" /> Open POS</Link>
          </Button>
        </div>

        <div className="space-y-4">
          {rows.map((row, i) => (
            <div key={i} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {row.map((c) => (
                <div key={c.label} className="rounded-xl border bg-card p-4" style={{ boxShadow: "var(--shadow-card)" }}>
                  <div className="flex items-center gap-3">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-full ${c.tint}`}>
                      <c.icon className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-lg font-bold leading-tight">{c.value}</p>
                      <p className="text-xs text-muted-foreground">{c.label}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {highlights.map((h) => (
            <div key={h.label} className={`rounded-xl p-5 ${h.className}`} style={{ boxShadow: "var(--shadow-card)" }}>
              <div className="flex items-center justify-between">
                <h.icon className="h-6 w-6 opacity-90" />
                <p className="text-2xl font-bold">{h.value}</p>
              </div>
              <p className="mt-2 text-sm font-medium opacity-95">{h.label}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <div className="flex items-center justify-between border-b p-5">
            <h2 className="font-semibold">Recent sales</h2>
            <Button variant="ghost" size="sm" asChild><Link to="/sales">View all</Link></Button>
          </div>
          <div className="divide-y">
            {(data?.recent ?? []).length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">No sales yet — head to the POS to ring up your first one.</p>
            ) : (
              data!.recent.map((s) => (
                <div key={s.id} className="flex items-center justify-between p-4">
                  <div>
                    <p className="font-medium">{s.receipt_number}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.customer_name || "Walk-in"} · {new Date(s.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">Ksh {Number(s.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
                    <p className="text-xs capitalize text-muted-foreground">{s.payment_method}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
