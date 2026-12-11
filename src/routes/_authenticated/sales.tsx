import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { CalendarDays, Loader2, Printer, Search, X } from "lucide-react";
import { toast } from "sonner";
import { ReceiptDialog } from "@/components/receipt-dialog";
import type { ReceiptData } from "@/lib/receipt";
import { fetchReceiptSettings, loadReceiptSettings } from "@/lib/receipt-settings";
import { DateTimePicker } from "@/components/date-time-picker";
import { printDailySalesReport } from "@/lib/daily-report";
import { EditCreditSale } from "@/components/edit-credit-sale";
import { usePermissions } from "@/hooks/use-permissions";
import { canEditCreditItems } from "@/lib/credit-sale";



export const Route = createFileRoute("/_authenticated/sales")({
  head: () => ({
    meta: [
      { title: "Sales — Stockwise POS" },
      { name: "description", content: "Every receipt from your shop, newest first." },
      { property: "og:title", content: "Sales — Stockwise POS" },
      { property: "og:description", content: "Sales receipts and admin-only credit item corrections." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Sales,
});

type SaleRow = {
  id: string;
  receipt_number: string;
  customer_name: string | null;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  payment_method: string;
  status: string;
  created_at: string;
  cashier_id: string | null;
  cashier: { full_name: string | null } | null;
};

function Sales() {
  const { role, can } = usePermissions();
  const canEditCredit = canEditCreditItems(role, can("credit-items-edit"));
  const [editCreditId, setEditCreditId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  // Daily report
  const [reportOpen, setReportOpen] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportDay, setReportDay] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [reportCashier, setReportCashier] = useState<string>("all");
  const [reportFrom, setReportFrom] = useState<string>("");
  const [reportTo, setReportTo] = useState<string>("");


  // Filters
  const [from, setFrom] = useState<string>(""); // datetime-local
  const [to, setTo] = useState<string>("");
  const [cashierId, setCashierId] = useState<string>("all");
  const [productId, setProductId] = useState<string>("all");
  const [method, setMethod] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);


  useEffect(() => {
    void (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: p } = await supabase.from("profiles").select("shop_id").eq("id", u.user.id).maybeSingle();
      if (p?.shop_id) { try { await fetchReceiptSettings(p.shop_id); } catch { /* ignore */ } }
    })();
  }, []);

  const { data: cashiers = [] } = useQuery({
    queryKey: ["sales-cashiers"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name").order("full_name");
      if (error) throw error;
      return (data ?? []) as { id: string; full_name: string | null }[];
    },
  });

  const { data: products = [] } = useQuery({
    queryKey: ["sales-products"],
    queryFn: async () => {
      const data = await fetchAllRows<{ id: string; name: string }>((from, to) =>
        supabase.from("products").select("id, name").order("name").range(from, to),
      );
      return data;
    },
  });

  const { data: sales = [], isLoading, error } = useQuery({
    queryKey: ["sales-all", from, to, cashierId, productId, method, debouncedSearch],
    queryFn: async () => {
      const term = debouncedSearch;
      // Product-name search resolves to matching sale ids first (product name lives on sale_items).
      let productMatchIds: string[] | null = null;
      if (term) {
        const { data: si, error: siErr } = await supabase
          .from("sale_items")
          .select("sale_id")
          .ilike("product_name", `%${term}%`)
          .limit(2000);
        if (siErr) throw siErr;
        productMatchIds = Array.from(new Set((si ?? []).map((r) => r.sale_id)));
      }

      const cols = "id, receipt_number, customer_name, subtotal, tax, discount, total, payment_method, status, created_at, cashier_id";
      const base = productId !== "all" ? `${cols}, sale_items!inner(product_id)` : cols;
      let q = supabase.from("sales").select(base).order("created_at", { ascending: false }).limit(1000);
      if (from) q = q.gte("created_at", new Date(from).toISOString());
      if (to) q = q.lte("created_at", new Date(to).toISOString());
      if (cashierId !== "all") q = q.eq("cashier_id", cashierId);
      if (method !== "all") q = q.eq("payment_method", method);
      if (productId !== "all") q = q.eq("sale_items.product_id", productId);
      if (term) {
        const escaped = term.replace(/[,()]/g, " ");
        const clauses = [`receipt_number.ilike.%${escaped}%`, `customer_name.ilike.%${escaped}%`];
        if (productMatchIds && productMatchIds.length) clauses.push(`id.in.(${productMatchIds.join(",")})`);
        q = q.or(clauses.join(","));
      }
      const { data, error } = await q.returns<Omit<SaleRow, "cashier">[]>();
      if (error) throw error;
      // dedupe (inner join can duplicate when multiple sale_items match)
      const seen = new Set<string>();
      const rows = (data ?? []).filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));


      const ids = Array.from(new Set(rows.map((r) => r.cashier_id).filter(Boolean))) as string[];
      const names = new Map<string, string | null>();
      if (ids.length) {
        const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", ids);
        for (const p of profs ?? []) names.set(p.id, p.full_name);
      }
      return rows.map((r) => ({
        ...r,
        cashier: r.cashier_id ? { full_name: names.get(r.cashier_id) ?? null } : null,
      })) as SaleRow[];
    },
  });


  const totals = useMemo(() => {
    let count = sales.length, total = 0;
    for (const s of sales) total += Number(s.total);
    return { count, total };
  }, [sales]);

  const clearFilters = () => {
    setFrom(""); setTo(""); setCashierId("all"); setProductId("all"); setMethod("all"); setSearch("");
  };

  const buildAndPrintReport = async (opts: {
    start: Date;
    end: Date;
    cashier: string;
    isRange: boolean;
    paymentMethod?: string;
  }) => {
    setReportBusy(true);
    try {
      const { start, end } = opts;

      let q = supabase
        .from("sales")
        .select("id, receipt_number, created_at, payment_method, subtotal, tax, discount, total, cashier_id")
        .gte("created_at", start.toISOString())
        .lte("created_at", end.toISOString())
        .order("created_at", { ascending: true })
        .limit(2000);
      if (opts.cashier !== "all") q = q.eq("cashier_id", opts.cashier);
      if (opts.paymentMethod && opts.paymentMethod !== "all") q = q.eq("payment_method", opts.paymentMethod);
      const { data: rows, error } = await q;
      if (error) throw error;
      const daySales = rows ?? [];

      // Cashier names
      const ids = Array.from(new Set(daySales.map((s) => s.cashier_id).filter(Boolean))) as string[];
      const names = new Map<string, string | null>();
      if (ids.length) {
        const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", ids);
        for (const p of profs ?? []) names.set(p.id, p.full_name);
      }

      // Items sold
      const saleIds = daySales.map((s) => s.id);
      const itemMap = new Map<string, { name: string; quantity: number; total: number }>();
      if (saleIds.length) {
        const { data: items, error: itemErr } = await supabase
          .from("sale_items")
          .select("product_name, quantity, subtotal, sale_id")
          .in("sale_id", saleIds);
        if (itemErr) throw itemErr;
        for (const it of items ?? []) {
          const cur = itemMap.get(it.product_name) ?? { name: it.product_name, quantity: 0, total: 0 };
          cur.quantity += Number(it.quantity);
          cur.total += Number(it.subtotal);
          itemMap.set(it.product_name, cur);
        }
      }

      const { data: u } = await supabase.auth.getUser();
      let shopName = (typeof window !== "undefined" ? localStorage.getItem("sw:shop:name") : null) ?? "Your Shop";
      if (u.user) {
        const { data: prof } = await supabase
          .from("profiles").select("shops:shop_id(name)").eq("id", u.user.id).maybeSingle();
        shopName = (prof as { shops?: { name?: string } | null } | null)?.shops?.name ?? shopName;
      }
      const settings = loadReceiptSettings();

      printDailySalesReport({
        day: start,
        end: opts.isRange ? end : undefined,
        title: opts.isRange ? "SALES REPORT" : undefined,
        shop_name: shopName,
        shop_phone: settings.shop_phone,
        shop_address: settings.shop_address,
        footer_note: opts.isRange ? "End of sales report" : "End of daily report",
        logo_data_url: settings.logo_data_url,
        cashier_label:
          opts.cashier === "all"
            ? "All cashiers"
            : cashiers.find((c) => c.id === opts.cashier)?.full_name || "Selected cashier",
        sales: daySales.map((s) => ({
          receipt_number: s.receipt_number,
          created_at: s.created_at,
          payment_method: s.payment_method,
          total: Number(s.total),
          subtotal: Number(s.subtotal),
          tax: Number(s.tax),
          discount: Number(s.discount),
          cashier_name: s.cashier_id ? names.get(s.cashier_id) ?? null : null,
        })),
        items: Array.from(itemMap.values()),
      });
      setReportOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not build the sales report");
    } finally {
      setReportBusy(false);
    }
  };

  const printDailyReport = () =>
    reportFrom || reportTo
      ? buildAndPrintReport({
          start: reportFrom ? new Date(reportFrom) : new Date(`${reportDay}T00:00:00`),
          end: reportTo ? new Date(reportTo) : new Date(`${reportDay}T23:59:59.999`),
          cashier: reportCashier,
          isRange: true,
        })
      : buildAndPrintReport({
          start: new Date(`${reportDay}T00:00:00`),
          end: new Date(`${reportDay}T23:59:59.999`),
          cashier: reportCashier,
          isRange: false,
        });

  /** Print exactly what the filters above the table currently show. */
  const printFilteredReport = () => {
    const start = from ? new Date(from) : sales.length ? new Date(sales[sales.length - 1]!.created_at) : new Date();
    const end = to ? new Date(to) : sales.length ? new Date(sales[0]!.created_at) : new Date();
    return buildAndPrintReport({
      start,
      end,
      cashier: cashierId,
      paymentMethod: method,
      isRange: true,
    });
  };



  const openReceipt = async (s: SaleRow) => {
    setLoadingId(s.id);
    try {
      const [{ data: items, error }, { data: shopRow }] = await Promise.all([
        supabase
          .from("sale_items")
          .select("product_name, quantity, unit_price, subtotal")
          .eq("sale_id", s.id),
        supabase.auth.getUser().then(async ({ data: u }) => {
          if (!u.user) return { data: null };
          return await supabase
            .from("profiles")
            .select("full_name, shops:shop_id(name)")
            .eq("id", u.user.id)
            .maybeSingle();
        }),
      ]);
      if (error) throw error;
      const shopName =
        (shopRow as { shops?: { name?: string } | null } | null)?.shops?.name ??
        (typeof window !== "undefined" ? localStorage.getItem("sw:shop:name") ?? "Your Shop" : "Your Shop");
      setReceipt({
        receipt_number: s.receipt_number,
        created_at: s.created_at,
        shop_name: shopName,
        ...loadReceiptSettings(),
        cashier_name: s.cashier?.full_name ?? shopRow?.full_name ?? undefined,
        customer_name: s.customer_name,
        payment_method: s.payment_method,
        items: (items ?? []).map((i) => ({
          name: i.product_name,
          quantity: Number(i.quantity),
          unit_price: Number(i.unit_price),
          subtotal: Number(i.subtotal),
        })),
        subtotal: Number(s.subtotal),
        tax: Number(s.tax),
        discount: Number(s.discount),
        total: Number(s.total),
        status: "synced",
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load receipt");
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Sales</h1>
            <p className="mt-1 text-muted-foreground">
              {totals.count} sale{totals.count === 1 ? "" : "s"} · Total Ksh {totals.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={printFilteredReport} disabled={reportBusy}>
              {reportBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Printer className="mr-2 h-4 w-4" />}
              Print sales report
            </Button>
            <Button variant="outline" onClick={() => setReportOpen(true)}>
              <CalendarDays className="mr-2 h-4 w-4" /> Choose dates
            </Button>
          </div>
        </div>


        <Card className="p-4">
          <div className="mb-3">
            <Label className="text-xs">Search</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Receipt number, product name, or customer name…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-5">

            <div>
              <Label className="text-xs">From</Label>
              <DateTimePicker value={from} onChange={setFrom} placeholder="Any start" defaultTime="00:00" />
            </div>
            <div>
              <Label className="text-xs">To</Label>
              <DateTimePicker value={to} onChange={setTo} placeholder="Any end" defaultTime="23:59" />
            </div>

            <div>
              <Label className="text-xs">Cashier</Label>
              <Select value={cashierId} onValueChange={setCashierId}>
                <SelectTrigger><SelectValue placeholder="All users" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All users</SelectItem>
                  {cashiers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.full_name || "Unnamed"}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Product</Label>
              <Select value={productId} onValueChange={setProductId}>
                <SelectTrigger><SelectValue placeholder="All products" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All products</SelectItem>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Payment method</Label>
              <Select value={method} onValueChange={setMethod}>
                <SelectTrigger><SelectValue placeholder="All methods" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All methods</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="mpesa">M-Pesa</SelectItem>
                  <SelectItem value="mobile">Mobile</SelectItem>
                  <SelectItem value="bank">Bank</SelectItem>
                  <SelectItem value="credit">Credit</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="mr-1 h-3.5 w-3.5" /> Clear filters
            </Button>
          </div>
        </Card>

        <div className="overflow-x-auto rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Receipt</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Cashier</th>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : error ? (
                <tr><td colSpan={7} className="p-8 text-center text-destructive">Could not load sales: {error instanceof Error ? error.message : "Unknown error"}</td></tr>
              ) : sales.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">No sales match your filters.</td></tr>

              ) : (
                sales.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/40">
                    <td className="px-4 py-3 font-mono text-xs">{s.receipt_number}</td>
                    <td className="px-4 py-3">{s.customer_name || <span className="text-muted-foreground">Walk-in</span>}</td>
                    <td className="px-4 py-3">{s.cashier?.full_name || <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-4 py-3 text-muted-foreground">{new Date(s.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3"><Badge variant="outline" className="capitalize">{s.payment_method}</Badge></td>
                    <td className="px-4 py-3 text-right font-semibold">Ksh {Number(s.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => openReceipt(s)} disabled={loadingId === s.id}>
                        {loadingId === s.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Printer className="mr-1 h-3.5 w-3.5" />}
                        Receipt
                      </Button>
                      {canEditCredit && s.payment_method === "credit" && s.status === "completed" && (
                        <Button size="sm" variant="outline" className="ml-2" onClick={() => { setReceipt(null); setEditCreditId(s.id); }}>Edit credit items</Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      <ReceiptDialog data={receipt} open={!!receipt} onOpenChange={(v) => !v && setReceipt(null)} />
      {editCreditId && <EditCreditSale key={editCreditId} saleId={editCreditId} onClose={() => setEditCreditId(null)} />}

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Print sales report</DialogTitle>
            <DialogDescription>
              Pick a whole day, or set an exact start and end time. The report lists products sold and prints on your 80mm thermal printer.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Day</Label>
              <Input
                type="date"
                value={reportDay}
                onChange={(e) => { setReportDay(e.target.value); setReportFrom(""); setReportTo(""); }}
                disabled={!!(reportFrom || reportTo)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs">From (date &amp; time)</Label>
                <DateTimePicker value={reportFrom} onChange={setReportFrom} defaultTime="00:00" placeholder="Start" />
              </div>
              <div>
                <Label className="text-xs">To (date &amp; time)</Label>
                <DateTimePicker value={reportTo} onChange={setReportTo} defaultTime="23:59" placeholder="End" />
              </div>
            </div>
            {(reportFrom || reportTo) && (
              <Button variant="ghost" size="sm" onClick={() => { setReportFrom(""); setReportTo(""); }}>
                <X className="mr-1 h-3.5 w-3.5" /> Use the single day instead
              </Button>
            )}
            <div>
              <Label className="text-xs">Cashier</Label>
              <Select value={reportCashier} onValueChange={setReportCashier}>
                <SelectTrigger><SelectValue placeholder="All cashiers" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All cashiers</SelectItem>
                  {cashiers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.full_name || "Unnamed"}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReportOpen(false)}>Cancel</Button>
            <Button onClick={printDailyReport} disabled={reportBusy || !reportDay}>
              {reportBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Printer className="mr-2 h-4 w-4" />}
              Print report
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </AppShell>
  );
}
