import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { AppShell } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Package, Search, Plus, Pencil, Trash2, Upload, Download, AlertTriangle, Tag } from "lucide-react";
import { PageHeader } from "@/components/erp/page-header";
import { toCsv } from "@/lib/export";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/products")({
  head: () => ({
    meta: [
      { title: "Products — Stockwise POS" },
      { name: "description", content: "Manage catalogue, barcodes, stock levels and bulk import." },
    ],
  }),
  component: Products,
});

type Category = { id: string; name: string };
type Product = {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  brand: string | null;
  price: number;
  cost: number;
  stock: number;
  min_stock: number;
  reorder_qty: number;
  tax_rate: number;
  unit: string;
  category_id: string | null;
  category?: { name: string } | null;
  is_active: boolean;
  allow_price_edit: boolean;
  max_discount_percent: number;
  allow_fractional: boolean;
};

const emptyForm = {
  id: "" as string | undefined,
  name: "",
  sku: "",
  barcode: "",
  brand: "",
  price: "0",
  cost: "0",
  stock: "0",
  min_stock: "0",
  reorder_qty: "0",
  tax_rate: "0",
  unit: "pcs",
  category_id: "",
  is_active: true,
  allow_price_edit: false,
  max_discount_percent: "0",
  allow_fractional: false,
};

