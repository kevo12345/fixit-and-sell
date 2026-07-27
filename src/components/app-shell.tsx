import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  LayoutDashboard, Package, ShoppingCart, Receipt, Users, Settings, LogOut, Search, Store,
  Wifi, WifiOff, CloudUpload, Truck, ClipboardList, Boxes, SlidersHorizontal, Wallet,
  ScrollText, Building2, BookOpen, NotebookPen, TrendingUp, Scale, FileBarChart,
} from "lucide-react";
import { toast } from "sonner";
import { useOnline } from "@/hooks/use-online";
import { getQueue } from "@/lib/offline";
import { syncQueuedSales } from "@/lib/sync-queue";

type NavItem = { to: string; label: string; icon: typeof LayoutDashboard; highlight?: boolean };
const NAV: { label: string; items: NavItem[] }[] = [
  { label: "Overview", items: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/pos", label: "Open POS", icon: ShoppingCart, highlight: true },
  ]},
  { label: "Inventory", items: [
    { to: "/products", label: "Products", icon: Package },
    { to: "/stock-movements", label: "Stock Movements", icon: Boxes },
    { to: "/stock-adjustments", label: "Adjustments", icon: SlidersHorizontal },
    { to: "/stock-report", label: "Stock Report", icon: FileBarChart },
  ]},
  { label: "Purchasing", items: [
    { to: "/suppliers", label: "Suppliers", icon: Truck },
    { to: "/purchase-orders", label: "Purchase Orders", icon: ClipboardList },
  ]},
  { label: "Sales & CRM", items: [
    { to: "/sales", label: "Sales", icon: Receipt },
    { to: "/customers", label: "Customers", icon: Users },
  ]},
  { label: "Finance", items: [
    { to: "/expenses", label: "Expenses", icon: Wallet },
    { to: "/chart-of-accounts", label: "Chart of Accounts", icon: BookOpen },
    { to: "/journal", label: "General Journal", icon: NotebookPen },
    { to: "/profit-loss", label: "Profit & Loss", icon: TrendingUp },
    { to: "/balance-sheet", label: "Balance Sheet", icon: Scale },
  ]},
  { label: "System", items: [
    { to: "/branches", label: "Branches", icon: Building2 },
    { to: "/audit-log", label: "Audit Log", icon: ScrollText },
    { to: "/settings", label: "Settings", icon: Settings },
  ]},
];

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const online = useOnline();
  const [name, setName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [shopName, setShopName] = useState<string>("");
  const [pending, setPending] = useState(0);

  const refreshPending = async () => setPending((await getQueue()).length);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      setEmail(data.user.email ?? "");
      const { data: p } = await supabase
        .from("profiles")
        .select("full_name, shop_id, shops:shop_id(name)")
        .eq("id", data.user.id)
        .maybeSingle();
      setName(p?.full_name ?? data.user.email?.split("@")[0] ?? "");
      const shop = (p as { shops?: { name?: string } | null } | null)?.shops;
      setShopName(shop?.name ?? "");
    });
    void refreshPending();
  }, []);

  useEffect(() => {
    if (!online) return;
    void (async () => {
      const before = (await getQueue()).length;
      if (before === 0) return;
      const { synced, failed } = await syncQueuedSales();
      if (synced > 0) toast.success(`Synced ${synced} offline sale${synced === 1 ? "" : "s"}`);
      if (failed > 0) toast.warning(`${failed} sale${failed === 1 ? "" : "s"} still pending`);
      await refreshPending();
    })();
  }, [online]);

  const signOut = async () => {
    await supabase.auth.signOut();
    toast.success("Signed out");
    navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex">
        <div className="border-b p-4"><BrandLogo /></div>
        <nav className="flex-1 space-y-5 overflow-y-auto p-3">
          {NAV.map((section) => (
            <div key={section.label}>
              <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {section.label}
              </p>
              {section.items.map((item) => {
                const active = location.pathname === item.to || location.pathname.startsWith(item.to + "/");
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                      active
                        ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                        : item.highlight
                          ? "text-primary hover:bg-sidebar-accent font-medium"
                          : "hover:bg-sidebar-accent"
                    }`}
                  >
                    <item.icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="border-t p-4 text-xs text-muted-foreground">
          Developed &amp; Managed by <span className="font-medium text-foreground">Swafie Technologies</span>, © 2026
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center gap-3 border-b bg-card px-4 md:px-6">
          <div className="hidden items-center gap-2 md:flex">
            <Store className="h-5 w-5 text-muted-foreground" />
            <span className="text-sm font-medium">{shopName || "Your Shop"}</span>
          </div>
          <div className="relative mx-auto w-full max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search products, sales…" className="pl-9" />
          </div>
          {online ? (
            <Badge variant="outline" className="hidden gap-1 border-green-300 text-green-700 md:inline-flex">
              <Wifi className="h-3 w-3" /> Online
            </Badge>
          ) : (
            <Badge variant="outline" className="hidden gap-1 border-amber-300 bg-amber-50 text-amber-700 md:inline-flex">
              <WifiOff className="h-3 w-3" /> Offline
            </Badge>
          )}
          {pending > 0 && (
            <Badge variant="outline" className="gap-1 border-primary/40 text-primary">
              <CloudUpload className="h-3 w-3" /> {pending} to sync
            </Badge>
          )}
          <ThemeToggle />
          <Button variant="outline" size="sm" asChild>
            <Link to="/pos"><ShoppingCart className="mr-1.5 h-4 w-4" /> Open POS</Link>
          </Button>
          <div className="hidden items-center gap-2 md:flex">
            <div className="text-right text-xs leading-tight">
              <div className="font-medium">{name || "User"}</div>
              <div className="text-muted-foreground">{email}</div>
            </div>
            <Button variant="ghost" size="icon" onClick={signOut} title="Sign out">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>
        <main className="flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}
