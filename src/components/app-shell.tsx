import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Receipt,
  Users,
  Settings,
  LogOut,
  Search,
  Store,
} from "lucide-react";
import { toast } from "sonner";

type NavItem = { to: string; label: string; icon: typeof LayoutDashboard; highlight?: boolean };
const NAV: { label: string; items: NavItem[] }[] = [
  { label: "Management", items: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/products", label: "Products", icon: Package },
    { to: "/sales", label: "Sales", icon: Receipt },
    { to: "/pos", label: "Open POS", icon: ShoppingCart, highlight: true },
  ]},
  { label: "More", items: [
    { to: "/customers", label: "Customers", icon: Users },
    { to: "/settings", label: "Settings", icon: Settings },
  ]},
];

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [name, setName] = useState<string>("");
  const [email, setEmail] = useState<string>("");

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      setEmail(data.user.email ?? "");
      const { data: p } = await supabase.from("profiles").select("full_name").eq("id", data.user.id).maybeSingle();
      setName(p?.full_name ?? data.user.email?.split("@")[0] ?? "");
    });
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    toast.success("Signed out");
    navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex">
        <div className="border-b p-4"><BrandLogo /></div>
        <nav className="flex-1 space-y-6 overflow-y-auto p-3">
          {NAV.map((section) => (
            <div key={section.label}>
              <p className="mb-1 px-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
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
            <span className="text-sm font-medium">Swafie Hardware &amp; Electronics</span>
          </div>
          <div className="relative mx-auto w-full max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search products, sales…" className="pl-9" />
          </div>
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
