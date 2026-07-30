import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Building2, Plus, Warehouse } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/branches")({
  head: () => ({ meta: [{ title: "Branches — Stockwise ERP" }, { name: "description", content: "Manage branches and warehouses." }] }),
  component: Branches,
});

type Branch = { id: string; name: string; code: string | null; address: string | null; phone: string | null; is_default: boolean; is_active: boolean };
type Warehouse = { id: string; name: string; branch_id: string | null; is_default: boolean; is_active: boolean };

function Branches() {
  const qc = useQueryClient();
  const [openBranch, setOpenBranch] = useState(false);
  const [branchForm, setBranchForm] = useState({ name: "", code: "", address: "", phone: "" });
  const [openWh, setOpenWh] = useState(false);
  const [whForm, setWhForm] = useState({ name: "", branch_id: "" });

  const { data: branches = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: async () => (await supabase.from("branches").select("*").order("name")).data as Branch[] ?? [],
  });
  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses"],
    queryFn: async () => (await supabase.from("warehouses").select("*").order("name")).data as Warehouse[] ?? [],
  });

  const createBranch = useMutation({
    mutationFn: async () => {
      if (!branchForm.name.trim()) throw new Error("Name is required");
      const { data: u } = await supabase.auth.getUser();
      const { data: prof } = await supabase.from("profiles").select("shop_id").eq("id", u.user!.id).maybeSingle();
      const { error } = await supabase.from("branches").insert({ ...branchForm, shop_id: prof!.shop_id! });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Branch added"); setOpenBranch(false); setBranchForm({ name: "", code: "", address: "", phone: "" }); qc.invalidateQueries({ queryKey: ["branches"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const createWh = useMutation({
    mutationFn: async () => {
      if (!whForm.name.trim()) throw new Error("Name is required");
      const { data: u } = await supabase.auth.getUser();
      const { data: prof } = await supabase.from("profiles").select("shop_id").eq("id", u.user!.id).maybeSingle();
      const { error } = await supabase.from("warehouses").insert({ name: whForm.name, branch_id: whForm.branch_id || null, shop_id: prof!.shop_id! });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Warehouse added"); setOpenWh(false); setWhForm({ name: "", branch_id: "" }); qc.invalidateQueries({ queryKey: ["warehouses"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-8 p-6 md:p-8">
        <PageHeader
          title="Branches & Warehouses"
          description="Multi-location setup. Each branch can have one or more warehouses holding stock."
        />

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold flex items-center gap-2"><Building2 className="h-4 w-4" /> Branches</h2>
            <Dialog open={openBranch} onOpenChange={setOpenBranch}>
              <DialogTrigger asChild><Button size="sm"><Plus className="mr-1.5 h-4 w-4" /> New Branch</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>New Branch</DialogTitle></DialogHeader>
                <div className="space-y-3">
                  <div><Label>Name</Label><Input value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} /></div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div><Label>Code</Label><Input value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} /></div>
                    <div><Label>Phone</Label><Input value={branchForm.phone} onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })} /></div>
                  </div>
                  <div><Label>Address</Label><Input value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} /></div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpenBranch(false)}>Cancel</Button>
                  <Button disabled={createBranch.isPending} onClick={() => createBranch.mutate()}>Save</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {branches.map((b) => (
              <div key={b.id} className="rounded-xl border bg-card p-4" style={{ boxShadow: "var(--shadow-card)" }}>
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-semibold">{b.name}</div>
                    <div className="text-xs text-muted-foreground">{b.code ?? "—"} • {b.phone ?? "no phone"}</div>
                    {b.address && <div className="mt-1 text-xs text-muted-foreground">{b.address}</div>}
                  </div>
                  {b.is_default && <Badge variant="outline" className="border-primary/40 text-primary">Default</Badge>}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold flex items-center gap-2"><Warehouse className="h-4 w-4" /> Warehouses</h2>
            <Dialog open={openWh} onOpenChange={setOpenWh}>
              <DialogTrigger asChild><Button size="sm"><Plus className="mr-1.5 h-4 w-4" /> New Warehouse</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>New Warehouse</DialogTitle></DialogHeader>
                <div className="space-y-3">
                  <div><Label>Name</Label><Input value={whForm.name} onChange={(e) => setWhForm({ ...whForm, name: e.target.value })} /></div>
                  <div>
                    <Label>Branch (optional)</Label>
                    <select className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm" value={whForm.branch_id} onChange={(e) => setWhForm({ ...whForm, branch_id: e.target.value })}>
                      <option value="">— No branch —</option>
                      {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpenWh(false)}>Cancel</Button>
                  <Button disabled={createWh.isPending} onClick={() => createWh.mutate()}>Save</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {warehouses.map((w) => {
              const branch = branches.find((b) => b.id === w.branch_id);
              return (
                <div key={w.id} className="rounded-xl border bg-card p-4" style={{ boxShadow: "var(--shadow-card)" }}>
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-semibold">{w.name}</div>
                      <div className="text-xs text-muted-foreground">Branch: {branch?.name ?? "—"}</div>
                    </div>
                    {w.is_default && <Badge variant="outline" className="border-primary/40 text-primary">Default</Badge>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
