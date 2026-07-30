import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NotebookPen } from "lucide-react";

export const Route = createFileRoute("/_authenticated/journal")({
  head: () => ({ meta: [{ title: "General Journal — Stockwise ERP" }, { name: "description", content: "Double-entry journal with all posted transactions." }] }),
  component: Journal,
});

type Line = { id: string; debit: number; credit: number; memo: string | null; account: { code: string; name: string } | null };
type Entry = { id: string; entry_number: string; entry_date: string; memo: string | null; source_type: string | null; journal_lines: Line[] };

function Journal() {
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["journal", from, to],
    queryFn: async () => {
      const { data, error } = await supabase.from("journal_entries")
        .select("id, entry_number, entry_date, memo, source_type, journal_lines(id, debit, credit, memo, account:accounts(code, name))")
        .gte("entry_date", from).lte("entry_date", to)
        .order("entry_date", { ascending: false }).order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as Entry[];
    },
  });

  const fmt = (n: number) => n ? `KSh ${Number(n).toLocaleString()}` : "";

  return (
    <AppShell>
      <PageHeader icon={NotebookPen} title="General Journal" description="Every posted debit and credit, auto-generated from your operations." />
      <div className="mb-4 flex flex-wrap gap-3">
        <div><label className="text-xs text-muted-foreground">From</label><Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div><label className="text-xs text-muted-foreground">To</label><Input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
      </div>

      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No journal entries in this range.</p>
      ) : (
        <div className="space-y-4">
          {rows.map(e => (
            <div key={e.id} className="rounded-lg border">
              <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2 text-sm">
                <div className="flex items-center gap-3">
                  <span className="font-mono">{e.entry_number}</span>
                  <span className="text-muted-foreground">{e.entry_date}</span>
                  {e.source_type && <Badge variant="outline">{e.source_type}</Badge>}
                </div>
                <span className="text-muted-foreground">{e.memo}</span>
              </div>
              <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr><th className="px-4 py-1 text-left">Account</th><th className="px-4 py-1 text-right">Debit</th><th className="px-4 py-1 text-right">Credit</th></tr>
                </thead>
                <tbody>
                  {e.journal_lines.map(l => (
                    <tr key={l.id} className="border-t">
                      <td className="px-4 py-1"><span className="font-mono text-muted-foreground">{l.account?.code}</span> {l.account?.name}</td>
                      <td className="px-4 py-1 text-right">{fmt(l.debit)}</td>
                      <td className="px-4 py-1 text-right">{fmt(l.credit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
