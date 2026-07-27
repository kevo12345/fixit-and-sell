import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

let cache: { modules: Set<string>; role: string | null } | null = null;
const listeners = new Set<() => void>();

async function load() {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    cache = { modules: new Set(), role: null };
  } else {
    const [{ data: mods }, { data: roles }] = await Promise.all([
      supabase.rpc("my_modules"),
      supabase.from("user_roles").select("role").eq("user_id", userData.user.id).limit(1).maybeSingle(),
    ]);
    const list = ((mods as unknown as (string | { my_modules: string })[]) ?? []).map((r) =>
      typeof r === "string" ? r : r.my_modules,
    );
    cache = { modules: new Set(list), role: (roles as { role: string } | null)?.role ?? null };
  }
  listeners.forEach((l) => l());
}

export function usePermissions() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    if (!cache) void load();
    return () => {
      listeners.delete(l);
    };
  }, []);
  const isAdmin = cache?.role === "admin";
  return {
    ready: cache !== null,
    role: cache?.role ?? null,
    isAdmin,
    can: (mod: string) => isAdmin || (cache?.modules.has(mod) ?? false),
    refresh: load,
  };
}

export function refreshPermissions() {
  return load();
}
