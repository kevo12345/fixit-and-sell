import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const ROLES = ["admin", "manager", "accountant", "seller", "cashier", "viewer"] as const;
type Role = (typeof ROLES)[number];

type CreateInput = {
  email: string;
  password: string;
  full_name: string;
  role: Role;
  employee_id?: string | null;
};

function validate(input: unknown): CreateInput {
  const v = input as Partial<CreateInput> | null;
  if (!v || typeof v !== "object") throw new Error("Invalid input");
  const email = (v.email ?? "").toString().trim().toLowerCase();
  const password = (v.password ?? "").toString();
  const full_name = (v.full_name ?? "").toString().trim();
  const role = (v.role ?? "viewer") as Role;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Please enter a valid email address.");
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");
  if (!full_name) throw new Error("Full name is required.");
  if (!ROLES.includes(role)) throw new Error("Invalid role.");
  return { email, password, full_name, role, employee_id: v.employee_id ?? null };
}

export const createEmployeeAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(validate)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Only admins/managers of the shop may create accounts
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    const { data: isManager } = await supabase.rpc("has_role", { _user_id: userId, _role: "manager" });
    if (!isAdmin && !isManager) throw new Error("Only shop admins or managers can create accounts.");

    const { data: profile, error: pErr } = await supabase
      .from("profiles").select("shop_id").eq("id", userId).single();
    if (pErr || !profile?.shop_id) throw new Error("Your profile has no shop.");
    const shopId = profile.shop_id as string;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: created, error: cErr } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        full_name: data.full_name,
        join_shop_id: shopId,
        join_role: data.role,
      },
    });
    if (cErr || !created?.user) {
      const msg = cErr?.message ?? "Failed to create account";
      if (/already/i.test(msg)) throw new Error("A user with this email already exists.");
      throw new Error(msg);
    }
    const newUserId = created.user.id;

    // Safety net: enforce shop + role even if the trigger metadata was ignored
    await supabaseAdmin.from("profiles").upsert({
      id: newUserId,
      full_name: data.full_name,
      shop_id: shopId,
    });
    await supabaseAdmin.from("user_roles").delete().eq("user_id", newUserId);
    await supabaseAdmin.from("user_roles").insert({ user_id: newUserId, role: data.role });

    // Clean up any auto-created shop the trigger might have spawned for this user
    await supabaseAdmin.from("shops").delete().eq("owner_id", newUserId);

    // Link/update the employee row
    if (data.employee_id) {
      await supabase.from("employees").update({
        user_id: newUserId,
        email: data.email,
        full_name: data.full_name,
        role: data.role,
      }).eq("id", data.employee_id);
    } else {
      await supabase.from("employees").insert({
        shop_id: shopId,
        user_id: newUserId,
        full_name: data.full_name,
        email: data.email,
        role: data.role,
        hired_at: new Date().toISOString().slice(0, 10),
        salary: 0,
        is_active: true,
      });
    }

    return { user_id: newUserId };
  });

export const resetEmployeePassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const v = input as { user_id?: string; password?: string } | null;
    if (!v?.user_id) throw new Error("user_id required");
    if (!v.password || v.password.length < 8) throw new Error("Password must be at least 8 characters.");
    return { user_id: v.user_id, password: v.password };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    const { data: isManager } = await supabase.rpc("has_role", { _user_id: userId, _role: "manager" });
    if (!isAdmin && !isManager) throw new Error("Only shop admins or managers can reset passwords.");

    // Ensure the target user is in the caller's shop
    const { data: mine } = await supabase.from("profiles").select("shop_id").eq("id", userId).single();
    const { data: theirs } = await supabase.from("profiles").select("shop_id").eq("id", data.user_id).single();
    if (!mine?.shop_id || mine.shop_id !== theirs?.shop_id) throw new Error("User is not in your shop.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.user_id, { password: data.password });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
