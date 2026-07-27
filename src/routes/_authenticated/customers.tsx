import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Users } from "lucide-react";

export const Route = createFileRoute("/_authenticated/customers")({
  head: () => ({
    meta: [
      { title: "Customers — Stockwise POS" },
      { name: "description", content: "Manage your customer directory." },
    ],
  }),
  component: () => (
    <AppShell>
      <div className="mx-auto max-w-2xl p-12 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <Users className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-semibold">Customers</h1>
        <p className="mt-2 text-muted-foreground">
          A dedicated customer directory is coming. For now, add a customer name at checkout in the POS.
        </p>
        <Button className="mt-6" asChild><Link to="/pos">Go to POS</Link></Button>
      </div>
    </AppShell>
  ),
});
