import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Building2, ShieldCheck, ShuffleIcon, Inbox, Check, X } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { createBusinessAccount } from "@/lib/business-accounts.functions";
import { activateAccountRequest, rejectAccountRequest } from "@/lib/account-requests.functions";


export const Route = createFileRoute("/_authenticated/platform-admins")({
  head: () => ({ meta: [
    { title: "Platform Admin — Stockwise ERP" },
    { name: "description", content: "Super admin tools: assign users to shops and set roles." },
  ] }),
  component: PlatformAdmins,
});

type Shop = { id: string; name: string; owner_id: string; created_at: string };
type Role = "admin" | "manager" | "cashier" | "accountant" | "seller" | "viewer";
type UserRow = {
  id: string;
  email: string;
  full_name: string | null;
  shop_id: string | null;
  shop_name: string | null;
  roles: Role[] | null;
};

const ROLES: Role[] = ["admin", "manager", "accountant", "cashier", "seller", "viewer"];

type Plan = "starter" | "premium" | "business_pro" | "enterprise";
type AccountRequest = {
  id: string;
  business_name: string;
  full_name: string;
  email: string;
  phone: string | null;
  plan: Plan;
  message: string | null;
  status: "pending" | "activated" | "rejected";
  created_at: string;
};
const PLAN_LABEL: Record<Plan, string> = {
  starter: "Starter — KSh 1,500/mo",
  premium: "Premium — KSh 3,500/mo",
  business_pro: "Business Pro — KSh 5,000/mo",
  enterprise: "Enterprise — quote",
};



