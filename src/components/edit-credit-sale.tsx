import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { revisedCreditTotal } from "@/lib/credit-sale";
import type { CreditItem } from "@/lib/credit-sale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

type Product = { id: string; name: string; price: number; stock: number; allow_fractional: boolean };
type EditLine = CreditItem & { product_name: string };
export function EditCreditSale({ saleId, onClose }: { saleId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [items, setItems] = useState<EditLine[] | null>(null);
  const [reason, setReason] = useState("");
  const [search, setSearch] = useState("");
  const { data, isFetching, error } = useQuery({
    queryKey: ["edit-credit-sale", saleId],
    queryFn: async () => {
      const { data: sale, error: saleError } = await supabase.from("sales")
        .select("id, shop_id, receipt_number, customer_name, total, tax, discount, customer_id, payment_method, status")
        .eq("id", saleId).single();
      if (saleError) throw saleError;
      if (sale.payment_method !== "credit" || sale.status !== "completed") throw new Error("Completed credit sale not found");
      const [original, products] = await Promise.all([
        fetchAllRows<{ id: string; product_id: string | null; product_name: string; quantity: number; unit_price: number; subtotal: number }>((a, b) =>
          supabase.from("sale_items").select("id, product_id, product_name, quantity, unit_price, subtotal").eq("sale_id", saleId).order("id").range(a, b)),
        fetchAllRows<Product>((a, b) => supabase.from("products").select("id, name, price, stock, allow_fractional")
          .eq("shop_id", sale.shop_id).eq("is_active", true).order("name").order("id").range(a, b)),
      ]);
      return { sale, original, products };
    },
  });
  const lines = items ?? data?.original.map(i => ({ ...i, product_id: i.product_id ?? "" })) ?? [];
  let preview: { subtotal: number; total: number } | null = null;
  try { if (data) preview = revisedCreditTotal(lines, Number(data.sale.tax), Number(data.sale.discount)); } catch { /* Inline inputs remain editable. */ }
  const save = useMutation({
    mutationFn: async () => {
      if (!data) throw new Error("Wait for the sale to load");
      if (!reason.trim()) throw new Error("Enter a reason for this change");
      revisedCreditTotal(lines, Number(data.sale.tax), Number(data.sale.discount));
      const { error: saveError } = await supabase.rpc("edit_credit_sale", {
        _sale_id: saleId, _items: lines.map(({ product_id, quantity, unit_price }) => ({ product_id, quantity, unit_price })),
        _expected_items: data.original, _expected_total: Number(data.sale.total), _reason: reason.trim(),
      });
      if (saveError) throw new Error(saveError.message);
    },
    onSuccess: async () => {
      const keys = ["sales-all", "statement", "customers", "pos-customers", "pos-products", "products-all", "products-lite", "stock-report", "stock-movements", "stock-reconciliation", "dashboard-kpis", "pl-sales", "bs", "journal", "audit-logs", "edit-credit-sale"];
      await Promise.all(keys.map(key => qc.invalidateQueries({ queryKey: [key] })));
      toast.success("Credit items updated — stock and balance adjusted");
      onClose();
    },
    onError: e => toast.error(e instanceof Error ? e.message : "Could not update credit items"),
  });
  const change = (index: number, patch: Partial<EditLine>) => setItems(lines.map((i, n) => n === index ? { ...i, ...patch } : i));
  const options = (data?.products ?? []).filter(p => !lines.some(i => i.product_id === p.id) && p.name.toLowerCase().includes(search.toLowerCase()));
  return <Dialog open onOpenChange={v => !v && !save.isPending && onClose()}>
    <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
      <DialogHeader><DialogTitle>Edit credit items{data ? ` — ${data.sale.receipt_number}` : ""}</DialogTitle>
        <DialogDescription>Replace items, change quantities or prices. Removed quantities return to stock. Payments stay unchanged.</DialogDescription></DialogHeader>
      {error ? <p role="alert" className="text-destructive">{error instanceof Error ? error.message : "Could not load sale"}</p> : !data ? <p>Loading credit sale…</p> : <fieldset disabled={save.isPending} className="min-w-0 space-y-4">
        <p className="text-sm">Customer: <b>{data.sale.customer_name}</b></p>
        {lines.map((item, index) => <div key={item.product_id || index} className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2"><b className="min-w-0 text-sm">{item.product_name}</b>
            <Button size="sm" variant="ghost" onClick={() => setItems(lines.filter((_, n) => n !== index))} aria-label={`Remove ${item.product_name}`}>Remove</Button></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor={`credit-qty-${index}`}>Quantity</Label><Input id={`credit-qty-${index}`} type="number" min="0.001" step="any" value={Number.isNaN(item.quantity) ? "" : item.quantity}
              onChange={e => change(index, { quantity: e.target.value === "" ? NaN : Number(e.target.value) })} /></div>
            <div><Label htmlFor={`credit-price-${index}`}>Unit price (Ksh)</Label><Input id={`credit-price-${index}`} type="number" min="0" step="0.01" value={Number.isNaN(item.unit_price) ? "" : item.unit_price}
              onChange={e => change(index, { unit_price: e.target.value === "" ? NaN : Number(e.target.value) })} /></div>
          </div>
        </div>)}
        <div className="space-y-2 rounded-lg border p-3">
          <Label htmlFor="credit-product-search">Search replacement product</Label><Input id="credit-product-search" value={search} onChange={e => { setSearch(e.target.value); }} placeholder="Type product name…" />
          {search.trim() && <div role="listbox" aria-label="Matching products" className="max-h-56 overflow-y-auto rounded-md border">
            {options.length === 0 ? <p className="p-2 text-sm text-muted-foreground">No products match "{search}"</p> : options.slice(0, 50).map(p =>
              <button key={p.id} type="button" role="option" aria-selected={false} className="flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted"
                onClick={() => { setItems([...lines, { product_id: p.id, product_name: p.name, quantity: 1, unit_price: Number(p.price) }]); setSearch(""); }}>
                <span className="min-w-0 truncate">{p.name}</span><span className="shrink-0 text-xs text-muted-foreground">Ksh {Number(p.price)} · stock {Number(p.stock)}</span>
              </button>)}
          </div>}
        </div>
        <div><Label htmlFor="credit-change-reason">Reason for change</Label><Input id="credit-change-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="Customer exchanged items…" /></div>
        <div className="rounded-lg bg-muted p-3 text-sm"><div>Original total: Ksh {Number(data.sale.total).toFixed(2)}</div>
          <div className="font-semibold">Revised total: {preview ? `Ksh ${preview.total.toFixed(2)}` : "Check quantities and prices"}</div>
          <div>Debt change: {preview ? `Ksh ${(preview.total - Number(data.sale.total)).toFixed(2)}` : "—"}</div>
          <p className="mt-2 text-muted-foreground">Existing tax and discount are preserved. Changes exceeding unpaid credit or available stock are blocked.</p></div>
      </fieldset>}
      <DialogFooter><Button variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button>
        <Button disabled={!data || isFetching || !!error || !preview || !reason.trim() || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save credit changes"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}