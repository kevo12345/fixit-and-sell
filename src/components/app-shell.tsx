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
  Menu, ScrollText, Building2, BookOpen, NotebookPen, TrendingUp, Scale, FileBarChart, UserCog, ShieldCheck,
  CalendarClock,
} from "lucide-react";
import { toast } from "sonner";
import { useOnline } from "@/hooks/use-online";
import { getQueue } from "@/lib/offline";
import { syncQueuedSales } from "@/lib/sync-queue";
import { AccessDenied } from "@/components/erp/access-denied";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

import { usePermissions } from "@/hooks/use-permissions";

type NavItem = { to: string; label: string; icon: typeof LayoutDashboard; module: string; highlight?: boolean };
const NAV: { label: string; items: NavItem[] }[] = [
  { label: "Overview", items: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, module: "dashboard" },
    { to: "/pos", label: "Open POS", icon: ShoppingCart, module: "pos", highlight: true },
  ]},
  { label: "Inventory", items: [
    { to: "/products", label: "Products", icon: Package, module: "products" },
    { to: "/stock-movements", label: "Stock Movements", icon: Boxes, module: "stock-movements" },
    { to: "/stock-adjustments", label: "Adjustments", icon: SlidersHorizontal, module: "stock-adjustments" },
    { to: "/stock-report", label: "Stock Report", icon: FileBarChart, module: "stock-report" },
    { to: "/batches", label: "Batches & Expiry", icon: CalendarClock, module: "batches" },
  ]},
  { label: "Purchasing", items: [
    { to: "/suppliers", label: "Suppliers", icon: Truck, module: "suppliers" },
    { to: "/purchase-orders", label: "Purchase Orders", icon: ClipboardList, module: "purchase-orders" },
  ]},
  { label: "Sales & CRM", items: [
    { to: "/sales", label: "Sales", icon: Receipt, module: "sales" },
    { to: "/quotations", label: "Quotations", icon: FileBarChart, module: "quotations" },
    { to: "/customers", label: "Customers", icon: Users, module: "customers" },
  ]},
  { label: "Finance", items: [
    { to: "/expenses", label: "Expenses", icon: Wallet, module: "expenses" },
    { to: "/chart-of-accounts", label: "Chart of Accounts", icon: BookOpen, module: "chart-of-accounts" },
    { to: "/journal", label: "General Journal", icon: NotebookPen, module: "journal" },
    { to: "/profit-loss", label: "Profit & Loss", icon: TrendingUp, module: "profit-loss" },
    { to: "/balance-sheet", label: "Balance Sheet", icon: Scale, module: "balance-sheet" },
  ]},
  { label: "Human Resources", items: [
    { to: "/employees", label: "Employees", icon: UserCog, module: "employees" },
    { to: "/role-permissions", label: "Role Permissions", icon: ShieldCheck, module: "role-permissions" },
  ]},
  { label: "System", items: [
    { to: "/branches", label: "Branches", icon: Building2, module: "branches" },
    { to: "/audit-log", label: "Audit Log", icon: ScrollText, module: "audit-log" },
    { to: "/platform-admins", label: "Platform Admin", icon: ShieldCheck, module: "platform-admins" },
    { to: "/settings", label: "Settings", icon: Settings, module: "settings" },
  ]},

];

export function AppShell({ children, module: requiredModule }: { children: ReactNode; module?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const online = useOnline();
  const perms = usePermissions();
  const visibleNav = NAV.map((s) => ({ ...s, items: s.items.filter((i) => !perms.ready || perms.can(i.module)) }))
    .filter((s) => s.items.length > 0);

  // Determine the module for the current route (explicit prop wins, fallback to nav match).
  const currentModule =
    requiredModule ??
    NAV.flatMap((s) => s.items).find(
      (i) => location.pathname === i.to || location.pathname.startsWith(i.to + "/"),
    )?.module;
  const denied = perms.ready && currentModule ? !perms.can(currentModule) : false;

  const [name, setName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [shopName, setShopName] = useState<string>("");
  const [pending, setPending] = useState(0);
  const [mobileNav, setMobileNav] = useState(false);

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

  const navContent = (onNavigate?: () => void) => (
    <nav className="flex-1 space-y-5 overflow-y-auto p-3">
      {visibleNav.map((section) => (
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
                onClick={onNavigate}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                    : item.highlight
                      ? "text-primary hover:bg-sidebar-accent font-medium"
                      : "hover:bg-sidebar-accent"
                }`}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-hidden border-r bg-sidebar text-sidebar-foreground md:flex">
        <div className="border-b p-4"><BrandLogo /></div>
        {navContent()}
        <div className="border-t p-4 text-xs text-muted-foreground">
          Developed &amp; Managed by <span className="font-medium text-foreground">Swafie Technologies</span>, © 2026
        </div>
      </aside>

      <Sheet open={mobileNav} onOpenChange={setMobileNav}>
        <SheetContent side="left" className="w-[17rem] bg-sidebar p-0 text-sidebar-foreground">
          <SheetHeader className="border-b p-4 text-left">
            <SheetTitle asChild><div><BrandLogo /></div></SheetTitle>
          </SheetHeader>
          <div className="flex h-[calc(100vh-4.5rem)] flex-col">{navContent(() => setMobileNav(false))}</div>
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center gap-2 border-b bg-card px-3 sm:gap-3 md:px-6">
          <Button variant="ghost" size="icon" className="shrink-0 md:hidden" onClick={() => setMobileNav(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </Button>
          <div className="hidden items-center gap-2 md:flex">
            <Store className="h-5 w-5 shrink-0 text-muted-foreground" />
            <span className="truncate text-sm font-medium">{shopName || "Your Shop"}</span>
          </div>
          <div className="relative mx-auto hidden w-full max-w-md sm:block">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search products, sales…" className="pl-9" />
          </div>
          <div className="flex-1 sm:hidden" />
          {online ? (
            <Badge variant="outline" className="hidden gap-1 border-green-300 text-green-700 lg:inline-flex">
              <Wifi className="h-3 w-3" /> Online
            </Badge>
          ) : (
            <Badge variant="outline" className="hidden gap-1 border-amber-300 bg-amber-50 text-amber-700 lg:inline-flex">
              <WifiOff className="h-3 w-3" /> Offline
            </Badge>
          )}
          {pending > 0 && (
            <Badge variant="outline" className="hidden gap-1 border-primary/40 text-primary sm:inline-flex">
              <CloudUpload className="h-3 w-3" /> {pending} to sync
            </Badge>
          )}
          <ThemeToggle />
          <Button variant="outline" size="sm" asChild className="shrink-0">
            <Link to="/pos"><ShoppingCart className="h-4 w-4 sm:mr-1.5" /> <span className="hidden sm:inline">Open POS</span></Link>
          </Button>
          <div className="hidden items-center gap-2 lg:flex">
            <div className="max-w-[10rem] text-right text-xs leading-tight">
              <div className="truncate font-medium">{name || "User"}</div>
              <div className="truncate text-muted-foreground">{email}</div>
            </div>
            <Button variant="ghost" size="icon" onClick={signOut} title="Sign out">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
          <Button variant="ghost" size="icon" onClick={signOut} title="Sign out" className="lg:hidden">
            <LogOut className="h-4 w-4" />
          </Button>
        </header>
        <main className="flex-1 overflow-auto">
          {denied ? (
            <AccessDenied role={perms.role} module={currentModule} />
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
