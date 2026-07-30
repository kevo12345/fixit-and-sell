import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PackageCheck, ArrowLeft } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/purchase-orders/$id")({
  head: () => ({ meta: [{ title: "Purchase Order — Stockwise ERP" }, { name: "description", content: "Purchase order details" }] }),
  component: PODetail,
});

function PODetail() {
  const { id } = Route.useParams();
  const nav = useNavigate();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["po", id],
    queryFn: async () => {
      const [{ data: po, error }, { data: items }] = await Promise.all([
        supabase.from("purchase_orders").select("*, supplier:supplier_id(name, phone, email)").eq("id", id).maybeSingle(),
        supabase.from("purchase_order_items").select("*").eq("purchase_order_id", id).order("created_at"),
      ]);
      if (error) throw error;
      return { po, items: items ?? [] };
    },
  });

  const receive = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("receive_purchase_order", { _po_id: id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Received — stock updated"); qc.invalidateQueries(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const po = data?.po;
  const items = data?.items ?? [];

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 md:p-8">
        <Button variant="ghost" size="sm" onClick={() => nav({ to: "/purchase-orders" })}><ArrowLeft className="mr-1 h-4 w-4" /> Back</Button>
        {isLoading || !po ? (
          <p className="text-muted-foreground">Loading…</p>
        ) : (
          <>
            <PageHeader
              title={po.po_number}
              description={`Ordered ${new Date(po.order_date).toLocaleDateString()} • Supplier: ${(po as { supplier?: { name?: string } }).supplier?.name ?? "—"}`}
              actions={
                <>
                  <Badge variant="outline" className="capitalize">{po.status}</Badge>
                  {po.status !== "received" && po.status !== "cancelled" && (
                    <Button onClick={() => receive.mutate()} disabled={receive.isPending}>
                      <PackageCheck className="mr-1.5 h-4 w-4" /> Mark as Received
                    </Button>
                  )}
                </>
              }
            />

            <div className="overflow-x-auto rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
              <table className="w-full min-w-[680px] text-sm">
                <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Product</th><th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3 text-right">Unit cost</th><th className="px-4 py-3 text-right">Subtotal</th>
                    <th className="px-4 py-3 text-right">Received</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {items.map((i) => (
                    <tr key={i.id}>
                      <td className="px-4 py-3 font-medium">{i.product_name}</td>
                      <td className="px-4 py-3 text-right">{Number(i.quantity)}</td>
                      <td className="px-4 py-3 text-right">Ksh {Number(i.unit_cost).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                      <td className="px-4 py-3 text-right font-semibold">Ksh {Number(i.subtotal).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                      <td className="px-4 py-3 text-right">{Number(i.received_qty)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t bg-muted/40">
                  <tr>
                    <td className="px-4 py-3 font-semibold" colSpan={3}>Total</td>
                    <td className="px-4 py-3 text-right text-base font-bold" colSpan={2}>
                      Ksh {Number(po.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {po.notes && <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Notes:</span> {po.notes}</p>}
          </>
        )}
      </div>
    </AppShell>
  );
}
