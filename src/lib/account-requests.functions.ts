import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type ActivateInput = { request_id: string; password?: string };

function validateActivate(input: unknown): ActivateInput {
  const v = input as Partial<ActivateInput> | null;
  const request_id = (v?.request_id ?? "").toString().trim();
  if (!request_id) throw new Error("Missing request.");
  const password = (v?.password ?? "").toString();
  if (password && password.length < 8) throw new Error("Password must be at least 8 characters.");
  return { request_id, password };
}

function validateReject(input: unknown): { request_id: string } {
  const id = ((input as any)?.request_id ?? "").toString().trim();
  if (!id) throw new Error("Missing request.");
  return { request_id: id };
}

/** Super-admin only: approve a sign-up request and provision its business. */
export const activateAccountRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(validateActivate)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isSuper, error: sErr } = await supabase.rpc("is_super_admin");
    if (sErr) throw new Error(sErr.message);
    if (!isSuper) throw new Error("Only the super admin can activate accounts.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: req, error: rErr } = await supabaseAdmin
      .from("account_requests")
      .select("*")
      .eq("id", data.request_id)
      .maybeSingle();
    if (rErr || !req) throw new Error(rErr?.message ?? "Request not found.");
    if (req.status === "activated") throw new Error("This account is already activated.");

    const password = data.password || req.temp_password || "";
    if (password.length < 8) throw new Error("Set a password of at least 8 characters for this account.");

    const { data: created, error: cErr } = await supabaseAdmin.auth.admin.createUser({
      email: req.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: req.full_name, new_business_name: req.business_name },
    });
    if (cErr || !created?.user) {
      const msg = cErr?.message ?? "Failed to create the owner account";
      if (/already/i.test(msg)) throw new Error("A user with this email already exists.");
      throw new Error(msg);
    }
    const ownerId = created.user.id;

    const { data: shop, error: shopErr } = await supabaseAdmin
      .from("shops")
      .select("id, name")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (shopErr || !shop) {
      await supabaseAdmin.auth.admin.deleteUser(ownerId);
      throw new Error(shopErr?.message ?? "Failed to create the business.");
    }

    const plan = req.plan === "starter" || req.plan === "business_pro" || req.plan === "enterprise" ? req.plan : "premium";
    await supabaseAdmin.rpc("apply_plan_modules", { _shop: shop.id, _plan: plan });
    await supabaseAdmin.from("shop_settings").upsert({ shop_id: shop.id, shop_phone: req.phone ?? "" });
    await supabaseAdmin.from("branches").insert({ shop_id: shop.id, name: "Main Branch", is_default: true });
    await supabaseAdmin.from("warehouses").insert({ shop_id: shop.id, name: "Main Store", is_default: true });
    await supabaseAdmin.from("employees").insert({
      shop_id: shop.id,
      user_id: ownerId,
      full_name: req.full_name,
      email: req.email,
      role: "admin",
      hired_at: new Date().toISOString().slice(0, 10),
      salary: 0,
      is_active: true,
    });

    await supabaseAdmin
      .from("account_requests")
      .update({
        status: "activated",
        shop_id: shop.id,
        reviewed_by: userId,
        reviewed_at: new Date().toISOString(),
        temp_password: null,
      })
      .eq("id", req.id);

    return { shop_id: shop.id, shop_name: shop.name, email: req.email, plan, password };
  });

/** Super-admin only: decline a sign-up request. */
export const rejectAccountRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(validateReject)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isSuper, error: sErr } = await supabase.rpc("is_super_admin");
    if (sErr) throw new Error(sErr.message);
    if (!isSuper) throw new Error("Only the super admin can review requests.");

    const { error } = await supabase
      .from("account_requests")
      .update({ status: "rejected", reviewed_by: userId, reviewed_at: new Date().toISOString(), temp_password: null })
      .eq("id", data.request_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
