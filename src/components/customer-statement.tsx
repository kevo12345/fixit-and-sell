import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { loadReceiptSettings } from "@/lib/receipt-settings";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";

type Cust = { id: string; name: string; phone: string | null; balance: number; credit_limit: number };
type Line = { date: string; ref: string; detail: string; credit: number; paid: number; balance: number };

const money = (n: number) => `Ksh ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function CustomerStatement({ customer, open, onOpenChange }: { customer: Cust | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ["statement", customer?.id],
    enabled: !!customer && open,
    queryFn: async () => {
      const id = customer!.id;
      const [sales, pays, shop] = await Promise.all([
        fetchAllRows<{ id: string; receipt_number: string; total: number; created_at: string; sale_items: { product_name: string; quantity: number }[] }>((a, b) =>
          supabase.from("sales").select("id, receipt_number, total, created_at, sale_items(product_name, quantity)")
            .eq("customer_id", id).eq("payment_method", "credit").eq("status", "completed").order("created_at").range(a, b) as any),
        fetchAllRows<{ id: string; amount: number; method: string; note: string | null; created_at: string }>((a, b) =>
          supabase.from("customer_payments").select("id, amount, method, note, created_at").eq("customer_id", id).order("created_at").range(a, b) as any),
        supabase.from("shops").select("name").limit(1).maybeSingle(),
      ]);
      const events = [
        ...sales.map((s) => ({ date: s.created_at, ref: s.receipt_number, detail: s.sale_items.map((i) => `${i.product_name} ×${Number(i.quantity)}`).join(", "), credit: Number(s.total), paid: 0 })),
        ...pays.map((p) => ({ date: p.created_at, ref: "Payment", detail: `${p.method.toUpperCase()}${p.note ? ` — ${p.note}` : ""}`, credit: 0, paid: Number(p.amount) })),
      ].sort((a, b) => a.date.localeCompare(b.date));
      let bal = 0;
      const lines: Line[] = events.map((e) => { bal = Math.max(0, bal + e.credit - e.paid); return { ...e, balance: bal }; });
      return { lines, shopName: shop.data?.name ?? "" };
    },
  });

  if (!customer) return null;
  const lines = data?.lines ?? [];
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  const totalPaid = lines.reduce((s, l) => s + l.paid, 0);
  const balance = Number(customer.balance);

  const print = () => {
    const rs = loadReceiptSettings();
    const rows = lines.map((l) => `<tr><td>${new Date(l.date).toLocaleDateString()}</td><td>${esc(l.ref)}</td><td>${esc(l.detail)}</td><td class=r>${l.credit ? money(l.credit) : ""}</td><td class=r>${l.paid ? money(l.paid) : ""}</td><td class=r>${money(l.balance)}</td></tr>`).join("");
    const w = window.open("", `statement_${Date.now()}`, "width=900,height=700");
    if (!w) return;
    w.document.write(`<html><head><title>Statement - ${esc(customer.name)}</title><style>
      body{font-family:Arial,sans-serif;font-size:12px;color:#111;margin:24px}h1{font-size:18px;margin:0}
      table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #ccc;padding:5px;text-align:left;vertical-align:top}
      th{background:#f2f2f2}.r{text-align:right;white-space:nowrap}.sum{margin-top:12px;width:320px;margin-left:auto}.sum td{border:none;padding:3px}
      .b{font-weight:bold;font-size:14px}</style></head><body>
      ${rs.logo_data_url ? `<img src="${rs.logo_data_url}" style="max-height:60px"/>` : ""}
      <h1>${esc(data?.shopName ?? "")}</h1><div>${esc(rs.shop_address || "")} ${rs.shop_phone ? "· Tel " + esc(rs.shop_phone) : ""}</div>
      <h2 style="font-size:15px;margin-top:16px">CUSTOMER STATEMENT</h2>
      <div><b>Customer:</b> ${esc(customer.name)}${customer.phone ? " · " + esc(customer.phone) : ""}</div>
      <div><b>Date printed:</b> ${new Date().toLocaleString()}</div>
      <table><thead><tr><th>Date</th><th>Ref</th><th>Details</th><th class=r>Credit taken</th><th class=r>Paid</th><th class=r>Balance</th></tr></thead><tbody>${rows || "<tr><td colspan=6>No credit activity.</td></tr>"}</tbody></table>
      <table class=sum><tr><td>Total credit taken</td><td class=r>${money(totalCredit)}</td></tr><tr><td>Total paid</td><td class=r>${money(totalPaid)}</td></tr>
      <tr class=b><td>Balance owed</td><td class=r>${money(balance)}</td></tr></table>
      <script>window.onload=()=>{window.print();setTimeout(()=>window.close(),500)}</script></body></html>`);
    w.document.close();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Statement — {customer.name}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <div className="rounded-lg border p-2"><p className="text-xs text-muted-foreground">Credit taken</p><p className="font-semibold">{money(totalCredit)}</p></div>
          <div className="rounded-lg border p-2"><p className="text-xs text-muted-foreground">Paid</p><p className="font-semibold">{money(totalPaid)}</p></div>
          <div className="rounded-lg border p-2"><p className="text-xs text-muted-foreground">Balance owed</p><p className="font-semibold text-destructive">{money(balance)}</p></div>
        </div>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-muted text-left text-xs text-muted-foreground"><tr>
              <th className="px-3 py-2">Date</th><th className="px-3 py-2">Ref</th><th className="px-3 py-2">Details</th>
              <th className="px-3 py-2 text-right">Credit</th><th className="px-3 py-2 text-right">Paid</th><th className="px-3 py-2 text-right">Balance</th>
            </tr></thead>
            <tbody className="divide-y">
              {isLoading ? <tr><td colSpan={6} className="p-4 text-muted-foreground">Loading…</td></tr> :
                lines.length === 0 ? <tr><td colSpan={6} className="p-4 text-muted-foreground">No credit activity.</td></tr> :
                lines.map((l, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 whitespace-nowrap">{new Date(l.date).toLocaleDateString()}</td>
                    <td className="px-3 py-2">{l.ref}</td>
                    <td className="px-3 py-2 text-muted-foreground">{l.detail}</td>
                    <td className="px-3 py-2 text-right">{l.credit ? money(l.credit) : ""}</td>
                    <td className="px-3 py-2 text-right">{l.paid ? money(l.paid) : ""}</td>
                    <td className="px-3 py-2 text-right font-medium">{money(l.balance)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={print} disabled={isLoading}><Printer className="mr-2 h-4 w-4" />Print statement</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