function PlatformAdmins() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [target, setTarget] = useState<UserRow | null>(null);
  const [shopId, setShopId] = useState<string>("");
  const [role, setRole] = useState<Role>("viewer");
  const [bizOpen, setBizOpen] = useState(false);
  const emptyBiz = { shop_name: "", full_name: "", email: "", password: "", plan: "premium" as Plan };
  const [biz, setBiz] = useState(emptyBiz);

  const isSuper = useQuery({
    queryKey: ["is-super-admin"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("is_super_admin");
      if (error) throw error;
      return !!data;
    },
  });

  const createBiz = useServerFn(createBusinessAccount);
  const newBusiness = useMutation({
    mutationFn: async () => await createBiz({ data: biz }),
    onSuccess: (res) => {
      toast.success(`${res.shop_name} created with its own admin login.`);
      setBizOpen(false);
      setBiz(emptyBiz);
      qc.invalidateQueries({ queryKey: ["super-users"] });
      qc.invalidateQueries({ queryKey: ["super-shops"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const requests = useQuery({
    queryKey: ["account-requests"],
    enabled: !!isSuper.data,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("account_requests")
        .select("id, business_name, full_name, email, phone, plan, message, status, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as AccountRequest[];
    },
  });

  const activateFn = useServerFn(activateAccountRequest);
  const rejectFn = useServerFn(rejectAccountRequest);

  const activate = useMutation({
    mutationFn: async (id: string) => await activateFn({ data: { request_id: id } }),
    onSuccess: (res) => {
      toast.success(`${res.shop_name} activated on the ${res.plan} package. ${res.email} can now sign in.`);
      qc.invalidateQueries({ queryKey: ["account-requests"] });
      qc.invalidateQueries({ queryKey: ["super-users"] });
      qc.invalidateQueries({ queryKey: ["super-shops"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reject = useMutation({
    mutationFn: async (id: string) => await rejectFn({ data: { request_id: id } }),
    onSuccess: () => {
      toast.success("Request declined.");
      qc.invalidateQueries({ queryKey: ["account-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });




  const users = useQuery({
    queryKey: ["super-users"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("super_list_users");
      if (error) throw error;
      return (data ?? []) as UserRow[];
    },
  });
  const shops = useQuery({
    queryKey: ["super-shops"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("super_list_shops");
      if (error) throw error;
      return (data ?? []) as Shop[];
    },
  });

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return users.data ?? [];
    return (users.data ?? []).filter((u) =>
      [u.email, u.full_name, u.shop_name].filter(Boolean).some((v) => v!.toLowerCase().includes(term)),
    );
  }, [users.data, q]);

  const assign = useMutation({
    mutationFn: async () => {
      if (!target || !shopId) throw new Error("Select user and shop");
      const { error } = await supabase.rpc("super_assign_user_shop", {
        _user_id: target.id,
        _shop_id: shopId,
        _role: role,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("User assigned");
      qc.invalidateQueries({ queryKey: ["super-users"] });
      setTarget(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openAssign = (u: UserRow) => {
    setTarget(u);
    setShopId(u.shop_id ?? "");
    const current = (u.roles ?? []).find((r) => r !== ("super_admin" as unknown as Role));
    setRole((current as Role) ?? "viewer");
  };

  return (
    <AppShell module="platform-admins">
      <PageHeader
        icon={ShieldCheck}
        title="Platform Admin"
        description="Super admin tools — create new businesses, assign users to a shop and set their role."
      />

      {isSuper.data && (
        <div className="mb-4 rounded-lg border bg-muted/30 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="font-medium flex items-center gap-2">
              <Building2 className="h-4 w-4" /> Onboard a new business
            </div>
            <p className="text-sm text-muted-foreground">
              Creates a separate business with its own empty dashboard, products and staff — fully isolated from other businesses.
            </p>
          </div>
          <Button onClick={() => setBizOpen(true)}>New business</Button>
        </div>
      )}

      {isSuper.data && (
        <div className="mb-6 rounded-lg border">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
            <div className="font-medium flex items-center gap-2">
              <Inbox className="h-4 w-4" /> Account requests
              {(requests.data ?? []).some((r) => r.status === "pending") && (
                <Badge>
                  {(requests.data ?? []).filter((r) => r.status === "pending").length} pending
                </Badge>
              )}
            </div>
            <p className="hidden text-sm text-muted-foreground sm:block">
              Activate a request to create the business and its owner login.
            </p>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Business</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Package</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.isLoading && (
                <TableRow><TableCell colSpan={5} className="py-6 text-center text-muted-foreground">Loading…</TableCell></TableRow>
              )}
              {!requests.isLoading && (requests.data ?? []).length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-6 text-center text-muted-foreground">No account requests yet.</TableCell></TableRow>
              )}
              {(requests.data ?? []).map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <div className="font-medium">{r.business_name}</div>
                    <div className="text-xs text-muted-foreground">{r.full_name}</div>
                    {r.message && <div className="mt-1 max-w-xs text-xs text-muted-foreground">{r.message}</div>}
                  </TableCell>
                  <TableCell>
                    <div>{r.email}</div>
                    <div className="text-xs text-muted-foreground">{r.phone || "—"}</div>
                  </TableCell>
                  <TableCell><Badge variant="secondary">{PLAN_LABEL[r.plan]}</Badge></TableCell>
                  <TableCell>
                    <Badge variant={r.status === "pending" ? "default" : r.status === "activated" ? "secondary" : "outline"}>
                      {r.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-2">
                    {r.status === "pending" ? (
                      <>
                        <Button
                          size="sm"
                          onClick={() => activate.mutate(r.id)}
                          disabled={activate.isPending || r.plan === "enterprise"}
                          title={r.plan === "enterprise" ? "Quote requests are handled manually" : undefined}
                        >
                          <Check className="mr-1 h-4 w-4" /> Activate
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => reject.mutate(r.id)} disabled={reject.isPending}>
                          <X className="mr-1 h-4 w-4" /> Decline
                        </Button>
                      </>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}



      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by email, name, or shop…"
          className="max-w-sm"
        />
        <div className="text-sm text-muted-foreground">
          {filtered.length} user{filtered.length === 1 ? "" : "s"} · {shops.data?.length ?? 0} shops
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Current shop</TableHead>
              <TableHead>Roles</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.isLoading && (
              <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">Loading…</TableCell></TableRow>
            )}
            {!users.isLoading && filtered.length === 0 && (
              <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">No users found.</TableCell></TableRow>
            )}
            {filtered.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">{u.full_name || "—"}</TableCell>
                <TableCell>{u.email}</TableCell>
                <TableCell>{u.shop_name || <span className="text-muted-foreground">— unassigned —</span>}</TableCell>
                <TableCell className="space-x-1">
                  {(u.roles ?? []).map((r) => (
                    <Badge key={r} variant={r === ("super_admin" as unknown as Role) ? "default" : "secondary"}>{r}</Badge>
                  ))}
                  {(!u.roles || u.roles.length === 0) && <span className="text-muted-foreground">—</span>}
                </TableCell>
                <TableCell className="text-right">
                  <Button size="sm" variant="outline" onClick={() => openAssign(u)}>
                    <ShuffleIcon className="mr-1 h-4 w-4" /> Assign shop
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={!!target} onOpenChange={(v) => !v && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign user to a shop</DialogTitle>
          </DialogHeader>
          {target && (
            <div className="space-y-4">
              <div className="rounded-md border bg-muted/40 p-3 text-sm">
                <div className="font-medium">{target.full_name || target.email}</div>
                <div className="text-muted-foreground">{target.email}</div>
              </div>
              <div className="space-y-2">
                <Label>Shop</Label>
                <Select value={shopId} onValueChange={setShopId}>
                  <SelectTrigger><SelectValue placeholder="Choose a shop" /></SelectTrigger>
                  <SelectContent>
                    {(shops.data ?? []).map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Role in this shop</Label>
                <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => (
                      <SelectItem key={r} value={r}>{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Super admin role is protected and cannot be assigned or removed here.
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button>
            <Button onClick={() => assign.mutate()} disabled={!shopId || assign.isPending}>
              {assign.isPending ? "Assigning…" : "Assign"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bizOpen} onOpenChange={(v) => !v && setBizOpen(false)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New business</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Package</Label>
              <Select value={biz.plan} onValueChange={(v) => setBiz({ ...biz, plan: v as Plan })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(PLAN_LABEL) as Plan[]).map((p) => (
                    <SelectItem key={p} value={p}>{PLAN_LABEL[p]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Starter hides employees, accounts, profit &amp; loss, balance sheet, customers, quotations and branches.
                Premium hides branches. Business Pro and Enterprise include branches and M-Pesa payments.
              </p>

            </div>

            <div className="space-y-2">
              <Label>Business name</Label>
              <Input
                value={biz.shop_name}
                onChange={(e) => setBiz({ ...biz, shop_name: e.target.value })}
                placeholder="e.g. CarePlus Pharmacy"
              />
            </div>
            <div className="space-y-2">
              <Label>Owner full name</Label>
              <Input
                value={biz.full_name}
                onChange={(e) => setBiz({ ...biz, full_name: e.target.value })}
                placeholder="e.g. Jane Wanjiru"
              />
            </div>
            <div className="space-y-2">
              <Label>Owner email (login)</Label>
              <Input
                type="email"
                value={biz.email}
                onChange={(e) => setBiz({ ...biz, email: e.target.value })}
                placeholder="owner@pharmacy.com"
              />
            </div>
            <div className="space-y-2">
              <Label>Temporary password</Label>
              <Input
                type="text"
                value={biz.password}
                onChange={(e) => setBiz({ ...biz, password: e.target.value })}
                placeholder="At least 8 characters"
              />
              <p className="text-xs text-muted-foreground">
                Share this with the owner — they sign in and can change it later.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBizOpen(false)}>Cancel</Button>
            <Button onClick={() => newBusiness.mutate()} disabled={newBusiness.isPending}>
              {newBusiness.isPending ? "Creating…" : "Create business"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
