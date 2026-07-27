import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  X,
  Banknote,
  CreditCard,
  Smartphone,
  ShoppingCart,
  Package,
  LayoutGrid,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/pos")({
  head: () => ({
    meta: [
      { title: "POS — Stockwise" },
      { name: "description", content: "Ring up hardware & electronics sales fast." },
    ],
  }),
  component: POS,
});

type CartItem = { product_id: string; name: string; unit_price: number; quantity: number; unit: string; stock: number };
type Payment = "cash" | "card" | "mpesa";

function POS() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [payment, setPayment] = useState<Payment>("cash");
  const [customer, setCustomer] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: categories = [] } = useQuery({
    queryKey: ["cats-with-counts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("categories").select("id, name").order("name");
      if (error) throw error;
      return data;
    },
  });

  const { data: products = [] } = useQuery({
    queryKey: ["pos-products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, sku, price, stock, unit, category_id")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  const catCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of products) if (p.category_id) m.set(p.category_id, (m.get(p.category_id) ?? 0) + 1);
    return m;
  }, [products]);

  const visible = useMemo(() => {
    return products.filter((p) => {
      if (selectedCat && p.category_id !== selectedCat) return false;
      if (search && !`${p.name} ${p.sku ?? ""}`.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [products, selectedCat, search]);

  const addToCart = (p: (typeof products)[number]) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.product_id === p.id);
      if (existing) {
        if (existing.quantity + 1 > Number(p.stock)) {
          toast.error(`Only ${p.stock} ${p.unit} in stock`);
          return prev;
        }
        return prev.map((c) => (c.product_id === p.id ? { ...c, quantity: c.quantity + 1 } : c));
      }
      if (Number(p.stock) < 1) {
        toast.error("Out of stock");
        return prev;
      }
      return [...prev, { product_id: p.id, name: p.name, unit_price: Number(p.price), quantity: 1, unit: p.unit, stock: Number(p.stock) }];
    });
  };
  const setQty = (id: string, q: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.product_id === id ? { ...c, quantity: Math.max(0, Math.min(q, c.stock)) } : c))
        .filter((c) => c.quantity > 0)
    );
  };
  const remove = (id: string) => setCart((prev) => prev.filter((c) => c.product_id !== id));
  const clear = () => setCart([]);

  const subtotal = cart.reduce((s, c) => s + c.quantity * c.unit_price, 0);
  const tax = 0;
  const total = subtotal + tax;

  const checkout = async () => {
    if (cart.length === 0) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("checkout_sale", {
        _items: cart.map((c) => ({ product_id: c.product_id, quantity: c.quantity })),
        _payment_method: payment,
        _customer_name: customer,
        _tax: 0,
        _discount: 0,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      toast.success(`Sale ${row?.receipt_number ?? ""} recorded`);
      setCart([]);
      setCustomer("");
      qc.invalidateQueries();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checkout failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="flex h-16 shrink-0 items-center justify-between border-b bg-card px-4 md:px-6">
        <div className="flex items-center gap-4">
          <BrandLogo />
          <div className="relative hidden md:block">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products…" className="w-80 pl-9" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild><Link to="/sales">Orders &amp; Sales</Link></Button>
          <Button variant="ghost" size="sm" asChild><Link to="/dashboard"><X className="mr-1 h-4 w-4" /> Close POS</Link></Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_420px]">
        {/* Products area */}
        <div className="overflow-y-auto p-4 md:p-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Categories</h2>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            <button
              onClick={() => setSelectedCat(null)}
              className={`flex flex-col items-center justify-center rounded-xl border p-4 text-center transition ${
                selectedCat === null ? "border-primary bg-primary text-primary-foreground shadow-md" : "bg-card hover:border-primary/50"
              }`}
              style={selectedCat === null ? { boxShadow: "var(--shadow-elegant)" } : { boxShadow: "var(--shadow-card)" }}
            >
              <LayoutGrid className="mb-2 h-6 w-6" />
              <div className="text-sm font-semibold">All</div>
              <div className="text-xs opacity-80">{products.length} items</div>
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedCat(c.id)}
                className={`flex flex-col items-center justify-center rounded-xl border p-4 text-center transition ${
                  selectedCat === c.id ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/50"
                }`}
                style={selectedCat === c.id ? { boxShadow: "var(--shadow-elegant)" } : { boxShadow: "var(--shadow-card)" }}
              >
                <Package className="mb-2 h-6 w-6" />
                <div className="text-sm font-semibold line-clamp-1">{c.name}</div>
                <div className="text-xs opacity-80">{catCounts.get(c.id) ?? 0} items</div>
              </button>
            ))}
          </div>

          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Products &amp; Services</h2>
            <div className="text-xs text-muted-foreground">{visible.length} shown</div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {visible.map((p) => {
              const out = Number(p.stock) < 1;
              return (
                <button
                  key={p.id}
                  disabled={out}
                  onClick={() => addToCart(p)}
                  className={`group flex flex-col overflow-hidden rounded-xl border bg-card text-left transition ${
                    out ? "opacity-50" : "hover:border-primary hover:shadow-md"
                  }`}
                  style={{ boxShadow: "var(--shadow-card)" }}
                >
                  <div className="flex aspect-square items-center justify-center bg-muted">
                    <ShoppingCart className="h-10 w-10 text-muted-foreground/60" />
                  </div>
                  <div className="p-3">
                    <div className="text-xs uppercase tracking-wider text-muted-foreground">
                      {categories.find((c) => c.id === p.category_id)?.name ?? "—"}
                    </div>
                    <div className="mt-0.5 line-clamp-1 text-sm font-semibold">{p.name}</div>
                    <div className="mt-1 flex items-baseline justify-between">
                      <span className="text-sm font-bold text-primary">Ksh {Number(p.price).toLocaleString()}</span>
                      <span className="text-xs text-muted-foreground">{Number(p.stock)} {p.unit}</span>
                    </div>
                  </div>
                </button>
              );
            })}
            {visible.length === 0 && (
              <div className="col-span-full rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
                No products match your filter.
              </div>
            )}
          </div>
        </div>

        {/* Cart panel */}
        <aside className="flex min-h-0 flex-col border-l bg-card">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="font-semibold">Cart</span>
              <Badge variant="secondary">{cart.reduce((s, c) => s + c.quantity, 0)}</Badge>
            </div>
            {cart.length > 0 && (
              <Button variant="ghost" size="sm" onClick={clear}>
                <X className="mr-1 h-4 w-4" /> Clear all
              </Button>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {cart.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center text-muted-foreground">
                <ShoppingCart className="mb-3 h-12 w-12 opacity-40" />
                <p className="font-medium">Cart is empty</p>
                <p className="mt-1 text-sm">Tap a product to add it.</p>
              </div>
            ) : (
              <div className="divide-y">
                {cart.map((c) => (
                  <div key={c.product_id} className="flex items-center gap-3 p-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted">
                      <Package className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-1 text-sm font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">Ksh {c.unit_price.toLocaleString()} / {c.unit}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setQty(c.product_id, c.quantity - 1)}>
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-8 text-center text-sm font-medium">{c.quantity}</span>
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setQty(c.product_id, c.quantity + 1)}>
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                    <div className="w-20 text-right text-sm font-semibold">
                      Ksh {(c.quantity * c.unit_price).toLocaleString()}
                    </div>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={() => remove(c.product_id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t bg-muted/30 p-5 space-y-4">
            <Input placeholder="Customer name (optional)" value={customer} onChange={(e) => setCustomer(e.target.value)} />

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Payment method</p>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: "cash", label: "Cash", icon: Banknote },
                  { id: "card", label: "Card", icon: CreditCard },
                  { id: "mpesa", label: "M-Pesa", icon: Smartphone },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setPayment(m.id)}
                    className={`flex flex-col items-center gap-1 rounded-lg border p-3 text-xs font-medium transition ${
                      payment === m.id ? "border-primary bg-accent text-accent-foreground" : "bg-card hover:border-primary/50"
                    }`}
                  >
                    <m.icon className="h-4 w-4" />
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span>Ksh {subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between text-base font-bold">
                <span>Grand Total</span>
                <span>Ksh {total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
            </div>

            <Button size="lg" className="w-full" disabled={cart.length === 0 || busy} onClick={checkout}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Charge Ksh {total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}
