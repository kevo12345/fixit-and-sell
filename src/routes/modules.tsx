import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/brand-logo";
import {
  ShoppingCart, Package, Truck, Users, Wallet, Receipt, Building2,
  UserCog, BarChart3, FileText, WifiOff, ScanLine, ShieldCheck,
  Boxes, Briefcase, Store, CheckCircle2, ArrowLeft,
} from "lucide-react";

export const Route = createFileRoute("/modules")({
  head: () => ({
    meta: [
      { title: "Stockwise Modules — Complete POS & ERP Feature List" },
      {
        name: "description",
        content:
          "Explore every module in Stockwise by Swafie Tech Ltd: POS, inventory, purchases, CRM, accounting, expenses, branches, HR, reports, quotations, offline mode, and more.",
      },
      { property: "og:title", content: "Stockwise Modules — Complete POS & ERP Feature List" },
      {
        property: "og:description",
        content:
          "Explore every module in Stockwise by Swafie Tech Ltd: POS, inventory, purchases, CRM, accounting, expenses, branches, HR, reports, quotations, offline mode, and more.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ModulesPage,
});

const modules = [
  {
    icon: ShoppingCart,
    title: "Point of Sale (POS)",
    summary: "Fast, responsive checkout for tills, tablets, and phones.",
    features: [
      "Barcode scanning with optional admin toggle",
      "Cash, card, M-Pesa, and credit sales",
      "Split payments and amount-given / change calculation",
      "Customer credit sales with running balance",
      "Mobile-responsive cart and payment grid",
    ],
  },
  {
    icon: Package,
    title: "Inventory & Stock",
    summary: "Live stock control with reorder points and alerts.",
    features: [
      "Product catalog with categories, SKUs, barcodes, and units",
      "Multi-warehouse / multi-branch stock tracking",
      "Reorder points and low-stock alerts",
      "Stock adjustments and stock movement history",
      "Stock valuation reports (available, all, per product)",
    ],
  },
  {
    icon: Truck,
    title: "Purchases & Suppliers",
    summary: "Procurement workflow from order to goods received.",
    features: [
      "Supplier directory with edit/delete actions",
      "Purchase orders (PO) creation and status tracking",
      "Receive PO workflow to update stock automatically",
      "Supplier balances posted to the ledger",
      "Restock suggestions from low-stock alerts",
    ],
  },
  {
    icon: Users,
    title: "Customers & CRM",
    summary: "Customer profiles, credit limits, and statements.",
    features: [
      "Customer profiles and contact records",
      "Credit limits and running balances",
      "Payment tracking and credit history",
      "Customer statements for credit accounts",
      "Sales linked to customer records",
    ],
  },
  {
    icon: Wallet,
    title: "Accounting",
    summary: "Double-entry ledger and financial reports.",
    features: [
      "Automatic journal entries from sales, purchases, and expenses",
      "Chart of accounts management",
      "Profit & Loss report",
      "Balance Sheet report",
      "Journal entries and ledger drill-down",
    ],
  },
  {
    icon: Receipt,
    title: "Expenses",
    summary: "Record and categorize operating expenses.",
    features: [
      "Expense logging by category, branch, and payment method",
      "Receipt attachment support",
      "Manager-controlled edit/delete permissions",
      "Expense flows posted to the ledger",
      "Expense reporting by period",
    ],
  },
  {
    icon: Building2,
    title: "Branches & Warehouses",
    summary: "Run multiple outlets from one account.",
    features: [
      "Create and manage branches and warehouses",
      "Per-branch stock levels and transfers",
      "Branch-based sales and purchase tracking",
      "Consolidated or branch-filtered reports",
      "Role-scoped branch access",
    ],
  },
  {
    icon: UserCog,
    title: "HR & Roles",
    summary: "Employees, roles, and module-level permissions.",
    features: [
      "Add employees and link them to login accounts",
      "Role-based access control (RBAC) per module",
      "Automatic role sync on sign-in",
      "Route-level permission guards (URL bypass protection)",
      "Friendly access-denied page with admin contacts",
    ],
  },
  {
    icon: BarChart3,
    title: "Reports & Dashboard",
    summary: "KPIs and operational reports at a glance.",
    features: [
      "Admin dashboard with 16 KPI cards",
      "Sales report with date/time, cashier, product, and payment filters",
      "Search sales by receipt number, product, or customer",
      "Daily sales thermal-printable report",
      "Stock, purchase, and expense reports",
    ],
  },
  {
    icon: FileText,
    title: "Quotations",
    summary: "Create and print customer quotations.",
    features: [
      "Quotation creation with line items",
      "PDF download for quotations",
      "80mm thermal printer support for quotations",
      "Convert quotations to sales (manual workflow)",
      "Quotation history and tracking",
    ],
  },
  {
    icon: WifiOff,
    title: "Offline Mode",
    summary: "Keep selling even when the internet drops.",
    features: [
      "Catalog cached locally on the device",
      "Sales queued when offline",
      "Automatic sync when connection returns",
      "Local stock decrement during offline sales",
      "Works on phones, tablets, and desktops",
    ],
  },
  {
    icon: ScanLine,
    title: "Receipts & Invoicing",
    summary: "Printable receipts and downloadable invoices.",
    features: [
      "80mm thermal receipt printing",
      "PDF invoice/receipt download",
      "Live receipt settings preview",
      "Customizable shop header and footer",
      "Amount paid, change due, and credit balance on receipts",
    ],
  },
  {
    icon: ShieldCheck,
    title: "SaaS & Security",
    summary: "Multi-tenant, secure, and admin-controlled access.",
    features: [
      "One account per shop with isolated data (RLS)",
      "Super admin can assign users to shops",
      "Admin-only account creation (no public sign-up)",
      "Google sign-in restricted to pre-approved accounts",
      "Security-scanned policies and audit logging",
    ],
  },
  {
    icon: Boxes,
    title: "Product Management",
    summary: "Full product and catalog control.",
    features: [
      "Add/edit products with pricing, stock, and units",
      "Category management",
      "Duplicate prevention by shop",
      "Admin controls for price editing and discount limits",
      "Bulk CSV import tools",
    ],
  },
];

function ModulesPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <BrandLogo />
          <Button variant="outline" size="sm" asChild>
            <Link to="/">
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Back home
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-16">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">
            <Store className="h-3.5 w-3.5" /> Stockwise by Swafie Tech Ltd
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-foreground md:text-5xl">
            Every module in Stockwise
          </h1>
          <p className="mt-4 text-lg text-muted-foreground">
            A quick-reference guide to the complete POS & ERP system for retail,
            wholesale, restaurants, pharmacies, supermarkets, hardware stores, and service businesses.
          </p>
        </div>

        <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {modules.map((m) => (
            <div
              key={m.title}
              className="flex flex-col rounded-xl border bg-card p-6"
              style={{ boxShadow: "var(--shadow-card)" }}
            >
              <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <m.icon className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-semibold">{m.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{m.summary}</p>
              <ul className="mt-4 flex-1 space-y-2">
                {m.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-muted-foreground">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-16 rounded-2xl border bg-card p-8 text-center" style={{ boxShadow: "var(--shadow-card)" }}>
          <h2 className="text-2xl font-bold tracking-tight">Need a tailored demo?</h2>
          <p className="mx-auto mt-2 max-w-xl text-muted-foreground">
            Swafie Tech Ltd can configure Stockwise to fit your shop's exact workflow —
            from hardware and electronics to pharmacies, restaurants, and supermarkets.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button size="lg" asChild>
              <Link to="/auth">Start free</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link to="/">Back to home</Link>
            </Button>
          </div>
        </div>
      </main>

      <footer className="border-t bg-card">
        <div className="mx-auto max-w-6xl px-6 py-6 text-sm text-muted-foreground">
          Developed &amp; Managed by{" "}
          <span className="font-medium text-foreground">Swafie Technologies</span>, © 2026
        </div>
      </footer>
    </div>
  );
}
