import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Package, Receipt, TrendingUp, AlertTriangle, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Stockwise POS" },
      { name: "description", content: "Sales, stock and shop performance at a glance." },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const [{ count: productCount }, { data: todaySales }, { count: lowStock }, { data: recentSales }] = await Promise.all([
        supabase.from("products").select("*", { count: "exact", head: true }),
        supabase.from("sales").select("total").gte("created_at", today.toISOString()),
        supabase.from("products").select("*", { count: "exact", head: true }).lt("stock", 10),
        supabase.from("sales").select("id, receipt_number, total, payment_method, created_at, customer_name").order("created_at", { ascending: false }).limit(6),
      ]);
      const revenueToday = (todaySales ?? []).reduce((s, r) => s + Number(r.total), 0);
      return {
        products: productCount ?? 0,
        salesToday: (todaySales ?? []).length,
        revenueToday,
        lowStock: lowStock ?? 0,
        recentSales: recentSales ?? [],
      };
    },
  });

  const cards = [
    { label: "Today's revenue", value: `Ksh ${(stats?.revenueToday ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`, icon: TrendingUp, tint: "text-success" },
    { label: "Sales today", value: stats?.salesToday ?? 0, icon: Receipt, tint: "text-primary" },
    { label: "Products", value: stats?.products ?? 0, icon: Package, tint: "text-foreground" },
    { label: "Low stock items", value: stats?.lowStock ?? 0, icon: AlertTriangle, tint: "text-warning" },
  ];

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-8 p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Welcome back</h1>
            <p className="mt-1 text-muted-foreground">Here's what's happening in your shop today.</p>
          </div>
          <Button asChild size="lg">
            <Link to="/pos"><ShoppingCart className="mr-2 h-4 w-4" /> Open POS</Link>
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((c) => (
            <div key={c.label} className="rounded-xl border bg-card p-5" style={{ boxShadow: "var(--shadow-card)" }}>
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">{c.label}</p>
                <c.icon className={`h-5 w-5 ${c.tint}`} />
              </div>
              <p className="mt-2 text-2xl font-bold">{c.value}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <div className="flex items-center justify-between border-b p-5">
            <h2 className="font-semibold">Recent sales</h2>
            <Button variant="ghost" size="sm" asChild><Link to="/sales">View all</Link></Button>
          </div>
          <div className="divide-y">
            {(stats?.recentSales ?? []).length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">No sales yet — head to the POS to ring up your first one.</p>
            ) : (
              stats?.recentSales.map((s) => (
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
