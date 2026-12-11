import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { fetchReceiptSettings } from "@/lib/receipt-settings";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
import { printCustomerStatement } from "@/lib/customer-statement";

type Cust = { id: string; name: string; phone: string | null; balance: number; credit_limit: number };
type Line = { date: string; ref: string; detail: string; credit: number; paid: number; balance: number };

const money = (n: number) => `Ksh ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function CustomerStatement({ customer, open, onOpenChange }: { customer: Cust | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [printing, setPrinting] = useState(false);
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["statement", customer?.id],
    enabled: !!customer && open,
    queryFn: async () => {
      const id = customer!.id;
      const { data: session } = await supabase.auth.getUser();
      if (!session.user) throw new Error("Please sign in again");
      const { data: profile, error: profileError } = await supabase.from("profiles").select("shop_id").eq("id", session.user.id).single();
      if (profileError || !profile?.shop_id) throw new Error("Could not load your business");
      const shopId = profile.shop_id;
      const [sales, pays, shop, currentCustomer, settings] = await Promise.all([
        fetchAllRows<{ id: string; receipt_number: string; total: number; created_at: string; sale_items: { product_name: string; quantity: number; unit_price: number; subtotal: number }[] }>((a, b) =>
          supabase.from("sales").select("id, receipt_number, total, created_at, sale_items(product_name, quantity, unit_price, subtotal)")
            .eq("shop_id", shopId).eq("customer_id", id).eq("payment_method", "credit").eq("status", "completed").order("created_at").range(a, b) as any),
        fetchAllRows<{ id: string; amount: number; method: string; note: string | null; created_at: string }>((a, b) =>
          supabase.from("customer_payments").select("id, amount, method, note, created_at").eq("shop_id", shopId).eq("customer_id", id).order("created_at").range(a, b) as any),
        supabase.from("shops").select("name").eq("id", shopId).single(),
        supabase.from("customers").select("balance").eq("id", id).eq("shop_id", shopId).single(),
        fetchReceiptSettings(shopId),
      ]);
      if (shop.error) throw shop.error;
      if (currentCustomer.error) throw currentCustomer.error;
      const events = [
        ...sales.map((s) => ({ date: s.created_at, ref: s.receipt_number, detail: s.sale_items.map((i) => `${i.product_name} ×${Number(i.quantity)} @ ${money(Number(i.unit_price))} = ${money(Number(i.subtotal))}`).join(", "), credit: Number(s.total), paid: 0 })),
        ...pays.map((p) => ({ date: p.created_at, ref: "Payment", detail: `${p.method.toUpperCase()}${p.note ? ` — ${p.note}` : ""}`, credit: 0, paid: Number(p.amount) })),
      ].sort((a, b) => a.date.localeCompare(b.date));
      let bal = 0;
      const lines: Line[] = events.map((e) => { bal = bal + e.credit - e.paid; return { ...e, balance: bal }; });
      return { lines, shopName: shop.data.name, balance: Number(currentCustomer.data.balance), settings };
    },
  });

  if (!customer) return null;
  const lines = data?.lines ?? [];
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  const totalPaid = lines.reduce((s, l) => s + l.paid, 0);
  const balance = data?.balance ?? Number(customer.balance);

  const print = () => {
    if (!data || printing || isFetching || error) return;
    setPrinting(true);
    try {
      printCustomerStatement({ ...data.settings, shopName: data.shopName, customerName: customer.name,
        phone: customer.phone, balance, lines });
    } finally { window.setTimeout(() => setPrinting(false), 1500); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Statement — {customer.name}</DialogTitle></DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">Could not load statement. Close it and try again.</p>}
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
          <Button onClick={print} disabled={!data || isFetching || !!error || printing}><Printer className="mr-2 h-4 w-4" />{printing ? "Opening printer…" : "Print statement"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
