import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type CreateBusinessInput = {
  shop_name: string;
  email: string;
  password: string;
  full_name: string;
};

function validate(input: unknown): CreateBusinessInput {
  const v = input as Partial<CreateBusinessInput> | null;
  if (!v || typeof v !== "object") throw new Error("Invalid input");
  const shop_name = (v.shop_name ?? "").toString().trim();
  const email = (v.email ?? "").toString().trim().toLowerCase();
  const password = (v.password ?? "").toString();
  const full_name = (v.full_name ?? "").toString().trim();
  if (!shop_name) throw new Error("Business name is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Please enter a valid email address.");
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");
  if (!full_name) throw new Error("Owner full name is required.");
  return { shop_name, email, password, full_name };
}

/**
 * Super-admin only: create a brand new business (shop) plus its own admin login.
 * The new shop starts completely empty and is isolated from every other shop by RLS.
 */
export const createBusinessAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(validate)
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    const { data: isSuper, error: sErr } = await supabase.rpc("is_super_admin");
    console.log("[createBusinessAccount] isSuper", isSuper, "err", JSON.stringify(sErr));
    if (sErr) throw new Error(sErr.message);
    if (!isSuper) throw new Error("Only the super admin can create new businesses.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    console.log("[createBusinessAccount] admin client loaded");

    // 1. Create the owner's login account
    const res = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.full_name },
    }).catch((e: unknown) => {
      console.log("[createBusinessAccount] createUser threw", JSON.stringify(e), String(e));
      throw e;
    });
    const { data: created, error: cErr } = res;
    console.log("[createBusinessAccount] createUser", created?.user?.id, JSON.stringify(cErr));
    if (cErr || !created?.user) {
      const msg = cErr?.message ?? "Failed to create the owner account";
      if (/already/i.test(msg)) throw new Error("A user with this email already exists.");
      throw new Error(msg);
    }
    const ownerId = created.user.id;

    // 2. Remove any shop the signup trigger auto-created, then create the real one
    await supabaseAdmin.from("shops").delete().eq("owner_id", ownerId);

    const { data: shop, error: shopErr } = await supabaseAdmin
      .from("shops")
      .insert({ name: data.shop_name, owner_id: ownerId })
      .select("id, name")
      .single();
    if (shopErr || !shop) {
      await supabaseAdmin.auth.admin.deleteUser(ownerId);
      throw new Error(shopErr?.message ?? "Failed to create the business.");
    }

    // 3. Attach the owner to the new shop as its admin
    await supabaseAdmin.from("profiles").upsert({
      id: ownerId,
      full_name: data.full_name,
      shop_id: shop.id,
    });
    await supabaseAdmin.from("user_roles").delete().eq("user_id", ownerId);
    await supabaseAdmin.from("user_roles").insert({ user_id: ownerId, role: "admin" });

    // 4. Seed the fresh business with its own defaults
    await supabaseAdmin.rpc("seed_default_accounts", { _shop: shop.id });
    await supabaseAdmin.rpc("seed_default_role_modules", { _shop: shop.id });
    await supabaseAdmin.from("shop_settings").upsert({ shop_id: shop.id });
    await supabaseAdmin.from("branches").insert({
      shop_id: shop.id,
      name: "Main Branch",
      is_default: true,
    });
    await supabaseAdmin.from("warehouses").insert({
      shop_id: shop.id,
      name: "Main Store",
      is_default: true,
    });
    await supabaseAdmin.from("employees").insert({
      shop_id: shop.id,
      user_id: ownerId,
      full_name: data.full_name,
      email: data.email,
      role: "admin",
      hired_at: new Date().toISOString().slice(0, 10),
      salary: 0,
      is_active: true,
    });

    return { shop_id: shop.id, shop_name: shop.name, owner_id: ownerId };
  });
