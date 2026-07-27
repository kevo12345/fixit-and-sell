import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import {
  ShoppingCart, Package, BarChart3, ShieldCheck, WifiOff, Store,
  Boxes, Truck, Users, Wallet, Receipt, ScanLine, Building2, UserCog,
  Utensils, Pill, ShoppingBasket, Wrench, Warehouse, Briefcase, CheckCircle2,
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Stockwise — Cloud POS & ERP for Businesses of Every Size" },
      {
        name: "description",
        content:
          "A complete business management solution for retail, wholesale, restaurants, pharmacies, supermarkets, hardware stores, service businesses, and more. Works offline, syncs when you're back. By Swafie Tech Ltd.",
      },
      { property: "og:title", content: "Stockwise — Cloud POS & ERP for Businesses of Every Size" },
      { property: "og:description", content: "A complete business management solution for retail, wholesale, restaurants, pharmacies, supermarkets, hardware stores, service businesses, and more. Works offline, syncs when you're back. By Swafie Tech Ltd." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const navigate = useNavigate();
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSignedIn(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <BrandLogo />
          <div className="flex items-center gap-2">
            {signedIn ? (
              <Button onClick={() => navigate({ to: "/dashboard" })}>Open dashboard</Button>
            ) : (
              <>
                <Button variant="ghost" asChild><Link to="/auth">Sign in</Link></Button>
                <Button asChild><Link to="/auth">Get started</Link></Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-20">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">
            <ShieldCheck className="h-3.5 w-3.5" /> By Swafie Tech Ltd
          </div>
          <h1 className="text-5xl font-bold tracking-tight text-foreground md:text-6xl">
            Cloud POS &amp; ERP for Businesses of Every Size
          </h1>
          <p className="mt-5 text-lg text-muted-foreground">
            A complete business management solution for retail, wholesale, restaurants,
            pharmacies, supermarkets, hardware stores, service businesses, and more.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Button size="lg" asChild>
              <Link to={signedIn ? "/pos" : "/auth"}>{signedIn ? "Open POS" : "Start free"}</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link to={signedIn ? "/dashboard" : "/auth"}>View dashboard</Link>
            </Button>
          </div>
        </div>

        <div className="mt-20 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Store, title: "Your own shop", body: "Sign up and get an isolated workspace — categories, products and sales stay private to your shop." },
            { icon: WifiOff, title: "Works offline", body: "Keep selling when the internet drops. Sales queue on the device and sync automatically when you're back." },
            { icon: Package, title: "Live inventory", body: "Stock ticks down with every sale, online or off. Low-stock alerts before you run out." },
            { icon: BarChart3, title: "Sales insights", body: "See daily totals, top items and cashier performance at a glance." },
          ].map((f) => (
            <div key={f.title} className="rounded-xl border bg-card p-6" style={{ boxShadow: "var(--shadow-card)" }}>
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="border-t bg-card">
        <div className="mx-auto max-w-6xl px-6 py-6 text-sm text-muted-foreground">
          Developed &amp; Managed by <span className="font-medium text-foreground">Swafie Technologies</span>, © 2026
        </div>
      </footer>
    </div>
  );
}
