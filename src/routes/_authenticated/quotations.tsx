import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { FileBarChart, Plus, Printer, Download, Trash2, ArrowRightLeft, Search, Receipt } from "lucide-react";
import { toast } from "sonner";
import { printQuotation, printQuotationThermal, downloadQuotationPdf, type QuotationDoc } from "@/lib/quotation-doc";
import { fetchReceiptSettings } from "@/lib/receipt-settings";

export const Route = createFileRoute("/_authenticated/quotations")({
  head: () => ({
    meta: [
      { title: "Quotations — Stockwise ERP" },
      { name: "description", content: "Create, print and download customer price quotations, and convert them to sales." },
      { property: "og:title", content: "Quotations — Stockwise ERP" },
      { property: "og:description", content: "Send professional quotations to customers and convert them to sales in one click." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: QuotationsPage,
});

type Product = { id: string; name: string; price: number; stock: number; unit: string };
type Customer = { id: string; name: string; phone: string | null; email: string | null };
type Line = { product_id: string | null; name: string; quantity: number; unit_price: number };
type Quotation = {
  id: string; quote_number: string; customer_name: string | null; customer_phone: string | null;
  customer_email: string | null; valid_until: string | null; subtotal: number; tax: number;
  discount: number; total: number; status: string; notes: string | null; created_at: string;
  converted_sale_id: string | null;
};

const STATUS_COLORS: Record<string, string> = {
  draft: "secondary",
  sent: "default",
  accepted: "default",
  rejected: "destructive",
  converted: "default",
  expired: "outline",
};

function QuotationsPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [customerId, setCustomerId] = useState<string>("walkin");
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [custEmail, setCustEmail] = useState("");
  const [validUntil, setValidUntil] = useState<string>("");
  const [tax, setTax] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [pickerQuery, setPickerQuery] = useState("");

  const { data: quotations = [], isLoading } = useQuery({
    queryKey: ["quotations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quotations")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Quotation[];
    },
  });

  const { data: products = [] } = useQuery({
    queryKey: ["quotations-products"],
    queryFn: async () => {
      return await fetchAllRows<Product>((from, to) =>
        supabase
          .from("products")
          .select("id, name, price, stock, unit")
          .eq("is_active", true)
          .order("name")
          .range(from, to),
      );
    },
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["quotations-customers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("customers")
        .select("id, name, phone, email")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data as Customer[];
    },
  });

  const subtotal = useMemo(
    () => lines.reduce((s, l) => s + l.quantity * l.unit_price, 0),
    [lines],
  );
  const total = Math.max(0, subtotal + Number(tax || 0) - Number(discount || 0));

  const filteredProducts = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 25);
    return products.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 25);
  }, [products, pickerQuery]);

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return quotations;
    return quotations.filter(
      (r) =>
        r.quote_number.toLowerCase().includes(q) ||
        (r.customer_name ?? "").toLowerCase().includes(q) ||
        (r.status ?? "").toLowerCase().includes(q),
    );
  }, [quotations, search]);

  function resetForm() {
    setCustomerId("walkin"); setCustName(""); setCustPhone(""); setCustEmail("");
    setValidUntil(""); setTax(0); setDiscount(0); setNotes(""); setLines([]); setPickerQuery("");
  }

  function addProduct(p: Product) {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.product_id === p.id);
      if (i >= 0) {
        const copy = [...ls]; copy[i] = { ...copy[i], quantity: copy[i].quantity + 1 }; return copy;
      }
      return [...ls, { product_id: p.id, name: p.name, quantity: 1, unit_price: Number(p.price) }];
    });
  }
  function updateLine(idx: number, patch: Partial<Line>) {
    setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }
  function removeLine(idx: number) { setLines((ls) => ls.filter((_, i) => i !== idx)); }

  function onCustomerChange(v: string) {
    setCustomerId(v);
    if (v === "walkin") { setCustName(""); setCustPhone(""); setCustEmail(""); return; }
    const c = customers.find((x) => x.id === v);
    if (c) { setCustName(c.name); setCustPhone(c.phone ?? ""); setCustEmail(c.email ?? ""); }
  }

  const save = useMutation({
    mutationFn: async () => {
      if (lines.length === 0) throw new Error("Add at least one item");
      const { data: u } = await supabase.auth.getUser();
      const { data: prof } = await supabase.from("profiles").select("shop_id").eq("id", u.user!.id).maybeSingle();
      const { data: q, error } = await supabase.from("quotations").insert({
        shop_id: prof!.shop_id!,
        quote_number: "",
        customer_id: customerId === "walkin" ? null : customerId,
        customer_name: custName || null,
        customer_phone: custPhone || null,
        customer_email: custEmail || null,
        valid_until: validUntil || null,
        subtotal, tax: Number(tax || 0), discount: Number(discount || 0), total,
        notes: notes || null,
        status: "draft",
        created_by: u.user!.id,
      }).select("*").single();
      if (error) throw error;
      const items = lines.map((l) => ({
        quotation_id: q.id, product_id: l.product_id, product_name: l.name,
        quantity: l.quantity, unit_price: l.unit_price, subtotal: l.quantity * l.unit_price,
      }));
      const { error: e2 } = await supabase.from("quotation_items").insert(items);
      if (e2) throw e2;
      return q as Quotation;
    },
    onSuccess: () => {
      toast.success("Quotation created");
      setOpen(false); resetForm();
      qc.invalidateQueries({ queryKey: ["quotations"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save"),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("quotations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Deleted"); qc.invalidateQueries({ queryKey: ["quotations"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("quotations").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quotations"] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const convert = useMutation({
    mutationFn: async ({ id, method }: { id: string; method: string }) => {
      const { data, error } = await supabase.rpc("convert_quotation_to_sale", { _quote_id: id, _payment_method: method });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success("Converted to sale");
      qc.invalidateQueries({ queryKey: ["quotations"] });
      qc.invalidateQueries({ queryKey: ["sales-all"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Convert failed"),
  });

  async function buildDoc(q: Quotation): Promise<QuotationDoc> {
    const { data: items } = await supabase
      .from("quotation_items")
      .select("product_name, quantity, unit_price, subtotal")
      .eq("quotation_id", q.id);
    const { data: u } = await supabase.auth.getUser();
    const { data: prof } = await supabase.from("profiles").select("shop_id, shops:shop_id(name)").eq("id", u.user!.id).maybeSingle();
    const shopId = (prof as { shop_id?: string } | null)?.shop_id;
    const shopName = (prof as { shops?: { name?: string } | null } | null)?.shops?.name ?? "Shop";
    const settings = shopId ? await fetchReceiptSettings(shopId).catch(() => null) : null;
    return {
      quote_number: q.quote_number,
      created_at: q.created_at,
      valid_until: q.valid_until,
      shop_name: shopName,
      shop_phone: settings?.shop_phone,
      shop_address: settings?.shop_address,
      header_note: settings?.header_note,
      footer_note: settings?.footer_note,
      customer_name: q.customer_name,
      customer_phone: q.customer_phone,
      customer_email: q.customer_email,
      items: (items ?? []).map((i) => ({
        name: i.product_name, quantity: Number(i.quantity),
        unit_price: Number(i.unit_price), subtotal: Number(i.subtotal),
      })),
      subtotal: Number(q.subtotal), tax: Number(q.tax),
      discount: Number(q.discount), total: Number(q.total),
      notes: q.notes,
      logo_data_url: settings?.logo_data_url ?? null,
    };
  }

  async function onPrint(q: Quotation) { printQuotation(await buildDoc(q)); }
  async function onPrintThermal(q: Quotation) { printQuotationThermal(await buildDoc(q)); }
  async function onPdf(q: Quotation) { downloadQuotationPdf(await buildDoc(q)); }

  return (
    <AppShell module="quotations">
      <PageHeader
        icon={FileBarChart}
        title="Quotations"
        description="Create quotations for customers, print or download as PDF, and convert to sales."
        actions={
          <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) resetForm(); }}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" />New Quotation</Button>
            </DialogTrigger>
            <DialogContent className="w-[calc(100vw-2rem)] max-w-4xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>New Quotation</DialogTitle></DialogHeader>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Customer</Label>
                  <Select value={customerId} onValueChange={onCustomerChange}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="walkin">Walk-in / Custom</SelectItem>
                      {customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Valid Until</Label>
                  <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Name</Label>
                  <Input value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="Customer name" />
                </div>
                <div className="space-y-2">
                  <Label>Phone</Label>
                  <Input value={custPhone} onChange={(e) => setCustPhone(e.target.value)} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>Email</Label>
                  <Input type="email" value={custEmail} onChange={(e) => setCustEmail(e.target.value)} />
                </div>
              </div>

              <div className="mt-4 space-y-2">
                <Label>Add Products</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input className="pl-9" placeholder="Search products…" value={pickerQuery} onChange={(e) => setPickerQuery(e.target.value)} />
                </div>
                {pickerQuery && (
                  <div className="border rounded-md max-h-56 overflow-y-auto divide-y">
                    {filteredProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addProduct(p)}
                        className="w-full text-left p-2 hover:bg-muted flex justify-between items-center"
                      >
                        <span>{p.name} <span className="text-xs text-muted-foreground">({p.stock} {p.unit})</span></span>
                        <span className="font-medium">Ksh {Number(p.price).toLocaleString()}</span>
                      </button>
                    ))}
                    {filteredProducts.length === 0 && <div className="p-2 text-sm text-muted-foreground">No products match.</div>}
                  </div>
                )}
              </div>

              {lines.length > 0 && (
                <div className="mt-4 border rounded-md">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead className="w-24">Qty</TableHead>
                        <TableHead className="w-32">Unit Price</TableHead>
                        <TableHead className="w-32 text-right">Total</TableHead>
                        <TableHead className="w-10"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lines.map((l, i) => (
                        <TableRow key={i}>
                          <TableCell>
                            <Input value={l.name} onChange={(e) => updateLine(i, { name: e.target.value })} />
                          </TableCell>
                          <TableCell>
                            <Input type="number" min={0} step={1} value={l.quantity}
                              onChange={(e) => updateLine(i, { quantity: Number(e.target.value) })} />
                          </TableCell>
                          <TableCell>
                            <Input type="number" min={0} step="0.01" value={l.unit_price}
                              onChange={(e) => updateLine(i, { unit_price: Number(e.target.value) })} />
                          </TableCell>
                          <TableCell className="text-right">
                            Ksh {(l.quantity * l.unit_price).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </TableCell>
                          <TableCell>
                            <Button size="icon" variant="ghost" onClick={() => removeLine(i)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label>Tax</Label>
                  <Input type="number" min={0} step="0.01" value={tax} onChange={(e) => setTax(Number(e.target.value))} />
                </div>
                <div className="space-y-2">
                  <Label>Discount</Label>
                  <Input type="number" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} />
                </div>
                <div className="space-y-2">
                  <Label>Total</Label>
                  <div className="h-10 flex items-center px-3 rounded-md border bg-muted font-semibold">
                    Ksh {total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-2">
                <Label>Notes</Label>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Terms, delivery, warranty…" />
              </div>

              <DialogFooter>
                <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
                <Button onClick={() => save.mutate()} disabled={save.isPending}>Save Quotation</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      <div className="mt-4 relative max-w-sm">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search by number, customer, status…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="mt-4 border rounded-md overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Quote #</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Valid Until</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={7} className="text-center py-6 text-muted-foreground">Loading…</TableCell></TableRow>}
            {!isLoading && filteredQuotes.length === 0 && (
              <TableRow><TableCell colSpan={7} className="text-center py-6 text-muted-foreground">No quotations yet.</TableCell></TableRow>
            )}
            {filteredQuotes.map((q) => (
              <TableRow key={q.id}>
                <TableCell className="font-medium">{q.quote_number}</TableCell>
                <TableCell>{new Date(q.created_at).toLocaleDateString()}</TableCell>
                <TableCell>{q.customer_name || "Walk-in"}</TableCell>
                <TableCell>{q.valid_until ? new Date(q.valid_until).toLocaleDateString() : "—"}</TableCell>
                <TableCell className="text-right">Ksh {Number(q.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}</TableCell>
                <TableCell>
                  <Select value={q.status} onValueChange={(v) => setStatus.mutate({ id: q.id, status: v })} disabled={q.status === "converted"}>
                    <SelectTrigger className="h-8 w-32">
                      <Badge variant={(STATUS_COLORS[q.status] as "default" | "secondary" | "destructive" | "outline") || "secondary"}>
                        {q.status}
                      </Badge>
                    </SelectTrigger>
                    <SelectContent>
                      {["draft","sent","accepted","rejected","expired"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell className="text-right space-x-1 whitespace-nowrap">
                  <Button size="sm" variant="outline" onClick={() => onPrint(q)} title="Print A4"><Printer className="h-4 w-4" /></Button>
                  <Button size="sm" variant="outline" onClick={() => onPrintThermal(q)} title="Print thermal (80mm)"><Receipt className="h-4 w-4" /></Button>
                  <Button size="sm" variant="outline" onClick={() => onPdf(q)} title="Download PDF"><Download className="h-4 w-4" /></Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={q.status === "converted" || convert.isPending}
                    onClick={() => {
                      if (!window.confirm("Convert this quotation to a paid sale (cash)? Stock will be deducted.")) return;
                      convert.mutate({ id: q.id, method: "cash" });
                    }}
                  >
                    <ArrowRightLeft className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Delete this quotation?")) remove.mutate(q.id); }}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </AppShell>
  );
}
