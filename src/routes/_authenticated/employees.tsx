import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/erp/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { UserCog, Plus, Pencil, Link as LinkIcon, Search, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { refreshPermissions, usePermissions } from "@/hooks/use-permissions";
import { createEmployeeAccount, resetEmployeePassword } from "@/lib/employee-accounts.functions";

export const Route = createFileRoute("/_authenticated/employees")({
  head: () => ({ meta: [{ title: "Employees — Stockwise ERP" }, { name: "description", content: "Manage HR: employees, positions and roles." }] }),
  component: EmployeesPage,
});

const ROLES = ["super_admin", "admin", "manager", "accountant", "seller", "cashier", "viewer"] as const;
type Role = (typeof ROLES)[number];

type Employee = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  position: string | null;
  role: Role;
  hired_at: string;
  salary: number;
  is_active: boolean;
  notes: string | null;
  user_id: string | null;
};

type Profile = { id: string; full_name: string | null };

const empty = {
  full_name: "",
  email: "",
  phone: "",
  position: "",
  role: "seller" as Role,
  hired_at: new Date().toISOString().slice(0, 10),
  salary: 0,
  is_active: true,
  notes: "",
  user_id: "" as string,
};

function EmployeesPage() {
  const qc = useQueryClient();
  const { role } = usePermissions();
  const isAdmin = role === "admin" || role === "super_admin";
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState({ ...empty });
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginMode, setLoginMode] = useState<"create" | "reset">("create");
  const [loginTarget, setLoginTarget] = useState<Employee | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const createAccount = useServerFn(createEmployeeAccount);
  const resetPassword = useServerFn(resetEmployeePassword);


  const { data: employees = [], isLoading } = useQuery({
    queryKey: ["employees"],
    queryFn: async () => {
      const { data, error } = await supabase.from("employees").select("*").order("full_name");
      if (error) throw error;
      return data as Employee[];
    },
  });

  const { data: profiles = [] } = useQuery({
    queryKey: ["shop-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name");
      if (error) throw error;
      return data as Profile[];
    },
  });

  const openNew = () => {
    setEditing(null);
    setForm({ ...empty });
    setOpen(true);
  };
  const openEdit = (e: Employee) => {
    setEditing(e);
    setForm({
      full_name: e.full_name,
      email: e.email ?? "",
      phone: e.phone ?? "",
      position: e.position ?? "",
      role: e.role,
      hired_at: e.hired_at,
      salary: Number(e.salary),
      is_active: e.is_active,
      notes: e.notes ?? "",
      user_id: e.user_id ?? "",
    });
    setOpen(true);
  };

  const openCreateLogin = (e: Employee) => {
    setLoginMode("create");
    setLoginTarget(e);
    setLoginEmail(e.email ?? "");
    setLoginPassword("");
    setLoginOpen(true);
  };
  const openReset = (e: Employee) => {
    setLoginMode("reset");
    setLoginTarget(e);
    setLoginEmail(e.email ?? "");
    setLoginPassword("");
    setLoginOpen(true);
  };

  const submitLogin = useMutation({
    mutationFn: async () => {
      if (!loginTarget) throw new Error("No employee selected");
      if (loginMode === "create") {
        await createAccount({
          data: {
            email: loginEmail.trim(),
            password: loginPassword,
            full_name: loginTarget.full_name,
            role: loginTarget.role,
            employee_id: loginTarget.id,
          },
        });
      } else {
        if (!loginTarget.user_id) throw new Error("Employee has no linked account");
        await resetPassword({ data: { user_id: loginTarget.user_id, password: loginPassword } });
      }
    },
    onSuccess: () => {
      toast.success(loginMode === "create" ? "Login account created" : "Password reset");
      setLoginOpen(false);
      qc.invalidateQueries({ queryKey: ["employees"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });


  const save = useMutation({
    mutationFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      const { data: profile } = await supabase
        .from("profiles").select("shop_id").eq("id", userData.user!.id).single();
      const payload = {
        shop_id: (profile as { shop_id: string }).shop_id,
        full_name: form.full_name.trim(),
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        position: form.position.trim() || null,
        role: form.role,
        hired_at: form.hired_at,
        salary: Number(form.salary) || 0,
        is_active: form.is_active,
        notes: form.notes.trim() || null,
        user_id: form.user_id || null,
      };
      if (editing) {
        const { error } = await supabase.from("employees").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("employees").insert(payload);
        if (error) throw error;
      }
      // If linked to a user, also update their role
      if (form.user_id) {
        const { error: rErr } = await supabase.rpc("set_user_role", {
          _user_id: form.user_id,
          _role: form.role,
        });
        if (rErr) throw rErr;
      }
    },
    onSuccess: async () => {
      toast.success(editing ? "Employee updated" : "Employee added");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["employees"] });
      await refreshPermissions();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("employees").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Employee removed");
      qc.invalidateQueries({ queryKey: ["employees"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const filtered = employees.filter((e) =>
    (e.full_name + " " + (e.email ?? "") + " " + (e.position ?? "")).toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <AppShell>
      <PageHeader
        icon={UserCog}
        title="Employees"
        description="Human Resources — staff, roles and access."
        actions={
          isAdmin ? (
            <Button onClick={openNew}>
              <Plus className="mr-1.5 h-4 w-4" /> Add employee
            </Button>
          ) : undefined
        }
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employees…" className="pl-9" />
        </div>

        <div className="overflow-x-auto rounded-md border">
          <table className="min-w-full text-sm">
            <thead className="bg-muted/60 text-left">
              <tr>
                <th className="p-3">Name</th>
                <th className="p-3">Position</th>
                <th className="p-3">Role</th>
                <th className="p-3">Contact</th>
                <th className="p-3">Hired</th>
                <th className="p-3">Login</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (<tr><td colSpan={8} className="p-6 text-center text-muted-foreground">Loading…</td></tr>)}
              {!isLoading && filtered.length === 0 && (
                <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No employees yet.</td></tr>
              )}
              {filtered.map((e) => (
                <tr key={e.id} className="border-t">
                  <td className="p-3 font-medium">{e.full_name}</td>
                  <td className="p-3">{e.position ?? "—"}</td>
                  <td className="p-3"><Badge variant="secondary" className="capitalize">{e.role}</Badge></td>
                  <td className="p-3 text-muted-foreground">{e.email ?? e.phone ?? "—"}</td>
                  <td className="p-3">{e.hired_at}</td>
                  <td className="p-3">
                    {e.user_id ? (
                      <span className="inline-flex items-center gap-1 text-xs text-green-700"><LinkIcon className="h-3 w-3" /> Linked</span>
                    ) : (
                      <span className="text-xs text-muted-foreground">Not linked</span>
                    )}
                  </td>
                  <td className="p-3">
                    {e.is_active ? <Badge className="bg-green-600">Active</Badge> : <Badge variant="outline">Inactive</Badge>}
                  </td>
                  <td className="p-3 text-right space-x-2">
                    {isAdmin ? (<>
                    <Button size="sm" variant="outline" onClick={() => openEdit(e)}><Pencil className="h-3 w-3" /></Button>
                    {e.user_id ? (
                      <Button size="sm" variant="outline" onClick={() => openReset(e)}><KeyRound className="h-3 w-3 mr-1" /> Reset password</Button>
                    ) : (
                      <Button size="sm" onClick={() => openCreateLogin(e)}><KeyRound className="h-3 w-3 mr-1" /> Create login</Button>
                    )}
                    <Button size="sm" variant="destructive" onClick={() => del.mutate(e.id)}>Delete</Button>
                    </>) : (<span className="text-xs text-muted-foreground">View only</span>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-xs text-muted-foreground">
          Add an employee, then click <b>Create login</b> to provision their account. New sign-ups are disabled — only admins can create staff accounts. Roles control module access — configure them in <b>Role Permissions</b>.
        </p>
      </div>

      <Dialog open={loginOpen} onOpenChange={setLoginOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
          <DialogHeader>
            <DialogTitle>
              {loginMode === "create" ? `Create login for ${loginTarget?.full_name ?? ""}` : `Reset password for ${loginTarget?.full_name ?? ""}`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {loginMode === "create" && (
              <div>
                <Label>Email</Label>
                <Input type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder="staff@shop.com" />
                <p className="mt-1 text-xs text-muted-foreground">The employee will use this email to sign in.</p>
              </div>
            )}
            <div>
              <Label>Password</Label>
              <Input type="text" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder="At least 8 characters" />
              <p className="mt-1 text-xs text-muted-foreground">Share this with the employee — they can change it later.</p>
            </div>
            <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
              Role: <b className="capitalize">{loginTarget?.role}</b>. Change the employee's role above before creating the login if needed.
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLoginOpen(false)}>Cancel</Button>
            <Button
              onClick={() => submitLogin.mutate()}
              disabled={
                submitLogin.isPending ||
                loginPassword.length < 8 ||
                (loginMode === "create" && !loginEmail.trim())
              }
            >
              {submitLogin.isPending ? "Saving…" : loginMode === "create" ? "Create account" : "Reset password"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>



      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? "Edit employee" : "Add employee"}</DialogTitle></DialogHeader>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label>Full name</Label>
              <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div>
              <Label>Position / Job title</Label>
              <Input value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} />
            </div>
            <div>
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <Label>Role (module access)</Label>
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as Role })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Hired on</Label>
              <Input type="date" value={form.hired_at} onChange={(e) => setForm({ ...form, hired_at: e.target.value })} />
            </div>
            <div>
              <Label>Salary</Label>
              <Input type="number" min={0} value={form.salary} onChange={(e) => setForm({ ...form, salary: Number(e.target.value) })} />
            </div>
            <div>
              <Label>Linked login account</Label>
              <Select value={form.user_id || "none"} onValueChange={(v) => setForm({ ...form, user_id: v === "none" ? "" : v })}>
                <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not linked</SelectItem>
                  {profiles.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.full_name || p.id.slice(0, 8)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="md:col-span-2">
              <Label>Notes</Label>
              <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <div className="md:col-span-2 flex items-center gap-2">
              <input id="active" type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              <Label htmlFor="active">Active</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => save.mutate()} disabled={!form.full_name.trim() || save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
