import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BrandLogo } from "@/components/brand-logo";
import { WhatsAppChat } from "@/components/whatsapp-chat";
import { Button } from "@/components/ui/button";
import {
  ShoppingCart, Package, BarChart3, ShieldCheck, WifiOff, Store,
  Boxes, Truck, Users, Wallet, Receipt, ScanLine, Building2, UserCog,
  Utensils, Pill, ShoppingBasket, Wrench, Warehouse, Briefcase, CheckCircle2, XCircle,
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
                <Button asChild><Link to="/signup">Create account</Link></Button>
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
              <Link to={signedIn ? "/pos" : "/signup"}>{signedIn ? "Open POS" : "Create account"}</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href="#pricing">See packages</a>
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

        {/* ERP Modules */}
        <section className="mt-24">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight md:text-4xl">Everything you need, in one system</h2>
            <p className="mt-3 text-muted-foreground">
              Modules that work together out of the box — no extra plugins, no per-module fees.
            </p>
          </div>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: ShoppingCart, title: "Point of Sale", body: "Fast checkout, barcode scanning, split payments, credit sales and printable/PDF receipts." },
              { icon: Boxes, title: "Inventory & Stock", body: "Multi-warehouse stock, reorder points, low-stock alerts, adjustments and full movement history." },
              { icon: Truck, title: "Purchases & Suppliers", body: "Purchase orders, goods-received workflow and supplier balances posted straight to the ledger." },
              { icon: Users, title: "Customers & CRM", body: "Customer profiles, credit limits, running balances and payment tracking." },
              { icon: Wallet, title: "Accounting", body: "Double-entry ledger, chart of accounts, P&L and balance sheet — auto-posted from every sale and expense." },
              { icon: Receipt, title: "Expenses", body: "Log operating expenses by category, branch and payment method with receipts attached." },
              { icon: Building2, title: "Branches & Warehouses", body: "Run multiple outlets from one account with per-branch stock and reporting." },
              { icon: UserCog, title: "HR & Roles", body: "Manage employees and control what each role can see with per-module permissions." },
              { icon: BarChart3, title: "Reports & Dashboard", body: "Daily/weekly/monthly KPIs for sales, purchases, expenses and returns at a glance." },
            ].map((m) => (
              <div key={m.title} className="rounded-xl border bg-card p-5" style={{ boxShadow: "var(--shadow-card)" }}>
                <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <m.icon className="h-5 w-5" />
                </div>
                <h3 className="font-semibold">{m.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{m.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Industry outcomes */}
        <section className="mt-24">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight md:text-4xl">Built for your industry</h2>
            <p className="mt-3 text-muted-foreground">
              Real outcomes for the businesses that run on Stockwise every day.
            </p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {[
              {
                icon: Store,
                title: "Retail shops",
                outcomes: [
                  "Ring up sales in seconds with barcode scanning",
                  "Automatic stock deductions and low-stock alerts",
                  "Daily sales, top products and cashier reports",
                ],
              },
              {
                icon: Warehouse,
                title: "Wholesale & distributors",
                outcomes: [
                  "Credit sales with customer credit limits & statements",
                  "Purchase orders and supplier balances in one place",
                  "Multi-warehouse stock across branches",
                ],
              },
              {
                icon: Utensils,
                title: "Restaurants & cafés",
                outcomes: [
                  "Fast order taking with category-based menus",
                  "Split payments — cash, card, mobile money",
                  "Track ingredient stock and cut waste",
                ],
              },
              {
                icon: Pill,
                title: "Pharmacies",
                outcomes: [
                  "Batch-friendly stock with reorder points",
                  "Controlled price edits and discount limits per product",
                  "Auditable sales history for compliance",
                ],
              },
              {
                icon: ShoppingBasket,
                title: "Supermarkets",
                outcomes: [
                  "Thousands of SKUs with instant barcode lookup",
                  "Multiple cashiers, tills and branches",
                  "Live P&L and expense tracking",
                ],
              },
              {
                icon: Wrench,
                title: "Hardware stores",
                outcomes: [
                  "Handle mixed units, variants and bulk pricing",
                  "Supplier POs and receiving in the same flow",
                  "Customer accounts for contractor credit",
                ],
              },
              {
                icon: Briefcase,
                title: "Service businesses",
                outcomes: [
                  "Invoice customers and record payments",
                  "Track expenses and profitability per job",
                  "Manage staff roles and access",
                ],
              },
              {
                icon: ScanLine,
                title: "Any growing business",
                outcomes: [
                  "Start on one till, scale to many branches",
                  "Works offline — sales sync when you're back online",
                  "One account, one price, every module included",
                ],
              },
            ].map((i) => (
              <div key={i.title} className="rounded-xl border bg-card p-6" style={{ boxShadow: "var(--shadow-card)" }}>
                <div className="flex items-center gap-3">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                    <i.icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-lg font-semibold">{i.title}</h3>
                </div>
                <ul className="mt-4 space-y-2">
                  {i.outcomes.map((o) => (
                    <li key={o} className="flex items-start gap-2 text-sm text-muted-foreground">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <span>{o}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-12 flex justify-center">
            <Button size="lg" asChild>
              <Link to={signedIn ? "/dashboard" : "/signup"}>
                {signedIn ? "Go to dashboard" : "Create your account"}
              </Link>
            </Button>
          </div>
        </section>

        {/* Packages & pricing */}
        <section id="pricing" className="mt-24 scroll-mt-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight md:text-4xl">Packages &amp; pricing</h2>
            <p className="mt-3 text-muted-foreground">
              Simple monthly pricing in Kenyan Shillings. Create an account and Swafie Tech Ltd activates it for you.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            {/* Starter */}
            <div className="flex flex-col rounded-2xl border bg-card p-6" style={{ boxShadow: "var(--shadow-card)" }}>
              <h3 className="text-lg font-semibold">Starter</h3>
              <p className="mt-1 text-sm text-muted-foreground">For a single shop running one till.</p>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="text-4xl font-bold">KSh 1,500</span>
                <span className="text-sm text-muted-foreground">/ month</span>
              </div>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {[
                  "Point of Sale & printable receipts",
                  "Products & inventory management",
                  "Stock movements & adjustments",
                  "Stock valuation reports",
                  "Expenses tracking",
                  "One user account",
                ].map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{f}</span>
                  </li>
                ))}
                {[
                  "Employee management",
                  "Profit & loss and balance sheet",
                  "Chart of accounts & journal",
                  "Customer accounts & credit",
                  "Quotations",
                  "Multiple branches",
                  "M-Pesa payment integration",
                ].map((f) => (

                  <li key={f} className="flex items-start gap-2 text-muted-foreground">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 opacity-60" />
                    <span className="line-through">{f}</span>
                  </li>
                ))}
              </ul>
              <Button className="mt-6 w-full" variant="outline" asChild>
                <Link to="/signup" search={{ plan: "starter" }}>Choose Starter</Link>
              </Button>
            </div>

            {/* Premium */}
            <div className="flex flex-col rounded-2xl border bg-card p-6" style={{ boxShadow: "var(--shadow-card)" }}>
              <h3 className="text-lg font-semibold">Premium</h3>
              <p className="mt-1 text-sm text-muted-foreground">The complete ERP for a single-location business.</p>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="text-4xl font-bold">KSh 3,500</span>
                <span className="text-sm text-muted-foreground">/ month</span>
              </div>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {[
                  "Everything in Starter",
                  "Multiple users with roles & permissions",
                  "Employee management (HR)",
                  "Profit & loss and balance sheet",
                  "Chart of accounts & general journal",
                  "Customer accounts, credit limits & statements",
                  "Quotations (PDF & thermal printing)",
                  "Suppliers & purchase orders",
                  "Batch & expiry tracking",
                ].map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{f}</span>
                  </li>
                ))}
                {["Multiple branches & stores", "M-Pesa payment integration"].map((f) => (
                  <li key={f} className="flex items-start gap-2 text-muted-foreground">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 opacity-60" />
                    <span className="line-through">{f}</span>
                  </li>
                ))}
              </ul>
              <Button className="mt-6 w-full" variant="outline" asChild>
                <Link to="/signup" search={{ plan: "premium" }}>Choose Premium</Link>
              </Button>
            </div>

            {/* Business Pro */}
            <div className="relative flex flex-col rounded-2xl border-2 border-primary bg-card p-6" style={{ boxShadow: "var(--shadow-card)" }}>
              <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">
                Most popular
              </span>
              <h3 className="text-lg font-semibold">Business Pro</h3>
              <p className="mt-1 text-sm text-muted-foreground">Multi-branch businesses that take M-Pesa payments.</p>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="text-4xl font-bold">KSh 5,000</span>
                <span className="text-sm text-muted-foreground">/ month</span>
              </div>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {[
                  "Everything in Premium",
                  "M-Pesa payments at the till (STK push)",
                  "Automatic payment confirmation on receipts",
                  "Multiple branches & stores",
                  "Stock transfers between branches",
                  "Per-branch sales & stock reports",
                ].map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Button className="mt-6 w-full" asChild>
                <Link to="/signup" search={{ plan: "business_pro" }}>Choose Business Pro</Link>
              </Button>
            </div>


            {/* Enterprise */}
            <div className="flex flex-col rounded-2xl border bg-card p-6" style={{ boxShadow: "var(--shadow-card)" }}>
              <h3 className="text-lg font-semibold">Enterprise</h3>
              <p className="mt-1 text-sm text-muted-foreground">Chains, distributors and custom setups.</p>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="text-4xl font-bold">Request a quote</span>
              </div>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {[
                  "Everything in Business Pro",

                  "Unlimited branches, stores and users",
                  "Custom workflows & integrations",
                  "Data migration and onboarding",
                  "Staff training and priority support",
                  "Dedicated account manager",
                ].map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Button className="mt-6 w-full" variant="outline" asChild>
                <Link to="/signup" search={{ plan: "enterprise" }}>Request a quote</Link>
              </Button>
            </div>
          </div>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Every new account is reviewed and activated by Swafie Tech Ltd before the first sign-in.
          </p>
        </section>
      </main>



      <footer className="border-t bg-card">
        <div className="mx-auto max-w-6xl px-6 py-6 text-sm text-muted-foreground">
          Developed and Managed by <span className="font-medium text-foreground">Swafie Tech Ltd</span>. Contact{" "}
          <a href="tel:+254758499393" className="font-medium text-foreground hover:underline">0758499393</a> · © 2026
        </div>
      </footer>
      <WhatsAppChat />
    </div>
  );
}
