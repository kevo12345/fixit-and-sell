import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { ScrollText } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/audit-log")({
  head: () => ({ meta: [{ title: "Audit Log — Stockwise ERP" }, { name: "description", content: "Who did what across the ERP." }] }),
  component: Audit,
});

type Row = { id: string; action: string; entity_type: string; entity_id: string | null; created_at: string; meta: Record<string, unknown> | null; actor_id: string | null };

function Audit() {
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["audit-logs"],
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      return data as Row[];
    },
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 md:p-8">
        <PageHeader title="Audit Log" description={`Last ${rows.length} action${rows.length === 1 ? "" : "s"}`} />

        <div className="overflow-x-auto rounded-xl border bg-card" style={{ boxShadow: "var(--shadow-card)" }}>
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">When</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Entity</th><th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={4} className="p-10 text-center text-muted-foreground">
                  <ScrollText className="mx-auto mb-2 h-8 w-8 opacity-40" />No activity recorded yet.
                </td></tr>
              ) : rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/40 align-top">
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{new Date(r.created_at).toLocaleString()}</td>
                  <td className="px-4 py-3"><Badge variant="outline" className="capitalize">{r.action}</Badge></td>
                  <td className="px-4 py-3 capitalize">{r.entity_type.replace(/_/g, " ")}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{r.meta ? JSON.stringify(r.meta) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
