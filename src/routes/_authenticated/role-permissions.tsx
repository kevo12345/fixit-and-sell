import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Checkbox } from "@/components/ui/checkbox";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { refreshPermissions } from "@/hooks/use-permissions";

export const Route = createFileRoute("/_authenticated/role-permissions")({
  head: () => ({ meta: [{ title: "Role Permissions — Stockwise ERP" }, { name: "description", content: "Control which modules each role can access." }] }),
  component: RolePermissions,
});

const ROLES = ["admin", "manager", "accountant", "seller", "cashier", "viewer"] as const;

const MODULES: { key: string; label: string; group: string }[] = [
  { key: "dashboard", label: "Dashboard", group: "Overview" },
  { key: "pos", label: "POS", group: "Overview" },
  { key: "pos-price-edit", label: "POS: Edit selling price", group: "Overview" },
  { key: "products", label: "Products", group: "Inventory" },
  { key: "stock-movements", label: "Stock Movements", group: "Inventory" },
  { key: "stock-adjustments", label: "Stock Adjustments", group: "Inventory" },
  { key: "stock-report", label: "Stock Report", group: "Inventory" },
  { key: "batches", label: "Batches & Expiry", group: "Inventory" },
  { key: "suppliers", label: "Suppliers", group: "Purchasing" },
  { key: "purchase-orders", label: "Purchase Orders", group: "Purchasing" },
  { key: "sales", label: "Sales", group: "Sales & CRM" },
  { key: "customers", label: "Customers", group: "Sales & CRM" },
  { key: "expenses", label: "Expenses", group: "Finance" },
  { key: "chart-of-accounts", label: "Chart of Accounts", group: "Finance" },
  { key: "journal", label: "General Journal", group: "Finance" },
  { key: "profit-loss", label: "Profit & Loss", group: "Finance" },
  { key: "balance-sheet", label: "Balance Sheet", group: "Finance" },
  { key: "branches", label: "Branches", group: "System" },
  { key: "audit-log", label: "Audit Log", group: "System" },
  { key: "employees", label: "Employees (HR)", group: "HR" },
  { key: "role-permissions", label: "Role Permissions", group: "HR" },
  { key: "settings", label: "Settings", group: "System" },
];

type Row = { role: string; module: string };

function RolePermissions() {
  const qc = useQueryClient();

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["role-modules"],
    queryFn: async () => {
      const { data, error } = await supabase.from("role_modules").select("role, module");
      if (error) throw error;
      return data as Row[];
    },
  });

  const set = new Set(rows.map((r) => `${r.role}:${r.module}`));

  const toggle = useMutation({
    mutationFn: async ({ role, module, on }: { role: string; module: string; on: boolean }) => {
      if (on) {
        const { data: userData } = await supabase.auth.getUser();
        const { data: profile } = await supabase.from("profiles").select("shop_id").eq("id", userData.user!.id).single();
        const { error } = await supabase.from("role_modules").insert({
          shop_id: (profile as { shop_id: string }).shop_id,
          role: role as (typeof ROLES)[number],
          module,
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.from("role_modules").delete().eq("role", role as (typeof ROLES)[number]).eq("module", module);
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      qc.invalidateQueries({ queryKey: ["role-modules"] });
      await refreshPermissions();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const groups = Array.from(new Set(MODULES.map((m) => m.group)));

  return (
    <AppShell>
      <PageHeader icon={ShieldCheck} title="Role Permissions" description="Choose which modules each role can see in the sidebar." />
      <div className="p-4 sm:p-6">
        <div className="overflow-x-auto rounded-md border">
          <table className="min-w-full text-sm">
            <thead className="sticky top-0 bg-background">
              <tr>
                <th className="p-3 text-left bg-background">Module</th>
                {ROLES.map((r) => (
                  <th key={r} className="p-3 text-center capitalize bg-background">{r}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading && (<tr><td colSpan={ROLES.length + 1} className="p-6 text-center text-muted-foreground">Loading…</td></tr>)}
              {groups.map((g) => (
                <>
                  <tr key={"g-" + g} className="bg-muted/40">
                    <td colSpan={ROLES.length + 1} className="p-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g}</td>
                  </tr>
                  {MODULES.filter((m) => m.group === g).map((m) => (
                    <tr key={m.key} className="border-t">
                      <td className="p-3">{m.label} <span className="text-xs text-muted-foreground">({m.key})</span></td>
                      {ROLES.map((r) => {
                        const on = set.has(`${r}:${m.key}`);
                        const isAdmin = r === "admin";
                        return (
                          <td key={r} className="p-3 text-center">
                            <Checkbox
                              checked={isAdmin ? true : on}
                              disabled={isAdmin || toggle.isPending}
                              onCheckedChange={(v) => toggle.mutate({ role: r, module: m.key, on: !!v })}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Admins always have access to every module. Changes take effect immediately for signed-in employees on next page load.</p>
      </div>
    </AppShell>
  );
}
