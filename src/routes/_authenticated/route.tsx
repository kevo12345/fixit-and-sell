import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { refreshPermissions } from "@/hooks/use-permissions";

// Ensure we only sync employee → login role once per session load.
let syncedForUser: string | null = null;

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });

    if (syncedForUser !== data.user.id) {
      syncedForUser = data.user.id;
      try {
        await supabase.rpc("sync_my_employee_role");
        await refreshPermissions();
      } catch {
        /* non-fatal: user simply has no employee record */
      }
    }

    return { user: data.user };
  },
  component: () => <Outlet />,
});
