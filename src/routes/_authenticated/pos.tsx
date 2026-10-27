import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Search, Plus, Minus, Trash2, X, Banknote, CreditCard, Smartphone,
  ShoppingCart, Package, LayoutGrid, Loader2, WifiOff, CloudUpload, Wifi, UserPlus, Wallet, AlertTriangle, ScanLine,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLowStockProducts } from "@/components/erp/low-stock-alerts";
import { toast } from "sonner";
import { useOnline } from "@/hooks/use-online";
import {
  cacheCatalog, getCachedCategories, getCachedProducts, enqueueSale,
  getQueue, decrementCachedStock, type CachedProduct, type CachedCategory,
} from "@/lib/offline";
import { syncQueuedSales } from "@/lib/sync-queue";
import { ReceiptDialog } from "@/components/receipt-dialog";
import type { ReceiptData } from "@/lib/receipt";
import { fetchReceiptSettings, loadReceiptSettings } from "@/lib/receipt-settings";
import { usePermissions } from "@/hooks/use-permissions";

export const Route = createFileRoute("/_authenticated/pos")({
  head: () => ({
    meta: [
      { title: "POS — Stockwise" },
      { name: "description", content: "Ring up hardware & electronics sales — works offline." },
      { property: "og:title", content: "POS — Stockwise" },
      { property: "og:description", content: "Make sales and print receipts with Stockwise POS, online or offline." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: POS,
});

const round2 = (n: number) => Math.round(n * 100) / 100;

function QtyInput({ item, onCommit, noLimit }: { item: CartItem; onCommit: (v: number) => void; noLimit?: boolean }) {
  const cap = noLimit ? Infinity : item.stock;
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? String(item.quantity);
  const step = item.allow_fractional ? 0.5 : 1;
  const bump = (delta: number) => {
    const current = Number(draft ?? item.quantity);
    if (!Number.isFinite(current)) return;
    const next = round2(Math.max(step, Math.min(cap, current + delta)));
    setDraft(String(next));
    onCommit(next);
  };
  return (
    <Input
      type="number"
      inputMode="decimal"
      min={step}
      max={noLimit ? undefined : item.stock}
      step={step}
      value={value}
      onChange={(e) => {
        const t = e.target.value;
        setDraft(t);
        const n = Number(t);
        if (t.trim() !== "" && Number.isFinite(n) && n > 0) {
          onCommit(round2(Math.min(cap, n)));
        }
      }}
      onBlur={() => {
        const n = Number(draft);
        if (draft !== null && draft.trim() !== "" && Number.isFinite(n) && n > 0) {
          onCommit(round2(Math.min(cap, n)));
        }
        setDraft(null);
      }}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "ArrowUp") { e.preventDefault(); bump(step); }
        if (e.key === "ArrowDown") { e.preventDefault(); bump(-step); }
      }}
      className="h-7 w-20 px-1 text-center text-sm font-medium"
      aria-label="Quantity"
    />
  );
}

type CartItem = { product_id: string; name: string; unit_price: number; base_price: number; quantity: number; unit: string; stock: number; allow_price_edit: boolean; max_discount_percent: number; allow_fractional: boolean };
type Payment = "cash" | "card" | "mpesa" | "credit";
type CustomerLite = { id: string; name: string; phone: string | null; credit_limit: number; balance: number };

function POS() {
  const online = useOnline();
  const qc = useQueryClient();
  const lowStockQuery = useLowStockProducts();
  const lowStock = online ? (lowStockQuery.data ?? []) : [];
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [payment, setPayment] = useState<Payment>("cash");
  const [customer, setCustomer] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [amountGiven, setAmountGiven] = useState("");

  const [busy, setBusy] = useState(false);
  const [offlineProducts, setOfflineProducts] = useState<CachedProduct[]>([]);
  const [offlineCategories, setOfflineCategories] = useState<CachedCategory[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [shopName, setShopName] = useState<string>("Your Shop");
  const [cashierName, setCashierName] = useState<string>("");
  const [scanEnabled, setScanEnabled] = useState<boolean>(() => loadReceiptSettings().barcode_scan_enabled);
  const [sellAtZero, setSellAtZero] = useState<boolean>(() => !!loadReceiptSettings().allow_sell_at_zero);
  const perms = usePermissions();
  const userCanEditPrice = perms.role === "admin" || perms.role === "manager" || perms.role === "super_admin" || perms.can("pos-price-edit");

  const refreshPending = async () => setPendingCount((await getQueue()).length);
  useEffect(() => { void refreshPending(); }, []);

  // Load cached catalog immediately (used when offline).
  useEffect(() => {
    void (async () => {
      setOfflineProducts(await getCachedProducts());
      setOfflineCategories(await getCachedCategories());
    })();
    try {
      const s = localStorage.getItem("sw:shop:name");
      const u = localStorage.getItem("sw:cashier:name");
      if (s) setShopName(s);
      if (u) setCashierName(u);
    } catch {
      /* ignore */
    }
  }, []);

  // Fetch shop + cashier name when online (and cache for offline receipts)
  useEffect(() => {
    if (!online) return;
    void (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: p } = await supabase
        .from("profiles")
        .select("full_name, shop_id, shops:shop_id(name)")
        .eq("id", u.user.id)
        .maybeSingle();
      const sid = (p as { shop_id?: string | null } | null)?.shop_id ?? null;
      if (sid) { try { const cfg = await fetchReceiptSettings(sid); setScanEnabled(!!cfg.barcode_scan_enabled); setSellAtZero(!!cfg.allow_sell_at_zero); } catch { /* ignore */ } }
      const sn = (p as { shops?: { name?: string } | null } | null)?.shops?.name ?? "";
      const cn = p?.full_name ?? u.user.email?.split("@")[0] ?? "";
      if (sn) {
        setShopName(sn);
        try { localStorage.setItem("sw:shop:name", sn); } catch { /* ignore */ }
      }
      if (cn) {
        setCashierName(cn);
        try { localStorage.setItem("sw:cashier:name", cn); } catch { /* ignore */ }
      }
    })();
  }, [online]);


  const catQuery = useQuery({
    queryKey: ["pos-cats"],
    enabled: online,
    queryFn: async () => {
      const { data, error } = await supabase.from("categories").select("id, name").order("name");
      if (error) throw error;
      return data;
    },
  });

  const prodQuery = useQuery({
    queryKey: ["pos-products"],
    enabled: online,
    queryFn: async () => {
      return await fetchAllRows<{
        id: string;
        name: string;
        sku: string | null;
        barcode: string | null;
        price: number;
        stock: number;
        unit: string;
        category_id: string | null;
        allow_price_edit: boolean;
        max_discount_percent: number;
        allow_fractional: boolean;
      }>((from, to) =>
        supabase
          .from("products")
          .select("id, name, sku, barcode, price, stock, unit, category_id, allow_price_edit, max_discount_percent, allow_fractional")
          .eq("is_active", true)
          .order("name")
          .range(from, to),
      );
    },
  });

  const customersQuery = useQuery({
    queryKey: ["pos-customers"],
    enabled: online,
    queryFn: async (): Promise<CustomerLite[]> => {
      const { data, error } = await supabase
        .from("customers")
        .select("id, name, phone, credit_limit, balance")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return (data ?? []).map((c) => ({ ...c, credit_limit: Number(c.credit_limit), balance: Number(c.balance) }));
    },
  });
  const customers = customersQuery.data ?? [];
  const selectedCustomer = customerId ? customers.find((c) => c.id === customerId) ?? null : null;

  // Persist fresh catalog for offline use
  useEffect(() => {
    if (prodQuery.data && catQuery.data) {
      const products: CachedProduct[] = prodQuery.data.map((p) => ({
        id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, price: Number(p.price),
        stock: Number(p.stock), unit: p.unit, category_id: p.category_id,
        allow_price_edit: !!p.allow_price_edit,
        max_discount_percent: Number(p.max_discount_percent ?? 0),
        allow_fractional: !!p.allow_fractional,
      }));
      const categories: CachedCategory[] = catQuery.data.map((c) => ({ id: c.id, name: c.name }));
      void cacheCatalog(products, categories);
      setOfflineProducts(products);
      setOfflineCategories(categories);
    }
  }, [prodQuery.data, catQuery.data]);

  // Auto-sync on reconnect
  useEffect(() => {
    if (!online) return;
    void (async () => {
      const { synced, failed } = await syncQueuedSales();
      if (synced > 0) toast.success(`Synced ${synced} offline sale${synced === 1 ? "" : "s"}`);
      if (failed > 0) toast.warning(`${failed} sale${failed === 1 ? "" : "s"} still pending`);
      await refreshPending();
      qc.invalidateQueries();
    })();
  }, [online, qc]);

  const products = useMemo(
    () =>
      online && prodQuery.data
        ? prodQuery.data.map((p) => ({ ...p, price: Number(p.price), stock: Number(p.stock) }))
        : offlineProducts,
    [online, prodQuery.data, offlineProducts],
  );
  const categories = useMemo(
    () => (online && catQuery.data ? catQuery.data : offlineCategories),
    [online, catQuery.data, offlineCategories],
  );

  const catCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of products) if (p.category_id) m.set(p.category_id, (m.get(p.category_id) ?? 0) + 1);
    return m;
  }, [products]);

  const catNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  // Pre-lowercased haystack so typing doesn't re-stringify the whole catalog per keystroke
  const searchIndex = useMemo(
    () => products.map((p) => `${p.name} ${p.sku ?? ""} ${p.barcode ?? ""}`.toLowerCase()),
    [products],
  );


  // Barcode scanner: capture rapid keystrokes ending with Enter (typical HID scanner behavior)
  useEffect(() => {
    if (!scanEnabled) return;
    let buffer = "";
    let lastAt = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      if (t && (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable)) return;
      const now = Date.now();
      if (now - lastAt > 300) buffer = "";
      lastAt = now;
      if (e.key === "Enter") {
        const code = buffer.trim();
        buffer = "";
        if (code.length < 3) return;
        const p = products.find(
          (x) => (x.barcode && x.barcode === code) || (x.sku && x.sku === code),
        );
        if (!p) { toast.error(`No product for "${code}"`); return; }
        addToCart(p);
        toast.success(`Scanned: ${p.name}`);
        e.preventDefault();
        return;
      }
      if (e.key.length === 1) buffer += e.key;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanEnabled, products]);


  // Deferred so typing stays responsive while the big grid re-filters in the background
  const deferredSearch = useDeferredValue(search);
  const GRID_LIMIT = 120;
  const { visible, totalMatching } = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const out: typeof products = [];
    let total = 0;
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if (selectedCat && p.category_id !== selectedCat) continue;
      if (q && !searchIndex[i].includes(q)) continue;
      total++;
      if (out.length < GRID_LIMIT) out.push(p);
    }
    return { visible: out, totalMatching: total };
  }, [products, searchIndex, selectedCat, deferredSearch]);


  const addToCart = (p: (typeof products)[number]) => {
    setCart((prev) => {
      const fractional = !!(p as { allow_fractional?: boolean }).allow_fractional;
      const step = fractional ? 0.5 : 1;
      const existing = prev.find((c) => c.product_id === p.id);
      if (existing) {
        if (!sellAtZero && existing.quantity + step > Number(p.stock)) {
          toast.error(`Only ${p.stock} ${p.unit} in stock`);
          return prev;
        }
        return prev.map((c) => (c.product_id === p.id ? { ...c, quantity: round2(c.quantity + step) } : c));
      }
      // Default to 1 unit when first added; user can type any allowed decimal afterward
      if (!sellAtZero && Number(p.stock) < 1) { toast.error("Out of stock"); return prev; }
      return [...prev, {
        product_id: p.id, name: p.name,
        unit_price: Number(p.price), base_price: Number(p.price),
        quantity: 1, unit: p.unit, stock: Number(p.stock),
        allow_price_edit: !!p.allow_price_edit,
        max_discount_percent: Number(p.max_discount_percent ?? 0),
        allow_fractional: fractional,
      }];
    });
  };
  const setQty = (id: string, q: number) =>
    setCart((prev) => prev.map((c) => {
      if (c.product_id !== id) return c;
      let next = Number.isFinite(q) ? q : 0;
      if (!c.allow_fractional) next = Math.round(next);
      next = round2(Math.max(0, Math.min(next, sellAtZero ? Infinity : c.stock)));
      return { ...c, quantity: next };
    }).filter((c) => c.quantity > 0));
  const setUnitPrice = (id: string, newPrice: number) =>
    setCart((prev) => prev.map((c) => {
      if (c.product_id !== id) return c;
      if (!userCanEditPrice) return c;
      const capped = Math.max(0, Number.isFinite(newPrice) ? newPrice : 0);
      return { ...c, unit_price: capped };
    }));
  const remove = (id: string) => setCart((prev) => prev.filter((c) => c.product_id !== id));
  const clear = () => setCart([]);

  const subtotal = cart.reduce((s, c) => s + c.quantity * c.unit_price, 0);
  const total = subtotal;
  const paidNum = Number(amountGiven);
  const hasPaid = amountGiven.trim() !== "" && Number.isFinite(paidNum) && paidNum > 0;
  const changeDue = hasPaid ? paidNum - total : 0;

  const submittingRef = useRef(false);
  const checkout = async () => {
    if (cart.length === 0) return;
    if (submittingRef.current || busy) return; // prevent duplicate sale from double-click
    if (payment === "credit") {
      if (!online) { toast.error("Credit sales require an internet connection"); return; }
      if (!customerId || !selectedCustomer) { toast.error("Select a customer for credit sales"); return; }
      if (selectedCustomer.credit_limit > 0 && (selectedCustomer.balance + total) > selectedCustomer.credit_limit) {
        toast.error(`Credit limit exceeded (available Ksh ${(selectedCustomer.credit_limit - selectedCustomer.balance).toLocaleString()})`);
        return;
      }
    }
    submittingRef.current = true;
    setBusy(true);
    const items = cart.map((c) => ({ product_id: c.product_id, quantity: c.quantity, unit_price: c.unit_price }));
    const receiptItems = cart.map((c) => ({
      name: c.name,
      quantity: c.quantity,
      unit_price: c.unit_price,
      subtotal: c.quantity * c.unit_price,
      unit: c.unit,
    }));
    try {
      if (online) {
        const { data, error } = await supabase.rpc("checkout_sale", {
          _items: items, _payment_method: payment,
          _customer_name: selectedCustomer?.name ?? customer,
          _tax: 0, _discount: 0,
          _customer_id: customerId ?? undefined,
        } as never);
        if (error) throw error;
        const row = Array.isArray(data) ? data[0] : data;
        const receiptNumber = row?.receipt_number ?? `RCP-${Date.now()}`;
        toast.success(`Sale ${receiptNumber} recorded`);
        qc.invalidateQueries();
        setReceipt({
          receipt_number: receiptNumber,
          created_at: new Date(),
          shop_name: shopName,
          ...loadReceiptSettings(),
          cashier_name: cashierName || undefined,
          customer_name: selectedCustomer?.name ?? customer ?? null,
          payment_method: payment,
          items: receiptItems,
          subtotal, tax: 0, discount: 0, total, status: "synced",
          amount_paid: payment !== "credit" && hasPaid ? paidNum : undefined,
          change_due: payment !== "credit" && hasPaid ? changeDue : undefined,
          credit_balance: payment === "credit" && selectedCustomer
            ? Number(selectedCustomer.balance) + total
            : undefined,
        });
      } else {
        const localReceipt = `OFFLINE-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${crypto.randomUUID().slice(0, 4)}`;
        await enqueueSale({
          local_id: crypto.randomUUID(),
          created_at: Date.now(),
          payment_method: payment,
          customer_name: customer,
          customer_id: customerId,
          items, total,
        });
        await decrementCachedStock(items);
        setOfflineProducts(await getCachedProducts());
        await refreshPending();
        toast.success("Sale queued — will sync when back online");
        setReceipt({
          receipt_number: localReceipt,
          created_at: new Date(),
          shop_name: shopName,
          ...loadReceiptSettings(),
          cashier_name: cashierName || undefined,
          customer_name: customer || null,
          payment_method: payment,
          items: receiptItems,
          subtotal, tax: 0, discount: 0, total, status: "queued",
          amount_paid: hasPaid ? paidNum : undefined,
          change_due: hasPaid ? changeDue : undefined,
        });
      }
      setCart([]);
      setCustomer("");
      setCustomerId(null);
      setAmountGiven("");
      if (payment === "credit") setPayment("cash");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checkout failed");
    } finally {
      setBusy(false);
      submittingRef.current = false;
    }
  };


  const syncNow = async () => {
    if (!online) return toast.error("You're offline");
    setBusy(true);
    const { synced, failed } = await syncQueuedSales();
    setBusy(false);
    if (synced > 0) toast.success(`Synced ${synced} sale${synced === 1 ? "" : "s"}`);
    if (failed > 0) toast.warning(`${failed} sale${failed === 1 ? "" : "s"} still pending`);
    if (synced === 0 && failed === 0) toast("Queue is empty");
    await refreshPending();
    qc.invalidateQueries();
  };

  const catalogEmpty = products.length === 0;

  const searchRef = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const SUGGEST_LIMIT = 50;
  const { matches, matchTotal } = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return { matches: [] as typeof products, matchTotal: 0 };
    const out: typeof products = [];
    let total = 0;
    for (let i = 0; i < products.length; i++) {
      if (searchIndex[i].includes(q)) {
        total++;
        if (out.length < SUGGEST_LIMIT) out.push(products[i]);
      }
    }
    return { matches: out, matchTotal: total };
  }, [products, searchIndex, deferredSearch]);


  const selectProduct = useCallback(
    (p: (typeof products)[number]) => {
      addToCart(p);
      setSearch("");
      setSearchOpen(false);
      setActiveIdx(0);
      searchRef.current?.focus();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!matches.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % matches.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + matches.length) % matches.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      selectProduct(matches[Math.min(activeIdx, matches.length - 1)]);
    } else if (e.key === "Escape") {
      setSearchOpen(false);
    }
  };

  // Rendered inline (not a nested component) so the input never remounts while typing
  const renderSearch = ({ className = "", mobile = false }: { className?: string; mobile?: boolean } = {}) => (

    <div className={`relative ${className}`}>
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={searchRef}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setSearchOpen(true);
          setActiveIdx(0);
        }}
        onFocus={() => setSearchOpen(true)}
        onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
        onKeyDown={onSearchKeyDown}
        placeholder="Search products by name, SKU, barcode…"
        className={`pl-9 ${mobile ? "" : "w-80"}`}
        autoComplete="off"
      />
      {searchOpen && matches.length > 0 && (
        <div className={`absolute z-50 mt-1 max-h-96 overflow-y-auto rounded-lg border bg-card shadow-lg ${mobile ? "left-0 right-0" : "w-80"}`}>
          <div className="sticky top-0 z-10 border-b bg-muted/70 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur">
            {matchTotal} match{matchTotal === 1 ? "" : "es"}
            {matchTotal > matches.length ? ` — showing first ${matches.length}, keep typing to narrow` : ""}
          </div>
          {matches.map((p, idx) => {
            const out = !sellAtZero && Number(p.stock) < 1;
            return (
              <button
                key={p.id}
                type="button"
                onMouseDown={(e) => { e.preventDefault(); selectProduct(p); }}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition ${
                  idx === activeIdx ? "bg-accent" : "hover:bg-accent/50"
                } ${out ? "opacity-50" : ""}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{p.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {p.sku ? `SKU: ${p.sku} · ` : ""}
                    {Number(p.stock)} {p.unit} in stock
                  </div>
                </div>
                <div className="ml-2 shrink-0 text-sm font-semibold text-primary">Ksh {Number(p.price).toLocaleString()}</div>
              </button>
            );
          })}
        </div>
      )}
      {searchOpen && search.trim() && matches.length === 0 && (
        <div className={`absolute z-50 mt-1 rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground shadow-lg ${mobile ? "left-0 right-0" : "w-80"}`}>
          No products match “{search}”
        </div>
      )}
    </div>
  );


  return (
    <div className="flex min-h-screen flex-col bg-background lg:h-screen">
      <header className="shrink-0 border-b bg-card px-3 py-2 md:px-6 md:py-0">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 md:flex md:h-16 md:items-center md:justify-between">
          <div className="flex min-w-0 items-center gap-3 md:gap-4">
            <BrandLogo />
            <div className="hidden md:block">
              {renderSearch()}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 md:gap-2">
            {scanEnabled && (
              <Badge variant="outline" className="hidden gap-1 border-primary/40 text-primary sm:inline-flex" title="Barcode scanner active — scan any product">
                <ScanLine className="h-3 w-3" /> Scanner
              </Badge>
            )}
            {lowStock.length > 0 && (
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-1 border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100">
                    <AlertTriangle className="h-4 w-4" /> <span className="hidden sm:inline">{lowStock.length} low</span><span className="sm:hidden">{lowStock.length}</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1rem)] p-0">
                  <div className="border-b p-3">
                    <div className="text-sm font-semibold">Low stock</div>
                    <div className="text-xs text-muted-foreground">Products at or below reorder point</div>
                  </div>
                  <div className="max-h-72 divide-y overflow-y-auto">
                    {lowStock.slice(0, 20).map((p) => (
                      <div key={p.id} className="p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 truncate font-medium">{p.name}</div>
                          <Badge variant="outline" className={p.stock <= 0 ? "border-destructive text-destructive" : "border-amber-300 text-amber-700"}>
                            {p.stock} / {p.min_stock}
                          </Badge>
                        </div>
                        {p.supplier_name && (
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            Suggested supplier: {p.supplier_name} · reorder {p.reorder_qty || p.min_stock}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="border-t p-2">
                    <Button size="sm" variant="ghost" className="w-full" asChild>
                      <Link to="/stock-movements">Manage restocks</Link>
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            )}
            {online ? (
              <Badge variant="outline" className="hidden gap-1 border-green-300 text-green-700 sm:inline-flex"><Wifi className="h-3 w-3" /> Online</Badge>
            ) : (
              <Badge variant="outline" className="gap-1 border-amber-300 bg-amber-50 text-amber-700"><WifiOff className="h-3 w-3" /> <span className="hidden sm:inline">Offline mode</span><span className="sm:hidden">Offline</span></Badge>
            )}
            {pendingCount > 0 && (
              <Button variant="outline" size="sm" onClick={syncNow} disabled={busy || !online}>
                <CloudUpload className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Sync </span>{pendingCount}
              </Button>
            )}
            <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex"><Link to="/sales">Sales</Link></Button>
            <Button variant="ghost" size="sm" asChild><Link to="/dashboard"><X className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Close</span></Link></Button>
          </div>
        </div>
        <div className="mt-2 md:hidden">
          {renderSearch({ mobile: true })}
        </div>
      </header>

      {catalogEmpty && !online && (
        <div className="border-b bg-amber-50 px-4 py-2 text-sm text-amber-800">
          You're offline and no catalog is cached yet. Connect once to download your products for offline use.
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_420px]">
        <div className="p-4 md:p-6 lg:overflow-y-auto">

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
            <div className="text-xs text-muted-foreground">{totalMatching > visible.length ? `${visible.length} of ${totalMatching} shown — refine your search` : `${visible.length} shown`}</div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {visible.map((p) => {
              const out = !sellAtZero && Number(p.stock) < 1;
              return (
                <button
                  key={p.id}
                  disabled={out}
                  onClick={() => addToCart(p)}
                  className={`group flex flex-col overflow-x-auto rounded-xl border bg-card text-left transition ${
                    out ? "opacity-50" : "hover:border-primary hover:shadow-md"
                  }`}
                  style={{ boxShadow: "var(--shadow-card)" }}
                >
                  <div className="flex aspect-square items-center justify-center bg-muted">
                    <ShoppingCart className="h-10 w-10 text-muted-foreground/60" />
                  </div>
                  <div className="p-3">
                    <div className="text-xs uppercase tracking-wider text-muted-foreground">
                      {(p.category_id && catNames.get(p.category_id)) ?? "—"}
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
                {catalogEmpty ? "No products yet. Add some from the Products page." : "No products match your filter."}
              </div>
            )}
          </div>
        </div>

        <aside id="pos-cart" className="flex min-h-0 flex-col border-t bg-card lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="font-semibold">Cart</span>
              <Badge variant="secondary">{cart.reduce((s, c) => s + c.quantity, 0)}</Badge>
            </div>
            {cart.length > 0 && (
              <Button variant="ghost" size="sm" onClick={clear}>
                <X className="mr-1 h-4 w-4" /> Clear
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
                {cart.map((c) => {
                  const canEditPrice = userCanEditPrice;
                  const minPrice = 0;
                  const discountPct = c.base_price > 0 ? Math.round((1 - c.unit_price / c.base_price) * 1000) / 10 : 0;
                  return (
                    <div key={c.product_id} className="flex flex-col gap-2 p-3 sm:p-4">
                      <div className="flex items-start gap-2 sm:gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted">
                          <Package className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="line-clamp-2 text-sm font-medium">{c.name}</div>
                          <div className="text-xs text-muted-foreground">
                            Ksh {c.unit_price.toLocaleString()} / {c.unit}
                            {c.unit_price < c.base_price && (
                              <span className="ml-1 text-green-700">(-{discountPct}%)</span>
                            )}
                          </div>
                        </div>
                        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-muted-foreground" onClick={() => remove(c.product_id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="flex items-center justify-between gap-2 pl-12">
                        <div className="flex items-center gap-1">
                          <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setQty(c.product_id, c.quantity - (c.allow_fractional ? 0.5 : 1))}>
                            <Minus className="h-3 w-3" />
                          </Button>
                          <QtyInput item={c} noLimit={sellAtZero} onCommit={(v) => setQty(c.product_id, v)} />
                          <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setQty(c.product_id, c.quantity + (c.allow_fractional ? 0.5 : 1))}>
                            <Plus className="h-3 w-3" />
                          </Button>
                        </div>
                        <div className="text-sm font-semibold">
                          Ksh {(c.quantity * c.unit_price).toLocaleString()}
                        </div>
                      </div>

                      {canEditPrice && (
                        <div className="ml-13 flex items-center gap-2 pl-13 text-xs text-muted-foreground">
                          <span>Price:</span>
                          <Input
                            type="number"
                            min={minPrice}
                            max={c.base_price}
                            step="0.01"
                            value={c.unit_price}
                            onChange={(e) => setUnitPrice(c.product_id, Number(e.target.value))}
                            className="h-7 w-24 text-xs"
                          />
                          <span className="text-[10px]">
                            (base Ksh {c.base_price.toLocaleString()}
                            {c.max_discount_percent > 0 && !c.allow_price_edit && ` · max ${c.max_discount_percent}% off`})
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t bg-muted/30 p-3 space-y-2.5">
            <div className="flex items-center gap-2">
              <UserPlus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="sr-only">Customer</span>
              {online && customers.length > 0 ? (
                <select
                  value={customerId ?? ""}
                  onChange={(e) => {
                    const id = e.target.value || null;
                    setCustomerId(id);
                    const c = id ? customers.find((x) => x.id === id) : null;
                    setCustomer(c?.name ?? "");
                  }}
                  className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="">Walk-in / no customer</option>
                  {customers.map((c) => {
                    const avail = c.credit_limit > 0 ? c.credit_limit - c.balance : null;
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name}{c.phone ? ` — ${c.phone}` : ""}{avail !== null ? ` (credit avail Ksh ${avail.toLocaleString()})` : ""}
                      </option>
                    );
                  })}
                </select>
              ) : (
                <Input placeholder="Customer name (optional)" value={customer} onChange={(e) => setCustomer(e.target.value)} />
              )}
              {selectedCustomer && (
                 <p className="whitespace-nowrap text-[10px] text-muted-foreground">
                  Bal: Ksh {selectedCustomer.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  {selectedCustomer.credit_limit > 0 && (
                    <> / Limit: Ksh {selectedCustomer.credit_limit.toLocaleString(undefined, { minimumFractionDigits: 2 })}</>
                  )}
                </p>
              )}
            </div>
            <div>
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Payment method</p>
              <div className="grid grid-cols-4 gap-1.5">
                {([
                  { id: "cash", label: "Cash", icon: Banknote },
                  { id: "card", label: "Card", icon: CreditCard },
                  { id: "mpesa", label: "M-Pesa", icon: Smartphone },
                  { id: "credit", label: "Credit", icon: Wallet },
                ] as const).map((m) => {
                  const disabled = m.id === "credit" && !online;
                  return (
                    <button
                      key={m.id}
                      disabled={disabled}
                      onClick={() => setPayment(m.id)}
                      className={`flex items-center justify-center gap-1 rounded-md border px-1.5 py-1.5 text-[11px] font-medium transition ${
                        payment === m.id ? "border-primary bg-accent text-accent-foreground" : "bg-card hover:border-primary/50"
                      } ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
                    >
                      <m.icon className="h-3.5 w-3.5" />
                      {m.label}
                    </button>
                  );
                })}
              </div>
              {payment === "credit" && !customerId && (
                <p className="mt-2 text-xs text-amber-600">Select a customer to charge on credit.</p>
              )}
            </div>

            {payment !== "credit" && (
              <div className="flex items-center gap-2">
                <label className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground" htmlFor="pos-amount-given">
                  Amount given
                </label>
                <Input
                  id="pos-amount-given"
                  className="h-8 flex-1"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amountGiven}
                  onChange={(e) => setAmountGiven(e.target.value)}
                />
                {hasPaid && (
                  <p className={`text-xs font-medium ${changeDue < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                    {changeDue < 0
                      ? `Short by Ksh ${Math.abs(changeDue).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
                      : `Balance / change: Ksh ${changeDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
                  </p>
                )}
              </div>
            )}
            {payment === "credit" && selectedCustomer && cart.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Total credit after this sale: Ksh {(Number(selectedCustomer.balance) + total).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </p>
            )}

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
              {payment === "credit" ? "Charge to account " : online ? "Charge " : "Queue offline "}
              Ksh {total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </Button>
          </div>
      </aside>
      </div>
      {cart.length > 0 && (
        <button
          onClick={() => document.getElementById("pos-cart")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-lg lg:hidden"
          style={{ boxShadow: "var(--shadow-elegant, 0 10px 25px rgba(0,0,0,0.2))" }}
        >
          <ShoppingCart className="h-4 w-4" />
          {cart.reduce((s, c) => s + c.quantity, 0)} · Ksh {total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </button>
      )}
      <ReceiptDialog
        data={receipt}
        open={!!receipt}
        onOpenChange={(v) => !v && setReceipt(null)}
        onNextCustomer={() => {
          setReceipt(null);
          setSearch("");
          toast.success("Ready for the next customer");
        }}
      />

    </div>
  );
}