function Products() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "low" | "out">("all");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<Product | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["products-all"],
    queryFn: async () => {
      return await fetchAllRows<Product>((from, to) =>
        supabase
          .from("products")
          .select("id, name, sku, barcode, brand, price, cost, stock, min_stock, reorder_qty, tax_rate, unit, category_id, is_active, allow_price_edit, max_discount_percent, allow_fractional, category:categories(name)")
          .order("name")
          .range(from, to),
      );
    },
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["categories-all"],
    queryFn: async () => {
      const { data, error } = await supabase.from("categories").select("id, name").order("name");
      if (error) throw error;
      return data as Category[];
    },
  });

  const filtered = useMemo(() => {
    const s = q.toLowerCase();
    return products.filter((p) => {
      if (catFilter !== "all") {
        if (catFilter === "__none") { if (p.category_id) return false; }
        else if (p.category_id !== catFilter) return false;
      }
      const match = !s
        || p.name.toLowerCase().includes(s)
        || (p.sku ?? "").toLowerCase().includes(s)
        || (p.barcode ?? "").toLowerCase().includes(s)
        || (p.brand ?? "").toLowerCase().includes(s);
      if (!match) return false;
      if (filter === "low") return Number(p.stock) > 0 && Number(p.stock) <= Number(p.min_stock ?? 0);
      if (filter === "out") return Number(p.stock) <= 0;
      return true;
    });
  }, [products, q, filter, catFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pageItems = filtered.slice(pageStart, pageStart + pageSize);
  const resetPage = () => setPage(1);


  const lowCount = products.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= Number(p.min_stock ?? 0)).length;
  const outCount = products.filter((p) => Number(p.stock) <= 0).length;

  const openNew = () => { setForm({ ...emptyForm }); setOpen(true); };
  const openEdit = (p: Product) => {
    setForm({
      id: p.id,
      name: p.name,
      sku: p.sku ?? "",
      barcode: p.barcode ?? "",
      brand: p.brand ?? "",
      price: String(p.price),
      cost: String(p.cost),
      stock: String(p.stock),
      min_stock: String(p.min_stock ?? 0),
      reorder_qty: String(p.reorder_qty ?? 0),
      tax_rate: String(p.tax_rate ?? 0),
      unit: p.unit,
      category_id: p.category_id ?? "",
      is_active: p.is_active,
      allow_price_edit: !!p.allow_price_edit,
      max_discount_percent: String(p.max_discount_percent ?? 0),
      allow_fractional: !!p.allow_fractional,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) { toast.error("Name is required"); return; }
    setSaving(true);
    const { data: userData } = await supabase.auth.getUser();
    const { data: prof } = await supabase.from("profiles").select("shop_id").eq("id", userData.user!.id).single();
    const payload = {
      shop_id: prof!.shop_id!,
      name: form.name.trim(),
      sku: form.sku.trim() || null,
      barcode: form.barcode.trim() || null,
      brand: form.brand.trim() || null,
      price: Number(form.price) || 0,
      cost: Number(form.cost) || 0,
      stock: Number(form.stock) || 0,
      min_stock: Number(form.min_stock) || 0,
      reorder_qty: Number(form.reorder_qty) || 0,
      tax_rate: Number(form.tax_rate) || 0,
      unit: form.unit || "pcs",
      category_id: form.category_id || null,
      is_active: form.is_active,
      allow_price_edit: form.allow_price_edit,
      max_discount_percent: Math.max(0, Math.min(100, Number(form.max_discount_percent) || 0)),
      allow_fractional: form.allow_fractional,
    };
    const res = form.id
      ? await supabase.from("products").update(payload).eq("id", form.id)
      : await supabase.from("products").insert(payload);
    setSaving(false);
    if (res.error) {
      const msg = res.error.message || "";
      if (res.error.code === "23505" || /duplicate key|unique/i.test(msg)) {
        if (/name/i.test(msg)) toast.error("A product with this name already exists in your shop");
        else if (/barcode/i.test(msg)) toast.error("Another product already uses this barcode");
        else if (/sku/i.test(msg)) toast.error("Another product already uses this SKU");
        else toast.error("Duplicate product — name, SKU, or barcode already in use");
      } else {
        toast.error(msg);
      }
      return;
    }
    toast.success(form.id ? "Product updated" : "Product created");
    setOpen(false);
    qc.invalidateQueries({ queryKey: ["products-all"] });
    qc.invalidateQueries({ queryKey: ["pos-products"] });
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const { error } = await supabase.from("products").delete().eq("id", toDelete.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Product deleted");
    setToDelete(null);
    qc.invalidateQueries({ queryKey: ["products-all"] });
  };

  const exportCsv = () => {
    toCsv(filtered.map((p) => ({
      name: p.name,
      sku: p.sku ?? "",
      barcode: p.barcode ?? "",
      brand: p.brand ?? "",
      category: p.category?.name ?? "",
      price: p.price,
      cost: p.cost,
      stock: p.stock,
      min_stock: p.min_stock,
      unit: p.unit,
      tax_rate: p.tax_rate,
    })), "products.csv");
  };

  const downloadTemplate = () => {
    const csv = "name,sku,barcode,brand,category,price,cost,stock,min_stock,unit,tax_rate\nExample Hammer,HMR-001,1234567890123,Stanley,Hand Tools,850,600,20,5,pcs,16\n";
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = "products-template.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const importCsv = async (file: File) => {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) { toast.error("CSV appears empty"); return; }
    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const rows = lines.slice(1).map((line) => {
      const cells = parseCsvLine(line);
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => { obj[h] = (cells[i] ?? "").trim(); });
      return obj;
    });

    const { data: userData } = await supabase.auth.getUser();
    const { data: prof } = await supabase.from("profiles").select("shop_id").eq("id", userData.user!.id).single();
    const shopId = prof!.shop_id!;
    const catMap = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));

    const payload = rows
      .filter((r) => r.name)
      .map((r) => ({
        shop_id: shopId,
        name: r.name,
        sku: r.sku || null,
        barcode: r.barcode || null,
        brand: r.brand || null,
        category_id: r.category ? catMap.get(r.category.toLowerCase()) ?? null : null,
        price: Number(r.price) || 0,
        cost: Number(r.cost) || 0,
        stock: Number(r.stock) || 0,
        min_stock: Number(r.min_stock) || 0,
        unit: r.unit || "pcs",
        tax_rate: Number(r.tax_rate) || 0,
      }));

    if (!payload.length) { toast.error("No valid rows"); return; }
    const { error } = await supabase.from("products").insert(payload);
    if (error) {
      const msg = error.message || "";
      if (error.code === "23505" || /duplicate key|unique/i.test(msg)) {
        toast.error("Import blocked: one or more rows duplicate an existing product name, SKU, or barcode");
      } else {
        toast.error(msg);
      }
      return;
    }
    toast.success(`Imported ${payload.length} products`);
    qc.invalidateQueries({ queryKey: ["products-all"] });
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 md:p-8">
        <PageHeader
          title="Products"
          description={`${products.length} items · ${lowCount} low stock · ${outCount} out of stock`}
          actions={
            <>
              <Button variant="outline" size="sm" onClick={downloadTemplate}>
                <Download className="mr-2 h-4 w-4" /> Template
              </Button>
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload className="mr-2 h-4 w-4" /> Import CSV
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && importCsv(e.target.files[0])}
              />
              <Button variant="outline" size="sm" onClick={exportCsv}>
                <Download className="mr-2 h-4 w-4" /> Export
              </Button>
              <Button variant="outline" size="sm" onClick={() => setCatOpen(true)}>
                <Tag className="mr-2 h-4 w-4" /> Categories
              </Button>
              <Button size="sm" onClick={openNew}>
                <Plus className="mr-2 h-4 w-4" /> New Product
              </Button>
            </>
          }
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search name, SKU, barcode, brand…" value={q} onChange={(e) => { setQ(e.target.value); resetPage(); }} className="pl-9" />
          </div>
          <Select value={catFilter} onValueChange={(v) => { setCatFilter(v); resetPage(); }}>
            <SelectTrigger className="w-52"><SelectValue placeholder="All categories" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
              <SelectItem value="__none">Uncategorised</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex gap-1 rounded-md border p-1">
            {(["all", "low", "out"] as const).map((f) => (
              <Button key={f} size="sm" variant={filter === f ? "secondary" : "ghost"} onClick={() => { setFilter(f); resetPage(); }} className="h-7 px-3 text-xs capitalize">
                {f === "all" ? "All" : f === "low" ? "Low stock" : "Out of stock"}
              </Button>
            ))}
          </div>
          <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); resetPage(); }}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="50">50 / page</SelectItem>
              <SelectItem value="100">100 / page</SelectItem>
              <SelectItem value="200">200 / page</SelectItem>
            </SelectContent>
          </Select>
        </div>


        <div className="overflow-x-auto rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">SKU / Barcode</th>
                  <th className="px-4 py-3 text-right">Cost</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {isLoading ? (
                  <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">No products found</td></tr>
                ) : (
                  pageItems.map((p) => {
                    const isOut = Number(p.stock) <= 0;
                    const isLow = !isOut && Number(p.stock) <= Number(p.min_stock ?? 0);
                    return (
                      <tr key={p.id} className="hover:bg-muted/40">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-accent text-accent-foreground">
                              <Package className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="font-medium">{p.name}</div>
                              {p.brand && <div className="text-xs text-muted-foreground">{p.brand}</div>}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{p.category?.name ?? "—"}</td>
                        <td className="px-4 py-3 font-mono text-xs">
                          <div>{p.sku ?? "—"}</div>
                          {p.barcode && <div className="text-muted-foreground">{p.barcode}</div>}
                        </td>
                        <td className="px-4 py-3 text-right text-muted-foreground">Ksh {Number(p.cost).toLocaleString()}</td>
                        <td className="px-4 py-3 text-right font-medium">Ksh {Number(p.price).toLocaleString()}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {(isLow || isOut) && <AlertTriangle className="h-3 w-3 text-destructive" />}
                            <Badge variant={isOut ? "destructive" : isLow ? "outline" : "secondary"}>
                              {Number(p.stock)} {p.unit}
                            </Badge>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-1">
                            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openEdit(p)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => setToDelete(p)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filtered.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm text-muted-foreground">
              <div>
                Showing {pageStart + 1}–{Math.min(pageStart + pageSize, filtered.length)} of {filtered.length}
              </div>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage(1)}>First</Button>
                <Button size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Prev</Button>
                <span className="px-2">Page {currentPage} / {totalPages}</span>
                <Button size="sm" variant="outline" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Next</Button>
                <Button size="sm" variant="outline" disabled={currentPage >= totalPages} onClick={() => setPage(totalPages)}>Last</Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-2xl max-h-[90vh] flex flex-col p-0">
          <DialogHeader className="px-6 pt-6 pb-2">
            <DialogTitle>{form.id ? "Edit product" : "New product"}</DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto px-6 pb-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label>Name *</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <Label>SKU</Label>
                <Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
              </div>
              <div>
                <Label>Barcode</Label>
                <Input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="EAN / UPC" />
              </div>
              <div>
                <Label>Brand</Label>
                <Input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
              </div>
              <div>
                <Label>Category</Label>
                <Select value={form.category_id || "none"} onValueChange={(v) => setForm({ ...form, category_id: v === "none" ? "" : v })}>
                  <SelectTrigger><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Uncategorised</SelectItem>
                    {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Cost</Label>
                <Input type="number" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} />
              </div>
              <div>
                <Label>Price</Label>
                <Input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </div>
              <div>
                <Label>Stock</Label>
                <Input type="number" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
              </div>
              <div>
                <Label>Min stock</Label>
                <Input type="number" value={form.min_stock} onChange={(e) => setForm({ ...form, min_stock: e.target.value })} />
              </div>
              <div>
                <Label>Reorder qty</Label>
                <Input type="number" value={form.reorder_qty} onChange={(e) => setForm({ ...form, reorder_qty: e.target.value })} />
              </div>
              <div>
                <Label>Unit</Label>
                <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
              </div>
              <div>
                <Label>Tax rate (%)</Label>
                <Input type="number" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: e.target.value })} />
              </div>
              <div>
                <Label>Max discount % at POS</Label>
                <Input type="number" min={0} max={100} value={form.max_discount_percent} onChange={(e) => setForm({ ...form, max_discount_percent: e.target.value })} />
              </div>
              <div className="sm:col-span-2 flex items-center gap-2 rounded-md border p-3">
                <input
                  id="allow_price_edit"
                  type="checkbox"
                  className="h-4 w-4"
                  checked={form.allow_price_edit}
                  onChange={(e) => setForm({ ...form, allow_price_edit: e.target.checked })}
                />
                <Label htmlFor="allow_price_edit" className="cursor-pointer">
                  Allow cashier to edit price at POS
                </Label>
              </div>
              <div className="sm:col-span-2 flex items-center gap-2 rounded-md border p-3">
                <input
                  id="allow_fractional"
                  type="checkbox"
                  className="h-4 w-4"
                  checked={form.allow_fractional}
                  onChange={(e) => setForm({ ...form, allow_fractional: e.target.checked })}
                />
                <Label htmlFor="allow_fractional" className="cursor-pointer">
                  Allow half / decimal quantities (e.g. 0.5) at POS
                </Label>
              </div>

            </div>
          </div>
          <DialogFooter className="px-6 pb-6 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete product?</AlertDialogTitle>
            <AlertDialogDescription>
              "{toDelete?.name}" will be permanently removed. Past sales referencing this product will remain intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Product Categories</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input
                placeholder="New category name"
                value={newCat}
                onChange={(e) => setNewCat(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    (document.getElementById("cat-add-btn") as HTMLButtonElement)?.click();
                  }
                }}
              />
              <Button
                id="cat-add-btn"
                onClick={async () => {
                  const name = newCat.trim();
                  if (!name) return;
                  const { data: u } = await supabase.auth.getUser();
                  const { data: prof } = await supabase.from("profiles").select("shop_id").eq("id", u.user!.id).maybeSingle();
                  if (!prof?.shop_id) { toast.error("No shop"); return; }
                  const { error } = await supabase.from("categories").insert({ name, shop_id: prof.shop_id });
                  if (error) { toast.error(error.message); return; }
                  setNewCat("");
                  toast.success("Category added");
                  qc.invalidateQueries({ queryKey: ["categories-all"] });
                }}
              >Add</Button>
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {categories.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No categories yet</p>
              ) : categories.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                  <span>{c.name}</span>
                  <Button
                    size="icon" variant="ghost" className="h-7 w-7 text-destructive"
                    onClick={async () => {
                      if (!confirm(`Delete category "${c.name}"? Products in it become Uncategorised.`)) return;
                      const { error } = await supabase.from("categories").delete().eq("id", c.id);
                      if (error) { toast.error(error.message); return; }
                      toast.success("Deleted");
                      qc.invalidateQueries({ queryKey: ["categories-all"] });
                      qc.invalidateQueries({ queryKey: ["products-all"] });
                    }}
                  ><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCatOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = ""; let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') { inQ = false; }
      else cur += ch;
    } else {
      if (ch === ',') { out.push(cur); cur = ""; }
      else if (ch === '"') { inQ = true; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}
